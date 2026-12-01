import { FieldValue } from "firebase-admin/firestore";
import { beforeEach, describe, expect, it } from "vitest";

import { adminDatabaseFor, adminFirestoreFor } from "@/lib/firebase/admin-app";
import { buildLegacyBundle } from "@/lib/legacy/bundles";
import { memoryReader as v2Reader } from "@/lib/legacy/test-data";
import { toFirestore, fromFirestore } from "@/lib/schema/v2/convert";
import { clearFirestore, firestoreDoc, resetV2Data, rtdbValue } from "@/test/v2-reset";

import { ContentError } from "./errors";
import { createEvent, deleteEvent } from "./events";
import { applyMigration } from "./migrate";
import { revisionsRef, sectionRef } from "./paths";
import { publish, toggleSection } from "./publish";
import { getSection, listRevisions, saveDraft } from "./repository";
import { backfill, seed } from "./test-data";
import { applyUpgradeExtras, copyRevisions, planUpgrade, readSections } from "./upgrade-v3";

const editor = { email: "editor@example.com" };
type Doc = Record<string, unknown>;

function withoutStamps(doc: Doc): Doc {
  return Object.fromEntries(Object.entries(doc).filter(([key]) => key !== "generatedAt" && key !== "sourceVersions"));
}

async function bundle(id: string) {
  return fromFirestore<Doc>(await firestoreDoc(`bundles/${id}`));
}

async function failure(promise: Promise<unknown>): Promise<ContentError> {
  const error = await promise.then(
    () => null,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(ContentError);
  return error as ContentError;
}

const meetup = {
  type: "meetup" as const,
  title: "Flutter Meetup",
  date: "2027-02-13",
  startTime: "17:00",
  endTime: "20:00",
};

async function publishDraft(id: string, change: (draft: Doc) => Doc = (draft) => draft) {
  const state = await getSection(id);
  const saved = await saveDraft(id, change(state.draft), state.draftVersion, editor);
  return publish(id, saved.version, editor);
}

describe("events", () => {
  beforeEach(async () => {
    await resetV2Data();
  });

  it("creates a meetup with drafts only, then publishes it as a plain event", async () => {
    const { id } = await createEvent(meetup, editor);
    expect(id).toBe("flutter-meetup-2027");
    expect(await firestoreDoc(`events/${id}`)).toBeNull();
    expect((await getSection(`event-${id}--speakers`)).draft).toEqual({ items: [] });

    await publishDraft(`event-${id}`, (draft) => ({ ...draft, summary: "Dart and pizza", online: true }));
    expect(await firestoreDoc(`events/${id}`)).toMatchObject({ type: "meetup", title: "Flutter Meetup" });
    const events = (await bundle("events")).items as { id: string }[];
    expect(events.map((event) => event.id)).toContain(id);
    expect(((await bundle(`event-${id}`)).event as { id: string }).id).toBe(id);

    await publishDraft(`event-${id}--speakers`, () => ({ items: [{ name: "Riya Sen", order: 10 }] }));
    await toggleSection(`event-${id}--speakers`, true, editor);
    await publishDraft("site-config", (draft) => ({
      ...draft,
      sections: { ...(draft.sections as Doc), events: true },
    }));
    const page = await bundle(`event-${id}`);
    expect((page.speakers as { name: string }[]).map((speaker) => speaker.name)).toEqual(["Riya Sen"]);
    expect(page.sponsors).toEqual([]);

    const legacyEvents = (await bundle("home")).events as { id: string; speakers?: { name: string }[] }[];
    expect(legacyEvents.find((event) => event.id === id)?.speakers).toEqual([{ name: "Riya Sen" }]);
    expect(JSON.stringify(await rtdbValue("events"))).toContain("Flutter Meetup");
  });

  it("refuses to create the same event twice", async () => {
    await createEvent(meetup, editor);
    expect((await failure(createEvent(meetup, editor))).code).toBe("already_exists");
  });

  it("copies a DevFest's venue and partners into a new one", async () => {
    const { id } = await createEvent(
      { ...meetup, type: "devfest", title: "DevFest Siliguri 2027", from: "devfest-2026", copyPartners: true },
      editor,
    );
    expect(id).toBe("devfest-siliguri-2027");
    const draft = (await getSection(`event-${id}`)).draft;
    expect(draft).toMatchObject({ type: "devfest", venue: { name: "ITC Fortune Select Siliguri" } });
    expect(((await getSection(`event-${id}--partners`)).draft.items as unknown[]).length).toBe(11);
  });

  it("asks for what the current app needs before publishing a DevFest", async () => {
    const { id } = await createEvent({ ...meetup, type: "devfest", title: "DevFest Siliguri 2027" }, editor);
    const error = await failure(publishDraft(`event-${id}`));
    expect(error.issues.map((issue) => issue.message)).toEqual(
      expect.arrayContaining([
        "The current app needs a summary for a DevFest",
        "The current app needs a venue for a DevFest",
        "The current app needs a banner for a DevFest",
      ]),
    );
  });

  it("allows one DevFest a year", async () => {
    const { id } = await createEvent(
      { ...meetup, type: "devfest", title: "DevFest Siliguri Again", date: "2026-12-12", from: "devfest-2026" },
      editor,
    );
    const error = await failure(publishDraft(`event-${id}`, (draft) => ({ ...draft, summary: "Again" })));
    expect(error.issues.map((issue) => issue.message)).toContain("DevFest Siliguri 2026 is already the DevFest for 2026");
  });

  it("features another event while the current app keeps the latest DevFest", async () => {
    const { id } = await createEvent(meetup, editor);
    await publishDraft(`event-${id}`, (draft) => ({ ...draft, nav: { show: true, label: "Meetup", order: 5 } }));
    await publishDraft("site-config", (draft) => ({ ...draft, featuredEventId: id }));
    const site = await bundle("site");
    expect((site.featured as { event: { id: string } }).event.id).toBe(id);
    expect(site.nav).toEqual(
      expect.arrayContaining([{ eventId: id, label: "Meetup", path: `/events/${id}` }]),
    );
    expect(((await bundle("home")).site as { activeEdition: number }).activeEdition).toBe(2026);
  });

  it("refuses to feature an event that is not published", async () => {
    const { id } = await createEvent(meetup, editor);
    const error = await failure(publishDraft("site-config", (draft) => ({ ...draft, featuredEventId: id })));
    expect(error.issues[0]).toMatchObject({ path: ["featuredEventId"] });
  });

  it("deletes an event with its sections and bundle, but never the featured one", async () => {
    const { id } = await createEvent(meetup, editor);
    await publishDraft(`event-${id}`);
    await deleteEvent(id, editor);
    expect(await firestoreDoc(`events/${id}`)).toBeNull();
    expect(await firestoreDoc(`bundles/event-${id}`)).toBeNull();
    expect((await sectionRef(adminFirestoreFor(), `event-${id}--speakers`).get()).exists).toBe(false);
    expect(((await bundle("events")).items as { id: string }[]).map((event) => event.id)).not.toContain(id);
    expect((await failure(deleteEvent("devfest-2026", editor))).message).toMatch(/featured event/);
  });
});

describe("upgrading a v2 CMS in place", () => {
  async function writeV2Cms() {
    await clearFirestore();
    await adminDatabaseFor().ref().set(structuredClone(seed));
    const data = backfill();
    const db = adminFirestoreFor();
    const now = FieldValue.serverTimestamp();
    const values = new Map<string, Doc>([
      ["site-config", data.site],
      ["site-app", data.siteApp],
      ["team", { items: data.team }],
      ["events", { items: data.events }],
      ["testimonials", { items: data.testimonials }],
      ["faqs", { items: data.faqs }],
      ["modules", { items: data.modules }],
    ]);
    for (const [year, content] of Object.entries(data.editions)) {
      values.set(`edition-${year}`, content.doc);
      for (const key of ["sessions", "speakers", "sponsors", "partners", "faqs"] as const) {
        values.set(`edition-${year}-${key}`, { items: content[key] });
      }
    }
    for (const [id, value] of values) {
      const stored = toFirestore(value);
      await sectionRef(db, id).set({
        kind: "items" in value ? "list" : "singleton",
        scope: {},
        draft: stored,
        published: stored,
        version: 2,
        draftVersion: 1,
        publishedAt: now,
        publishedBy: "someone",
      } as never);
      for (const version of [1, 2]) {
        await revisionsRef(db, id).doc(`v${version}`).set({ data: stored, version, publishedAt: now, publishedBy: "someone" });
      }
    }
    await db.doc("editions/2026").set({ title: "left for rollback" });
    return data;
  }

  it("keeps the current app's bundles identical and carries history over", async () => {
    const data = await writeV2Cms();
    const db = adminFirestoreFor();
    const plan = planUpgrade(await readSections(db));
    await copyRevisions(db, plan);
    await applyMigration(db, plan.migration, { actor: editor, note: "Upgraded to events (v3)", versions: plan.versions });
    await applyUpgradeExtras(db, plan, editor.email);

    const meta = { generatedAt: "2026-01-01T00:00:00.000Z" };
    for (const id of ["home", "editions", "edition-2025", "edition-2026"] as const) {
      const expected = await buildLegacyBundle(id, v2Reader(data), meta);
      const actual = withoutStamps(await bundle(id));
      const wanted = withoutStamps(fromFirestore<Doc>(toFirestore(expected)));
      expect({ id, actual }).toEqual({ id, actual: wanted });
    }
    expect(await getSection("event-devfest-2026--partners")).toMatchObject({ version: 3, hasDraftChanges: false });
    expect((await listRevisions("event-devfest-2026--partners")).map((revision) => revision.version)).toEqual([3, 2, 1]);
    expect((await sectionRef(db, "edition-2026").get()).exists).toBe(false);
    expect(await firestoreDoc("editions/2026")).toEqual({ title: "left for rollback" });
    expect(await firestoreDoc("site/config")).toMatchObject({ schemaVersion: 3, featuredEventId: "devfest-2026" });
  });
});

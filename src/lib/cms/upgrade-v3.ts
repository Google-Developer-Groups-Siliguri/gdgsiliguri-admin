import "server-only";

import { FieldValue, type Firestore } from "firebase-admin/firestore";

import type { EditionContent } from "@/lib/legacy/to-rtdb";
import {
  devfestId,
  upgradeCommunityEvent,
  upgradeData,
  upgradeEdition,
  upgradeModule,
  upgradeSite,
  type V2Content,
  type V3Data,
} from "@/lib/legacy/upgrade";
import { deepEqual } from "@/lib/deep-equal";
import * as V2 from "@/lib/schema/v2";
import { fromFirestore, toFirestore } from "@/lib/schema/v2/convert";
import { eventSectionId, EVENT_PAGES } from "@/lib/sections/registry";

import { planV3Migration, type MigrationPlan } from "./migrate";
import { revisionsRef, sectionRef, sectionsRef, type CmsSectionDoc } from "./paths";

type Doc = Record<string, unknown>;

const EDITION_SECTION = /^edition-(\d{4})(?:-(sessions|speakers|sponsors|partners|faqs))?$/;
const V2_ONLY = /^(edition-\d{4}(-\w+)?|events)$/;

export type DraftOverlay = { sectionId: string; draft: Doc };
export type RevisionCopy = { from: string; to: string; convert: (data: Doc) => Doc };
export type DraftOnlyEvent = { id: string; title: string; draft: Doc; lists: Record<string, Doc> };

export type UpgradePlan = {
  data: V3Data;
  migration: MigrationPlan;
  drafts: DraftOverlay[];
  draftOnly: DraftOnlyEvent[];
  revisions: RevisionCopy[];
  removed: string[];
  versions: Record<string, number>;
  notes: string[];
};

type Sections = Map<string, CmsSectionDoc>;

const lenientV2 = V2.lenient;

function published(sections: Sections, id: string): Doc {
  return fromFirestore<Doc>(sections.get(id)?.published ?? {});
}

function draftOf(sections: Sections, id: string): Doc {
  return fromFirestore<Doc>(sections.get(id)?.draft ?? {});
}

function isPublished(sections: Sections, id: string): boolean {
  const doc = sections.get(id);
  return Boolean(doc?.publishedAt) && Object.keys(fromFirestore<Doc>(doc?.published ?? {})).length > 0;
}

function items<T>(value: Doc): T[] {
  return ((value.items ?? []) as T[]).filter(Boolean);
}

function editionContent(sections: Sections, year: number, read: (id: string) => Doc): EditionContent {
  const base = `edition-${year}`;
  return {
    doc: lenientV2.edition.parse(read(base)) as V2.Edition,
    sessions: items(read(`${base}-sessions`)),
    speakers: items(read(`${base}-speakers`)),
    sponsors: items(read(`${base}-sponsors`)),
    partners: items(read(`${base}-partners`)),
    faqs: items(read(`${base}-faqs`)),
  };
}

function withoutId(doc: Doc): Doc {
  return Object.fromEntries(Object.entries(doc).filter(([key]) => key !== "id"));
}

export function isV2Cms(ids: Iterable<string>): boolean {
  const all = [...ids];
  return all.some((id) => EDITION_SECTION.test(id)) && !all.some((id) => id.startsWith("event-"));
}

export function planUpgrade(sections: Sections): UpgradePlan {
  const notes: string[] = [];
  const years = [...sections.keys()].flatMap((id) => {
    const match = EDITION_SECTION.exec(id);
    return match && !match[2] ? [Number(match[1])] : [];
  });
  const publishedYears = years.filter((year) => isPublished(sections, `edition-${year}`));
  const draftYears = years.filter((year) => !publishedYears.includes(year));
  const readPublished = (id: string) => published(sections, id);
  const readDraft = (id: string) => draftOf(sections, id);

  const site = lenientV2.siteConfig.parse(readPublished("site-config")) as V2.SiteConfig;
  const content: V2Content = {
    site,
    siteApp: lenientV2.siteApp.parse(readPublished("site-app")) as V2.SiteApp,
    editions: Object.fromEntries(
      publishedYears.map((year) => [year, editionContent(sections, year, readPublished)]),
    ),
    team: items(readPublished("team")),
    events: items(readPublished("events")),
    testimonials: items(readPublished("testimonials")),
    faqs: items(readPublished("faqs")),
    modules: items(readPublished("modules")),
  };
  const data = upgradeData(content);
  const migration = planV3Migration(data);
  const eventIds = new Set(data.events.map((entry) => entry.doc.id));
  for (const year of draftYears) eventIds.add(devfestId(year));

  const drafts: DraftOverlay[] = [];
  const changed = (id: string) => {
    const doc = sections.get(id);
    return Boolean(doc) && !deepEqual(fromFirestore(doc!.draft ?? {}), fromFirestore(doc!.published ?? {}));
  };
  const featured = (year: number) => year === site.activeEdition;

  for (const year of publishedYears) {
    const base = `edition-${year}`;
    const id = devfestId(year);
    if (changed(base)) {
      const draft = upgradeEdition(editionContent(sections, year, readDraft), { featured: featured(year) }).doc;
      drafts.push({ sectionId: eventSectionId(id), draft: withoutId(draft) });
    }
    for (const page of EVENT_PAGES) {
      if (page.collection && changed(`${base}-${page.collection}`)) {
        drafts.push({ sectionId: eventSectionId(id, page.collection), draft: readDraft(`${base}-${page.collection}`) });
      }
    }
  }
  if (changed("site-config")) {
    const draft = lenientV2.siteConfig.parse(readDraft("site-config")) as V2.SiteConfig;
    drafts.push({ sectionId: "site-config", draft: upgradeSite(draft, eventIds) });
  }
  if (changed("modules")) {
    drafts.push({ sectionId: "modules", draft: { items: items<V2.ModuleDoc>(readDraft("modules")).map(upgradeModule) } });
  }
  for (const id of ["team", "testimonials", "faqs", "site-app"]) {
    if (changed(id)) drafts.push({ sectionId: id, draft: readDraft(id) });
  }

  const draftOnly: DraftOnlyEvent[] = draftYears.map((year) => {
    const converted = upgradeEdition(editionContent(sections, year, readDraft), { featured: false });
    const lists = Object.fromEntries(
      EVENT_PAGES.flatMap((page) =>
        page.collection ? [[page.collection, readDraft(`edition-${year}-${page.collection}`)]] : [],
      ),
    );
    return { id: devfestId(year), title: converted.doc.title, draft: withoutId(converted.doc), lists };
  });

  if (changed("events")) {
    const publishedIds = new Set(content.events.map((event) => event.id));
    for (const event of items<V2.CommunityEvent>(readDraft("events"))) {
      const parsed = lenientV2.communityEvent.parse(event) as V2.CommunityEvent;
      const target = data.events.find((entry) => entry.doc.id === parsed.id);
      const upgraded = upgradeCommunityEvent(parsed, target?.doc.id ?? parsed.id);
      if (!publishedIds.has(parsed.id)) {
        draftOnly.push({
          id: upgraded.doc.id,
          title: upgraded.doc.title,
          draft: withoutId(upgraded.doc),
          lists: { speakers: { items: upgraded.speakers } },
        });
      } else {
        drafts.push({ sectionId: eventSectionId(upgraded.doc.id), draft: withoutId(upgraded.doc) });
        drafts.push({ sectionId: eventSectionId(upgraded.doc.id, "speakers"), draft: { items: upgraded.speakers } });
      }
    }
    notes.push("Community events had unpublished edits; they were carried over as event drafts.");
  }

  const revisions: RevisionCopy[] = [];
  for (const year of years) {
    const id = devfestId(year);
    revisions.push({
      from: `edition-${year}`,
      to: eventSectionId(id),
      convert: (value) =>
        withoutId(
          upgradeEdition(
            { doc: lenientV2.edition.parse(value) as V2.Edition, sessions: [], speakers: [], sponsors: [], partners: [], faqs: [] },
            { featured: featured(year) },
          ).doc,
        ),
    });
    for (const page of EVENT_PAGES) {
      if (page.collection) {
        revisions.push({
          from: `edition-${year}-${page.collection}`,
          to: eventSectionId(id, page.collection),
          convert: (value) => value,
        });
      }
    }
  }
  revisions.push({
    from: "site-config",
    to: "site-config",
    convert: (value) => upgradeSite(lenientV2.siteConfig.parse(value) as V2.SiteConfig, eventIds),
  });
  revisions.push({
    from: "modules",
    to: "modules",
    convert: (value) => ({ items: items<V2.ModuleDoc>(value).map(upgradeModule) }),
  });

  const removed = [...sections.keys()].filter((id) => V2_ONLY.test(id));
  const versions: Record<string, number> = {};
  const next = (from: string) => (sections.get(from)?.version ?? 0) + 1;
  for (const copy of revisions) versions[copy.to] = next(copy.from);
  for (const id of ["team", "testimonials", "faqs", "site-app"]) versions[id] = next(id);
  if (content.events.length) notes.push(`${content.events.length} community events became events.`);
  if (draftYears.length) notes.push(`Unpublished DevFest drafts kept as drafts: ${draftYears.join(", ")}.`);
  return { data, migration, drafts, draftOnly, revisions, removed, versions, notes };
}

export async function readSections(db: Firestore): Promise<Sections> {
  const snapshot = await sectionsRef(db).get();
  return new Map(snapshot.docs.map((doc) => [doc.id, doc.data()]));
}

export async function copyRevisions(db: Firestore, plan: UpgradePlan): Promise<number> {
  let writes = 0;
  for (const copy of plan.revisions) {
    const snapshot = await revisionsRef(db, copy.from).get();
    for (const revision of snapshot.docs) {
      const data = revision.data();
      const converted = toFirestore(copy.convert(fromFirestore<Doc>(data.data ?? {})));
      if (copy.from === copy.to) await revision.ref.update({ data: converted });
      else await revisionsRef(db, copy.to).doc(revision.id).set({ ...data, data: converted });
      writes += 1;
    }
  }

  return writes;
}

export async function applyUpgradeExtras(db: Firestore, plan: UpgradePlan, actorEmail: string): Promise<number> {
  let writes = 0;
  const now = FieldValue.serverTimestamp();

  for (const event of plan.draftOnly) {
    for (const page of EVENT_PAGES) {
      const id = eventSectionId(event.id, page.collection);
      const draft = page.collection ? (event.lists[page.collection] ?? { items: [] }) : event.draft;
      await sectionRef(db, id).set({
        kind: page.collection ? "list" : "singleton",
        scope: { type: "event", eventId: event.id },
        draft: toFirestore(draft),
        published: page.collection ? { items: [] } : {},
        version: 1,
        draftVersion: 1,
        draftUpdatedAt: now,
        draftUpdatedBy: actorEmail,
      } as unknown as CmsSectionDoc);
      writes += 1;
    }
  }

  for (const overlay of plan.drafts) {
    await sectionRef(db, overlay.sectionId).update({
      draft: toFirestore(overlay.draft),
      draftVersion: 2,
      draftUpdatedAt: now,
      draftUpdatedBy: actorEmail,
    });
    writes += 1;
  }

  const showcase = await db.collection("showcase").get();
  for (const doc of showcase.docs) {
    const edition = doc.get("edition");
    if (typeof edition === "number" && !doc.get("eventId")) {
      await doc.ref.update({ eventId: devfestId(edition) });
      writes += 1;
    }
  }

  for (const id of plan.removed) {
    await db.recursiveDelete(sectionRef(db, id));
    writes += 1;
  }
  return writes;
}

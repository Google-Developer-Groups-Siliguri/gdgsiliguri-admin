import "server-only";

import { FieldValue } from "firebase-admin/firestore";

import { ALL_LEGACY_EDITION_NODES } from "@/lib/legacy/nodes";
import {
  EVENT_ID_PATTERN,
  EVENT_SECTION_KEYS,
  EVENT_TYPE_LABELS,
  EVENT_TYPES,
  type EventDoc,
  type EventType,
  type ModuleDoc,
  type Partner,
} from "@/lib/schema/v3";
import { toFirestore } from "@/lib/schema/v2/convert";
import { eventSectionId, eventSections, EVENT_PAGES } from "@/lib/sections/registry";
import { slugify } from "@/lib/slug";
import { isoInZone } from "@/lib/time/tz";

import { bundlePath, eventBundleId } from "./bundles";
import { ContentError } from "./errors";
import { auditRef, sectionRef } from "./paths";
import { rebuildBundles } from "./publish";
import { auditEntry, db, getSection, type Actor } from "./repository";
import { syncLegacy } from "./sync";

type Doc = Record<string, unknown>;

const NOT_COPIED = new Set(["highlight", "recap", "techStack", "updatedAt", "nav", "registration", "summary", "tagline"]);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DEFAULT_ZONE = "Asia/Kolkata";

export type NewEvent = {
  type: EventType;
  title: string;
  id?: string;
  date: string;
  startTime: string;
  endDate?: string;
  endTime: string;
  from?: string;
  copyPartners?: boolean;
};

export function suggestEventId(title: string, date: string): string {
  const year = date.slice(0, 4);
  const base = slugify(title);
  return base.includes(year) ? base : slugify(`${title} ${year}`);
}

function noSections(): EventDoc["sections"] {
  return Object.fromEntries(EVENT_SECTION_KEYS.map((key) => [key, false])) as EventDoc["sections"];
}

export function eventDraft(input: NewEvent, source?: EventDoc): Doc {
  const timeZone = source?.timeZone ?? DEFAULT_ZONE;
  const rest = source ? Object.fromEntries(Object.entries(source).filter(([key]) => !NOT_COPIED.has(key))) : {};
  return {
    tracks: [],
    calls: {},
    ...rest,
    type: input.type,
    title: input.title.trim(),
    timeZone,
    startAt: isoInZone(input.date, input.startTime, timeZone),
    endAt: isoInZone(input.endDate || input.date, input.endTime, timeZone),
    registration: {},
    sections: noSections(),
  };
}

function checked(input: NewEvent): NewEvent & { id: string } {
  if (!(EVENT_TYPES as readonly string[]).includes(input.type)) throw new ContentError("Choose a type.", "invalid");
  if (!input.title?.trim()) throw new ContentError("Give the event a title.", "invalid");
  if (!DATE.test(input.date) || (input.endDate && !DATE.test(input.endDate))) {
    throw new ContentError("Pick the event date.", "invalid");
  }
  if (!TIME.test(input.startTime) || !TIME.test(input.endTime)) {
    throw new ContentError("Pick when the event starts and ends.", "invalid");
  }
  const id = input.id?.trim() || suggestEventId(input.title, input.date);
  if (!EVENT_ID_PATTERN.test(id) || id.length > 60) {
    throw new ContentError("The link name can only use lowercase letters, numbers and single hyphens.", "invalid");
  }
  const startsAt = Date.parse(isoInZone(input.date, input.startTime, DEFAULT_ZONE));
  const endsAt = Date.parse(isoInZone(input.endDate || input.date, input.endTime, DEFAULT_ZONE));
  if (!(endsAt > startsAt)) throw new ContentError("The event must end after it starts.", "invalid");
  return { ...input, id };
}

export async function createEvent(raw: NewEvent, actor: Actor): Promise<{ id: string }> {
  const input = checked(raw);
  const source = input.from ? ((await getSection(eventSectionId(input.from))).published as EventDoc) : undefined;
  const partners =
    input.from && input.copyPartners
      ? ((await getSection(eventSectionId(input.from, "partners"))).published.items as Partner[])
      : [];
  const defs = eventSections({ id: input.id, title: input.title }, { featuredEventId: null });
  const values = new Map<string, Doc>([
    [eventSectionId(input.id), eventDraft(input, source)],
    [eventSectionId(input.id, "partners"), { items: partners }],
  ]);

  await db().runTransaction(async (tx) => {
    const existing = await tx.get(sectionRef(db(), eventSectionId(input.id)));
    if (existing.exists) throw new ContentError(`An event called "${input.id}" already exists.`, "already_exists");
    for (const def of defs) {
      const draft = values.get(def.id) ?? (def.kind === "list" ? { items: [] } : {});
      tx.create(sectionRef(db(), def.id), {
        kind: def.kind,
        scope: def.scope,
        draft: toFirestore(draft),
        published: def.kind === "list" ? { items: [] } : {},
        version: 1,
        draftVersion: 1,
        draftUpdatedAt: FieldValue.serverTimestamp(),
        draftUpdatedBy: actor.email,
      });
    }
    const copied = source ? ` from ${source.title}` : "";
    tx.create(
      auditRef(db()).doc(),
      auditEntry(
        actor,
        "event_create",
        `Created the ${EVENT_TYPE_LABELS[input.type]} event ${input.title}${copied}`,
        eventSectionId(input.id),
      ),
    );
  });
  return { id: input.id };
}

export async function deleteEvent(id: string, actor: Actor): Promise<void> {
  const firestore = db();
  const event = await getSection(eventSectionId(id));
  const site = await getSection("site-config");
  if ([site.published.featuredEventId, site.draft.featuredEventId].includes(id)) {
    throw new ContentError("This is the featured event. Feature another event first.", "invalid");
  }
  const modules = await getSection("modules");
  const users = [...((modules.published.items ?? []) as ModuleDoc[]), ...((modules.draft.items ?? []) as ModuleDoc[])]
    .filter((module) => module.eventId === id)
    .map((module) => module.title || module.id);
  if (users.length) {
    throw new ContentError(`Move or remove these modules first: ${[...new Set(users)].join(", ")}.`, "invalid");
  }

  const title = String(event.published.title || event.draft.title || id);
  await firestore.recursiveDelete(firestore.doc(`events/${id}`));
  await firestore.doc(bundlePath(eventBundleId(id))).delete();
  for (const page of EVENT_PAGES) {
    await firestore.recursiveDelete(sectionRef(firestore, eventSectionId(id, page.collection)));
  }
  await auditRef(firestore).add(auditEntry(actor, "event_delete", `Deleted the event ${title}`, eventSectionId(id)));
  if (event.publishedAt) {
    await rebuildBundles(["site", "events"], actor, ["home", "editions"]);
    await syncLegacy([...ALL_LEGACY_EDITION_NODES, "home/pastDevfests", "events"], actor).catch(() => null);
  }
}

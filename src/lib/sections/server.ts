import "server-only";

import type { Firestore } from "firebase-admin/firestore";

import { ContentError } from "@/lib/cms/errors";
import { sectionRef, sectionsRef } from "@/lib/cms/paths";
import { EVENT_TYPES, type EventDoc, type EventType, type ModuleDoc } from "@/lib/schema/v3";
import { fromFirestore } from "@/lib/schema/v2/convert";

import {
  buildRegistry,
  eventSectionId,
  isSectionId,
  parseSectionId,
  sectionDefFor,
  UnknownSectionError,
  type EventSummary,
  type ModuleSummary,
  type RegistryInput,
  type SectionDef,
} from "./registry";

const EVENT_DOC = /^event-([a-z0-9]+(?:-[a-z0-9]+)*)$/;

function moduleSummaries(value: unknown): ModuleSummary[] {
  const items = (value as { items?: Partial<ModuleDoc>[] } | undefined)?.items ?? [];
  return items
    .filter((item): item is ModuleDoc => typeof item.id === "string" && item.id !== "")
    .map(({ id, title, type, eventId, icon }) => ({ id, title, type, eventId, icon }));
}

function eventType(value: unknown): EventType {
  return (EVENT_TYPES as readonly unknown[]).includes(value) ? (value as EventType) : "other";
}

export function eventSummary(id: string, doc: { published?: unknown; draft?: unknown; publishedAt?: unknown }): EventSummary {
  const published = fromFirestore<Partial<EventDoc>>(doc.published ?? {});
  const draft = fromFirestore<Partial<EventDoc>>(doc.draft ?? {});
  const isPublished = Boolean(doc.publishedAt) && Boolean(published.title);
  const value = isPublished ? published : draft;
  return {
    id,
    title: value.title ?? "",
    type: eventType(value.type),
    ...(value.startAt ? { startAt: value.startAt } : {}),
    ...(value.endAt ? { endAt: value.endAt } : {}),
    ...(value.timeZone ? { timeZone: value.timeZone } : {}),
    published: isPublished,
    ...(isPublished && value.nav ? { nav: { show: Boolean(value.nav.show), order: value.nav.order ?? 0 } } : {}),
  };
}

export async function loadRegistryInput(db: Firestore): Promise<RegistryInput> {
  const snapshot = await sectionsRef(db).get();
  const docs = new Map(snapshot.docs.map((doc) => [doc.id, doc.data()]));
  const siteConfig = fromFirestore<{ featuredEventId?: string }>(docs.get("site-config")?.published ?? {});
  const events = [...docs.entries()].flatMap(([id, doc]) => {
    const match = EVENT_DOC.exec(id);
    return match ? [eventSummary(match[1], doc)] : [];
  });
  const modulesDoc = docs.get("modules");
  const modules = new Map<string, ModuleSummary>();
  for (const value of [modulesDoc?.published, modulesDoc?.draft]) {
    for (const summary of moduleSummaries(fromFirestore(value))) modules.set(summary.id, summary);
  }
  return { featuredEventId: siteConfig.featuredEventId ?? null, events, modules: [...modules.values()] };
}

export async function allSections(db: Firestore): Promise<SectionDef[]> {
  return buildRegistry(await loadRegistryInput(db));
}

export async function getSectionDef(db: Firestore, id: string): Promise<SectionDef> {
  if (!isSectionId(id)) throw new ContentError("Unknown section.", "unknown_section");
  const input = await loadRegistryInput(db);
  const parsed = parseSectionId(id);
  if (parsed.type === "event" && !(await sectionRef(db, eventSectionId(parsed.eventId)).get()).exists) {
    throw new ContentError(`The event "${parsed.eventId}" doesn't exist.`, "unknown_section");
  }
  try {
    return sectionDefFor(id, input);
  } catch (error) {
    if (error instanceof UnknownSectionError) throw new ContentError("Unknown section.", "unknown_section");
    throw error;
  }
}

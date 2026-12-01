import type { Event, EventCollection } from "@/lib/schema/v3";
import { eventYear } from "@/lib/schema/v3/helpers";
import { parseSectionId, type SectionDef } from "@/lib/sections/registry";

import { devfestYears, legacyActiveYear } from "./adapter";
import type { LegacyBundleId } from "./bundles";
import { ALL_LEGACY_EDITION_NODES, type LegacyNode } from "./nodes";

type Doc = Record<string, unknown>;

export type LegacyImpact = { bundles: LegacyBundleId[]; nodes: LegacyNode[] };

export type LegacyContext = { active: number | null; years: Map<string, number> };

const NONE: LegacyImpact = { bundles: [], nodes: [] };

const LIST_NODES: Record<EventCollection, LegacyNode[]> = {
  sessions: ["schedule"],
  speakers: ["speakers", "schedule"],
  sponsors: ["sponsors"],
  partners: ["communityPartners"],
  faqs: ["FAQs"],
};

const HOME_LISTS: EventCollection[] = ["sponsors", "partners", "faqs"];

const COMMUNITY_NODES: Record<string, LegacyNode> = {
  team: "teams",
  testimonials: "feedbacks",
  faqs: "home/gdgFAQs",
};

const SITE_NODES: LegacyNode[] = ["eventDetails", "home/gdgFAQs", "teams", "feedbacks", "events", "home/pastDevfests"];

const EVENT_NODES: LegacyNode[] = [...ALL_LEGACY_EDITION_NODES, "home/pastDevfests", "events"];

export function legacyContext(site: { featuredEventId?: string }, events: Event[]): LegacyContext {
  return { active: legacyActiveYear(site, events), years: devfestYears(events) };
}

function editionBundles(years: Iterable<number>): LegacyBundleId[] {
  return [...new Set(years)].map((year) => `edition-${year}` as const);
}

function devfestYearOf(value: Doc): number | null {
  if (value.type !== "devfest" || typeof value.startAt !== "string" || typeof value.timeZone !== "string") return null;
  if (!Number.isFinite(Date.parse(value.startAt))) return null;
  return eventYear({ startAt: value.startAt, timeZone: value.timeZone });
}

function moduleYears(value: Doc, years: Map<string, number>): number[] {
  const items = (value.items ?? []) as { eventId?: string }[];
  return items.flatMap((module) => {
    const year = module.eventId ? years.get(module.eventId) : undefined;
    return year === undefined ? [] : [year];
  });
}

function unique(impact: LegacyImpact): LegacyImpact {
  return { bundles: [...new Set(impact.bundles)], nodes: [...new Set(impact.nodes)] };
}

export function legacyImpact(def: SectionDef, context: LegacyContext, previous: Doc, next: Doc): LegacyImpact {
  const parsed = parseSectionId(def.id);
  const years = [...context.years.values()];

  if (parsed.type === "site-app") return NONE;
  if (parsed.type === "site-config") {
    return unique({ bundles: ["home", ...editionBundles(years)], nodes: [...SITE_NODES, ...ALL_LEGACY_EDITION_NODES] });
  }
  if (parsed.type === "community") {
    return { bundles: ["home"], nodes: [COMMUNITY_NODES[parsed.collection]] };
  }
  if (parsed.type === "modules") {
    const touched = [...moduleYears(previous, context.years), ...moduleYears(next, context.years)];
    return { bundles: ["home", ...editionBundles(touched)], nodes: [] };
  }
  if (parsed.type === "module") {
    const year = [...context.years.entries()].find(([id]) => def.bundles.includes(`event-${id}`))?.[1];
    return { bundles: ["home", ...editionBundles(year === undefined ? [] : [year])], nodes: [] };
  }

  const year = context.years.get(parsed.eventId);
  if (!parsed.collection) {
    const touched = [...years, devfestYearOf(previous), devfestYearOf(next)].filter(
      (entry): entry is number => entry !== null,
    );
    return unique({ bundles: ["home", "editions", ...editionBundles(touched)], nodes: EVENT_NODES });
  }
  if (year === undefined) {
    return parsed.collection === "speakers" ? { bundles: ["home"], nodes: ["events"] } : NONE;
  }
  const active = year === context.active;
  const bundles: LegacyBundleId[] = [`edition-${year}`];
  if (active && HOME_LISTS.includes(parsed.collection)) bundles.push("home");
  return { bundles, nodes: active ? LIST_NODES[parsed.collection] : [] };
}


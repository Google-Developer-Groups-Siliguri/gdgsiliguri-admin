import type { z } from "zod";

import type { BundleId } from "@/lib/cms/bundles";
import { lenient, strict, type EventCollection, type EventType, type ItemModuleType, type ModuleDoc } from "@/lib/schema/v3";
import { isItemModule } from "@/lib/schema/v3";
import { eventYear } from "@/lib/schema/v3/helpers";

export type { BundleId } from "@/lib/cms/bundles";

const EVENT_ID = "[a-z0-9]+(?:-[a-z0-9]+)*";
const COLLECTIONS = "sessions|speakers|sponsors|partners|faqs";

export const SECTION_ID_PATTERN = new RegExp(
  `^(site-config|site-app|event-${EVENT_ID}(?:--(?:${COLLECTIONS}))?|team|testimonials|faqs|modules|module-[a-z0-9-]+)$`,
);

export type SectionKind = "singleton" | "list";
export type SectionGroup = "Site" | "Events" | "Community" | "Modules";

export type SectionScope =
  | { type: "site" }
  | { type: "event"; eventId: string }
  | { type: "community" }
  | { type: "module"; moduleId?: string };

export type SingletonTarget = { type: "doc"; path: string };
export type ListTarget = { type: "collection"; path: string };

export type SectionSchemas = { lenient: z.ZodType; strict: z.ZodType };

export type SectionDef = {
  id: string;
  kind: SectionKind;
  label: string;
  shortLabel: string;
  group: SectionGroup;
  href: string;
  icon: string;
  scope: SectionScope;
  schema: SectionSchemas;
  itemSchema?: SectionSchemas;
  target: SingletonTarget | ListTarget;
  bundles: BundleId[];
  visibilityKey?: { doc: "site" | "event"; key: string };
  ownerOnly?: boolean;
  noun?: string;
};

export type ParsedSectionId =
  | { type: "site-config" }
  | { type: "site-app" }
  | { type: "event"; eventId: string; collection?: EventCollection }
  | { type: "community"; collection: "team" | "testimonials" | "faqs" }
  | { type: "modules" }
  | { type: "module"; moduleId: string };

export class UnknownSectionError extends Error {
  constructor(readonly sectionId: string) {
    super(`Unknown section: ${sectionId}`);
    this.name = "UnknownSectionError";
  }
}

export function isSectionId(value: unknown): value is string {
  return typeof value === "string" && SECTION_ID_PATTERN.test(value);
}

export function eventSectionId(eventId: string, collection?: EventCollection): string {
  return collection ? `event-${eventId}--${collection}` : `event-${eventId}`;
}

export function parseSectionId(id: string): ParsedSectionId {
  if (!isSectionId(id)) throw new UnknownSectionError(id);
  if (id === "site-config" || id === "site-app" || id === "modules") return { type: id };
  if (id === "team" || id === "testimonials" || id === "faqs") return { type: "community", collection: id };
  if (id.startsWith("module-")) return { type: "module", moduleId: id.slice("module-".length) };
  const [eventId, collection] = id.slice("event-".length).split("--");
  return { type: "event", eventId, ...(collection ? { collection: collection as EventCollection } : {}) };
}

function schemas<K extends keyof typeof strict>(key: K): SectionSchemas {
  return { lenient: lenient[key] as z.ZodType, strict: strict[key] as z.ZodType };
}

export function siteSections(): SectionDef[] {
  return [
    {
      id: "site-config",
      kind: "singleton",
      label: "Site",
      shortLabel: "Site",
      group: "Site",
      href: "/settings/site",
      icon: "tune",
      scope: { type: "site" },
      schema: schemas("siteConfig"),
      target: { type: "doc", path: "site/config" },
      bundles: ["site"],
    },
    {
      id: "site-app",
      kind: "singleton",
      label: "App settings",
      shortLabel: "App",
      group: "Site",
      href: "/settings/app",
      icon: "smartphone",
      scope: { type: "site" },
      schema: schemas("siteApp"),
      target: { type: "doc", path: "site/app" },
      bundles: [],
      ownerOnly: true,
    },
  ];
}

export type EventPage = {
  route: string;
  label: string;
  icon: string;
  collection?: EventCollection;
};

export const EVENT_PAGES: EventPage[] = [
  { route: "details", label: "Details", icon: "event" },
  { route: "schedule", label: "Agenda", icon: "schedule", collection: "sessions" },
  { route: "speakers", label: "Speakers", icon: "record_voice_over", collection: "speakers" },
  { route: "sponsors", label: "Sponsors", icon: "handshake", collection: "sponsors" },
  { route: "partners", label: "Partners", icon: "diversity_3", collection: "partners" },
  { route: "faq", label: "FAQ", icon: "quiz", collection: "faqs" },
];

type EventListSpec = {
  collection: EventCollection;
  label: string;
  noun: string;
  schema: keyof typeof strict;
  item: keyof typeof strict;
  visibility: string;
  inSite: boolean;
  inCards: boolean;
};

const EVENT_LISTS: EventListSpec[] = [
  {
    collection: "sessions",
    label: "Agenda",
    noun: "session",
    schema: "sessions",
    item: "session",
    visibility: "schedule",
    inSite: false,
    inCards: false,
  },
  {
    collection: "speakers",
    label: "Speakers",
    noun: "speaker",
    schema: "speakers",
    item: "speaker",
    visibility: "speakers",
    inSite: false,
    inCards: true,
  },
  {
    collection: "sponsors",
    label: "Sponsors",
    noun: "sponsor",
    schema: "sponsors",
    item: "sponsor",
    visibility: "sponsors",
    inSite: true,
    inCards: false,
  },
  {
    collection: "partners",
    label: "Community partners",
    noun: "partner",
    schema: "partners",
    item: "partner",
    visibility: "partners",
    inSite: true,
    inCards: false,
  },
  {
    collection: "faqs",
    label: "FAQ",
    noun: "question",
    schema: "faqs",
    item: "faq",
    visibility: "faqs",
    inSite: true,
    inCards: false,
  },
];

export type EventSummary = {
  id: string;
  title: string;
  type: EventType;
  startAt?: string;
  endAt?: string;
  timeZone?: string;
  published: boolean;
  nav?: { show: boolean; order: number };
};

export function devfestYearsOf(events: EventSummary[]): number[] {
  const years = events.flatMap((event) =>
    event.type === "devfest" && event.startAt && Number.isFinite(Date.parse(event.startAt))
      ? [eventYear({ startAt: event.startAt, timeZone: event.timeZone ?? "Asia/Kolkata" })]
      : [],
  );
  return [...new Set(years)].sort((a, b) => b - a);
}

export function eventHref(eventId: string, route = "details"): string {
  return `/events/${eventId}/${route}`;
}

export function eventSections(
  event: Pick<EventSummary, "id" | "title">,
  { featuredEventId }: { featuredEventId: string | null },
): SectionDef[] {
  const name = event.title || event.id;
  const own: BundleId = `event-${event.id}`;
  const featured = event.id === featuredEventId;
  const doc: SectionDef = {
    id: eventSectionId(event.id),
    kind: "singleton",
    label: `${name} · Details`,
    shortLabel: "Details",
    group: "Events",
    href: eventHref(event.id),
    icon: "event",
    scope: { type: "event", eventId: event.id },
    schema: schemas("event"),
    target: { type: "doc", path: `events/${event.id}` },
    bundles: ["site", "events", own],
  };
  const lists = EVENT_LISTS.map((spec): SectionDef => {
    const page = EVENT_PAGES.find((entry) => entry.collection === spec.collection)!;
    const bundles: BundleId[] = [own];
    if (spec.inCards) bundles.push("events", "site");
    else if (featured && spec.inSite) bundles.push("site");
    return {
      id: eventSectionId(event.id, spec.collection),
      kind: "list",
      label: `${name} · ${spec.label}`,
      shortLabel: page.label,
      group: "Events",
      href: eventHref(event.id, page.route),
      icon: page.icon,
      scope: { type: "event", eventId: event.id },
      schema: schemas(spec.schema),
      itemSchema: schemas(spec.item),
      target: { type: "collection", path: `events/${event.id}/${spec.collection}` },
      bundles,
      visibilityKey: { doc: "event", key: spec.visibility },
      noun: spec.noun,
    };
  });
  return [doc, ...lists];
}

type CommunitySpec = {
  id: "team" | "testimonials" | "faqs";
  label: string;
  shortLabel: string;
  route: string;
  icon: string;
  noun: string;
  schema: keyof typeof strict;
  item: keyof typeof strict;
};

const COMMUNITY_LISTS: CommunitySpec[] = [
  {
    id: "team",
    label: "Team",
    shortLabel: "Team",
    route: "team",
    icon: "groups",
    noun: "member",
    schema: "team",
    item: "teamMember",
  },
  {
    id: "testimonials",
    label: "Reviews",
    shortLabel: "Reviews",
    route: "reviews",
    icon: "reviews",
    noun: "review",
    schema: "testimonials",
    item: "testimonial",
  },
  {
    id: "faqs",
    label: "Community FAQ",
    shortLabel: "FAQ",
    route: "faq",
    icon: "help",
    noun: "question",
    schema: "faqs",
    item: "faq",
  },
];

export function communitySections(): SectionDef[] {
  return COMMUNITY_LISTS.map((spec) => ({
    id: spec.id,
    kind: "list",
    label: spec.label,
    shortLabel: spec.shortLabel,
    group: "Community",
    href: `/community/${spec.route}`,
    icon: spec.icon,
    scope: { type: "community" },
    schema: schemas(spec.schema),
    itemSchema: schemas(spec.item),
    target: { type: "collection", path: spec.id },
    bundles: ["site"],
    visibilityKey: { doc: "site", key: spec.id },
    noun: spec.noun,
  }));
}

export function moduleItemsSchemas(type: ItemModuleType): SectionSchemas {
  return { lenient: lenient.moduleItems(type), strict: strict.moduleItems(type) };
}

export function moduleItemSchemas(type: ItemModuleType): SectionSchemas {
  return { lenient: lenient.itemSchemas[type], strict: strict.itemSchemas[type] };
}

export type ModuleSummary = Pick<ModuleDoc, "id" | "title" | "type" | "eventId" | "icon">;

function moduleEventBundles(modules: Pick<ModuleDoc, "eventId">[]): BundleId[] {
  return [...new Set(modules.flatMap((module) => (module.eventId ? [`event-${module.eventId}` as BundleId] : [])))];
}

export function moduleSections(modules: ModuleSummary[]): SectionDef[] {
  const registry: SectionDef = {
    id: "modules",
    kind: "list",
    label: "Modules",
    shortLabel: "Modules",
    group: "Modules",
    href: "/modules",
    icon: "widgets",
    scope: { type: "module" },
    schema: schemas("modules"),
    itemSchema: schemas("moduleDoc"),
    target: { type: "collection", path: "modules" },
    bundles: ["site", ...moduleEventBundles(modules)],
    noun: "module",
  };
  const items = modules
    .filter((module) => isItemModule(module.type))
    .map((module): SectionDef => ({
      id: `module-${module.id}`,
      kind: "list",
      label: module.title || module.id,
      shortLabel: module.title || module.id,
      group: "Modules",
      href: `/modules/${module.id}`,
      icon: module.icon || "widgets",
      scope: { type: "module", moduleId: module.id },
      schema: moduleItemsSchemas(module.type as ItemModuleType),
      itemSchema: moduleItemSchemas(module.type as ItemModuleType),
      target: { type: "collection", path: `moduleItems/${module.id}/items` },
      bundles: ["site", ...moduleEventBundles([module])],
      noun: "item",
    }));
  return [registry, ...items];
}

export type RegistryInput = {
  featuredEventId: string | null;
  events: EventSummary[];
  modules: ModuleSummary[];
};

export function buildRegistry({ featuredEventId, events, modules }: RegistryInput): SectionDef[] {
  return [
    ...siteSections(),
    ...events.flatMap((event) => eventSections(event, { featuredEventId })),
    ...communitySections(),
    ...moduleSections(modules),
  ];
}

export function findSection(registry: SectionDef[], id: string): SectionDef {
  const def = registry.find((candidate) => candidate.id === id);
  if (!def) throw new UnknownSectionError(id);
  return def;
}

export function sectionDefFor(id: string, input: RegistryInput): SectionDef {
  const parsed = parseSectionId(id);
  if (parsed.type === "event") {
    const event = input.events.find((entry) => entry.id === parsed.eventId) ?? { id: parsed.eventId, title: "" };
    return findSection(eventSections(event, input), id);
  }
  return findSection(buildRegistry({ ...input, events: [] }), id);
}

export function visibilitySectionId(def: SectionDef): string | null {
  if (!def.visibilityKey) return null;
  if (def.visibilityKey.doc === "site") return "site-config";
  return def.scope.type === "event" ? eventSectionId(def.scope.eventId) : null;
}

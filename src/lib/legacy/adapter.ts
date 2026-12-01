import type * as V2 from "@/lib/schema/v2";
import type * as V3 from "@/lib/schema/v3";
import { eventYear } from "@/lib/schema/v3/helpers";

import type { LegacyBundleReader } from "./bundles";
import type { EditionContent, LegacySources } from "./to-rtdb";

export type V3Source = {
  site(): Promise<V3.SiteConfig>;
  events(): Promise<V3.Event[]>;
  eventContent(id: string): Promise<V3.EventContent>;
  team(): Promise<V3.TeamMember[]>;
  testimonials(): Promise<V3.Testimonial[]>;
  faqs(): Promise<V3.Faq[]>;
  blogs(): Promise<V3.Blog[]>;
  showcase(): Promise<V3.ShowcaseItem[]>;
  modules(): Promise<V3.ModuleDoc[]>;
  moduleItems(moduleId: string): Promise<V3.ModuleItem[]>;
  sourceVersions(): Promise<Record<string, number>>;
};

export type LegacyReader = LegacyBundleReader & { legacySources(): Promise<LegacySources> };

export class LegacyUnavailableError extends Error {
  constructor() {
    super("There is no DevFest event to show in the current app.");
    this.name = "LegacyUnavailableError";
  }
}

function compact<T extends Record<string, unknown>>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as T;
}

export const isDevfest = (event: Pick<V3.EventDoc, "type">) => event.type === "devfest";

export function legacyActiveYear(site: Pick<V3.SiteConfig, "featuredEventId">, events: V3.Event[]): number | null {
  const devfests = events.filter(isDevfest);
  const featured = devfests.find((event) => event.id === site.featuredEventId);
  if (featured) return eventYear(featured);
  const latest = [...devfests].sort((a, b) => Date.parse(b.startAt) - Date.parse(a.startAt))[0];
  return latest ? eventYear(latest) : null;
}

export function devfestYears(events: V3.Event[]): Map<string, number> {
  return new Map(events.filter(isDevfest).map((event) => [event.id, eventYear(event)]));
}

export function toLegacySite(site: V3.SiteConfig, activeEdition: number): V2.SiteConfig {
  const { pastEvents, ...sections } = site.sections;
  return compact({
    schemaVersion: 2 as const,
    name: site.name,
    tagline: site.tagline,
    description: site.description,
    email: site.email,
    joinUrl: site.joinUrl,
    links: site.links,
    region: site.region,
    appLinks: site.appLinks,
    activeEdition,
    eventMode: site.eventMode,
    eventModeLeadDays: site.eventModeLeadDays,
    sections: { ...sections, pastEditions: pastEvents },
    updatedAt: site.updatedAt,
  }) as V2.SiteConfig;
}

export class LegacyIncompleteError extends Error {
  constructor(
    readonly eventId: string,
    readonly fields: string[],
  ) {
    super(`The current app needs ${fields.join(", ")} for ${eventId}.`);
    this.name = "LegacyIncompleteError";
  }
}

export function legacyGaps(event: V3.EventDoc, speakers: V3.Speaker[] = []): string[] {
  const gaps: string[] = [];
  if (!event.summary?.trim()) gaps.push("a summary");
  if (!event.venue) gaps.push("a venue");
  if (!event.banner) gaps.push("a banner");
  if (speakers.some((speaker) => !speaker.photo)) gaps.push("a photo for every speaker");
  return gaps;
}

export function toLegacyEdition(event: V3.Event): V2.Edition {
  const gaps = legacyGaps(event);
  if (gaps.length) throw new LegacyIncompleteError(event.id, gaps);
  return compact({
    year: eventYear(event),
    title: event.title,
    theme: event.tagline,
    summary: event.summary!,
    highlight: event.highlight,
    techStack: event.techStack,
    timeZone: event.timeZone,
    startAt: event.startAt,
    endAt: event.endAt,
    registration: event.registration,
    calls: event.calls,
    venue: event.venue!,
    banner: event.banner!,
    badges: event.badges,
    perks: event.perks,
    notes: event.notes,
    tracks: event.tracks,
    speakerFrameDefault: event.speakerFrameDefault,
    sections: event.sections,
    recap: event.recap,
    updatedAt: event.updatedAt,
  }) as V2.Edition;
}

function legacyMedia(media: V3.Media): V2.Media {
  return compact({ url: media.url, alt: media.alt, width: media.width, height: media.height }) as V2.Media;
}

export function toLegacyCommunityEvent(event: V3.Event, speakers: V3.Speaker[]): V2.CommunityEvent {
  const registration = compact({ url: event.registration.url, closesAt: event.registration.closesAt });
  const people = event.sections.speakers
    ? [...speakers]
        .sort((a, b) => a.order - b.order)
        .map((speaker) =>
          compact({
            name: speaker.name,
            headline: speaker.headline,
            photo: speaker.photo ? legacyMedia(speaker.photo) : undefined,
          }),
        )
    : [];
  return compact({
    id: event.id,
    title: event.title,
    tagline: event.tagline,
    description: event.description,
    startAt: event.startAt,
    endAt: event.endAt,
    timeZone: event.timeZone,
    venue: event.venue,
    online: event.online,
    registration: Object.keys(registration).length ? registration : undefined,
    cover: event.banner ? legacyMedia(event.banner) : undefined,
    thumbnail: event.thumbnail,
    speakers: people.length ? people : undefined,
    tags: event.tags,
    updatedAt: event.updatedAt,
  }) as V2.CommunityEvent;
}

export function toLegacyModule(module: V3.ModuleDoc, years: Map<string, number>): V2.ModuleDoc | null {
  const { eventId, placement, ...rest } = module;
  const edition = eventId === undefined ? undefined : years.get(eventId);
  if (eventId !== undefined && edition === undefined) return null;
  const slot = placement.web.slot === "eventSection" ? "devfestSection" : placement.web.slot;
  return compact({
    ...rest,
    edition,
    placement: { ...placement, web: { ...placement.web, slot } },
  }) as V2.ModuleDoc;
}

export function toLegacyShowcase(item: V3.ShowcaseItem, years: Map<string, number>): V2.ShowcaseItem {
  const { eventId, ...rest } = item;
  const edition = eventId === undefined ? item.edition : (years.get(eventId) ?? item.edition);
  return compact({ ...rest, edition }) as V2.ShowcaseItem;
}

const EVENT_SECTION = /^event-(.+?)(?:--(\w+))?$/;

export function toLegacyVersions(versions: Record<string, number>, years: Map<string, number>) {
  return Object.fromEntries(
    Object.entries(versions).flatMap(([id, version]) => {
      const match = EVENT_SECTION.exec(id);
      if (!match) return [[id, version]];
      const year = years.get(match[1]);
      if (year === undefined) return [];
      return [[match[2] ? `edition-${year}-${match[2]}` : `edition-${year}`, version]];
    }),
  );
}

export function legacyReader(read: V3Source): LegacyReader {
  const cache = new Map<string, Promise<unknown>>();
  const memo = <T>(key: string, load: () => Promise<T>): Promise<T> => {
    if (!cache.has(key)) cache.set(key, load());
    return cache.get(key) as Promise<T>;
  };

  const context = () =>
    memo("context", async () => {
      const [site, events] = await Promise.all([read.site(), read.events()]);
      const active = legacyActiveYear(site, events);
      if (active === null) throw new LegacyUnavailableError();
      return { site, events, active, years: devfestYears(events) };
    });

  const devfestFor = async (year: number) => {
    const { events, years } = await context();
    const event = events.find((entry) => years.get(entry.id) === year);
    if (!event) throw new Error(`No DevFest ${year}`);
    return event;
  };

  const editionContent = (year: number) =>
    memo(`edition:${year}`, async (): Promise<EditionContent> => {
      const event = await devfestFor(year);
      const content = await read.eventContent(event.id);
      const gaps = legacyGaps(content.doc, content.speakers);
      if (gaps.length) throw new LegacyIncompleteError(event.id, gaps);
      return {
        doc: toLegacyEdition(content.doc),
        sessions: content.sessions,
        speakers: content.speakers as V2.Speaker[],
        sponsors: content.sponsors,
        partners: content.partners,
        faqs: content.faqs,
      };
    });

  const site = () =>
    memo("site", async () => {
      const { site: config, active } = await context();
      return toLegacySite(config, active);
    });

  const editions = () =>
    memo("editions", async () => (await context()).events.filter(isDevfest).map(toLegacyEdition));

  const events = () =>
    memo("events", async () => {
      const others = (await context()).events.filter((event) => !isDevfest(event));
      return Promise.all(
        others.map(async (event) =>
          toLegacyCommunityEvent(event, event.sections.speakers ? (await read.eventContent(event.id)).speakers : []),
        ),
      );
    });

  const modules = () =>
    memo("modules", async () => {
      const { years } = await context();
      return (await read.modules()).flatMap((module) => toLegacyModule(module, years) ?? []);
    });

  const sourceVersions = () =>
    memo("versions", async () => toLegacyVersions(await read.sourceVersions(), (await context()).years));

  const reader: LegacyReader = {
    site,
    editions,
    editionContent,
    team: () => read.team(),
    events,
    testimonials: () => read.testimonials(),
    faqs: () => read.faqs(),
    blogs: () => read.blogs(),
    showcase: () =>
      memo("showcase", async () => {
        const { years } = await context();
        return (await read.showcase()).map((item) => toLegacyShowcase(item, years));
      }),
    modules,
    moduleItems: (moduleId) => read.moduleItems(moduleId),
    sourceVersions,
    async legacySources() {
      const config = await site();
      const [active, allEditions, team, testimonials, faqs, communityEvents] = await Promise.all([
        editionContent(config.activeEdition),
        editions(),
        reader.team(),
        reader.testimonials(),
        reader.faqs(),
        events(),
      ]);
      return { site: config, active, editions: allEditions, team, testimonials, faqs, events: communityEvents };
    },
  };
  return reader;
}

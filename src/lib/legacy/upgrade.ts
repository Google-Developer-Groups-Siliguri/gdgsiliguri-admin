import type * as V2 from "@/lib/schema/v2";
import type * as V3 from "@/lib/schema/v3";
import { EVENT_SECTION_KEYS } from "@/lib/schema/v3";
import { slugify, uniqueSlug } from "@/lib/slug";

import type { EditionContent } from "./to-rtdb";

export type V3Data = {
  site: V3.SiteConfig;
  siteApp: V3.SiteApp;
  events: V3.EventContent[];
  team: V3.TeamMember[];
  testimonials: V3.Testimonial[];
  faqs: V3.Faq[];
  modules: V3.ModuleDoc[];
};

export type V2Content = {
  site: V2.SiteConfig;
  siteApp: V2.SiteApp;
  editions: Record<number, EditionContent>;
  team: V2.TeamMember[];
  events: V2.CommunityEvent[];
  testimonials: V2.Testimonial[];
  faqs: V2.Faq[];
  modules: V2.ModuleDoc[];
};

const DEFAULT_MEETUP_HOURS = 2;

export function devfestId(year: number): string {
  return `devfest-${year}`;
}

function compact<T extends Record<string, unknown>>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as T;
}

const TYPE_HINTS: [RegExp, V3.EventType][] = [
  [/devfest/i, "devfest"],
  [/\bi\/?o\b.*extended|extended.*\bi\/?o\b/i, "io-extended"],
  [/build with ai/i, "build-with-ai"],
  [/study jam/i, "study-jam"],
  [/workshop|bootcamp/i, "workshop"],
  [/\bcloud\b/i, "cloud"],
];

export function guessEventType(title: string): V3.EventType {
  const hint = TYPE_HINTS.find(([pattern]) => pattern.test(title));
  return hint && hint[1] !== "devfest" ? hint[1] : "meetup";
}

function noSections(): V3.EventDoc["sections"] {
  return Object.fromEntries(EVENT_SECTION_KEYS.map((key) => [key, false])) as V3.EventDoc["sections"];
}

export function upgradeEdition(content: EditionContent, { featured }: { featured: boolean }): V3.EventContent {
  const { doc } = content;
  const event = compact({
    id: devfestId(doc.year),
    type: "devfest" as const,
    title: doc.title,
    tagline: doc.theme,
    summary: doc.summary,
    highlight: doc.highlight,
    techStack: doc.techStack,
    timeZone: doc.timeZone,
    startAt: doc.startAt,
    endAt: doc.endAt,
    registration: doc.registration,
    calls: doc.calls,
    venue: doc.venue,
    banner: doc.banner,
    badges: doc.badges,
    perks: doc.perks,
    notes: doc.notes,
    tracks: doc.tracks,
    speakerFrameDefault: doc.speakerFrameDefault,
    sections: doc.sections,
    recap: doc.recap,
    nav: featured ? { show: true, label: `DevFest ${doc.year}`, order: 10 } : undefined,
    updatedAt: doc.updatedAt,
  }) as V3.Event;
  return {
    doc: event,
    sessions: content.sessions,
    speakers: content.speakers,
    sponsors: content.sponsors,
    partners: content.partners,
    faqs: content.faqs,
  };
}

function plusHours(iso: string, hours: number): string {
  return new Date(Date.parse(iso) + hours * 3600_000).toISOString();
}

export function upgradeCommunityEvent(source: V2.CommunityEvent, id: string): V3.EventContent {
  const taken = new Set<string>();
  const speakers: V3.Speaker[] = (source.speakers ?? []).map((person, index) => {
    const speakerId = uniqueSlug(slugify(person.name) || `speaker-${index + 1}`, taken);
    taken.add(speakerId);
    return compact({
      id: speakerId,
      name: person.name,
      headline: person.headline,
      photo: person.photo ? { ...person.photo, alt: person.photo.alt || person.name } : undefined,
      order: (index + 1) * 10,
    }) as V3.Speaker;
  });
  const registration = compact({ url: source.registration?.url, closesAt: source.registration?.closesAt });
  const event = compact({
    id,
    type: guessEventType(source.title),
    title: source.title,
    tagline: source.tagline,
    description: source.description,
    tags: source.tags,
    timeZone: source.timeZone,
    startAt: source.startAt,
    endAt: source.endAt ?? plusHours(source.startAt, DEFAULT_MEETUP_HOURS),
    online: source.online,
    registration,
    calls: {},
    venue: source.venue,
    banner: source.cover,
    thumbnail: source.thumbnail,
    tracks: [],
    sections: { ...noSections(), speakers: speakers.length > 0, registration: Boolean(registration.url) },
    updatedAt: source.updatedAt,
  }) as V3.Event;
  return { doc: event, sessions: [], speakers, sponsors: [], partners: [], faqs: [] };
}

export function upgradeSite(site: V2.SiteConfig, eventIds: Set<string>): V3.SiteConfig {
  const featured = devfestId(site.activeEdition);
  const { pastEditions, ...sections } = site.sections;
  return compact({
    schemaVersion: 3 as const,
    name: site.name,
    tagline: site.tagline,
    description: site.description,
    email: site.email,
    joinUrl: site.joinUrl,
    links: site.links,
    region: site.region,
    appLinks: site.appLinks,
    featuredEventId: eventIds.has(featured) ? featured : undefined,
    eventMode: site.eventMode,
    eventModeLeadDays: site.eventModeLeadDays,
    sections: { ...sections, pastEvents: pastEditions },
    updatedAt: site.updatedAt,
  }) as V3.SiteConfig;
}

export function upgradeModule(module: V2.ModuleDoc): V3.ModuleDoc {
  const { edition, placement, ...rest } = module;
  const slot = placement.web.slot === "devfestSection" ? "eventSection" : placement.web.slot;
  return compact({
    ...rest,
    eventId: edition === undefined ? undefined : devfestId(edition),
    placement: { ...placement, web: { ...placement.web, slot } },
  }) as V3.ModuleDoc;
}

export function upgradeShowcase(item: V2.ShowcaseItem): V3.ShowcaseItem {
  if (item.eventId || item.edition === undefined) return item;
  return { ...item, eventId: devfestId(item.edition) };
}

export function upgradeData(data: V2Content): V3Data {
  const editions = Object.values(data.editions).map((content) =>
    upgradeEdition(content, { featured: content.doc.year === data.site.activeEdition }),
  );
  const taken = new Set(editions.map((content) => content.doc.id));
  const community = data.events.map((event) => {
    const id = uniqueSlug(event.id, taken);
    taken.add(id);
    return upgradeCommunityEvent(event, id);
  });
  const events = [...editions, ...community];
  return {
    site: upgradeSite(data.site, new Set(events.map((content) => content.doc.id))),
    siteApp: data.siteApp,
    events,
    team: data.team,
    testimonials: data.testimonials,
    faqs: data.faqs,
    modules: data.modules.map(upgradeModule),
  };
}

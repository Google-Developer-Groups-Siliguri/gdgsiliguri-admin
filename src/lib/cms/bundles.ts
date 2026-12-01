import type { V3Source } from "@/lib/legacy/adapter";
import type { Blog, Event, EventContent, ModuleDoc, Speaker } from "@/lib/schema/v3";
import { isItemModule, SPONSOR_TIERS } from "@/lib/schema/v3";
import {
  eventBundle,
  eventsBundle,
  siteBundle,
  type BundleEvent,
  type EventBundle,
  type EventCard,
  type EventsBundle,
  type NavEntry,
  type SiteBundle,
} from "@/lib/schema/v3/bundles";
import { navLabel } from "@/lib/schema/v3/helpers";
import { toMillis } from "@/lib/time/tz";

export type BundleReader = V3Source;

export type BundleId = "site" | "events" | `event-${string}`;

export type BundleMeta = { generatedAt: string };

const MAX_SITE_EVENTS = 50;
const MAX_SITE_BLOGS = 10;
const MAX_FEATURED_SHOWCASE = 6;
const MAX_INLINE_ITEMS = 30;
const ROLE_ORDER = ["organizer", "volunteer", "alumni"];
const SITE_EVENT_LISTS = ["sponsors", "partners", "faqs"];
const EVENT_SECTION = /^event-(.+?)(?:--(\w+))?$/;

export function eventBundleId(eventId: string): BundleId {
  return `event-${eventId}`;
}

export function bundlePath(id: string): string {
  return `bundles/${id}`;
}

function strip<T extends { updatedAt?: string }>(item: T): Omit<T, "updatedAt"> {
  return Object.fromEntries(Object.entries(item).filter(([key]) => key !== "updatedAt")) as Omit<T, "updatedAt">;
}

function compact<T extends Record<string, unknown>>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as T;
}

const byOrder = <T extends { order: number }>(items: T[]) => [...items].sort((a, b) => a.order - b.order);

export function sortSponsors<T extends { tier: string; order: number }>(sponsors: T[]): T[] {
  const rank = (tier: string) => {
    const index = (SPONSOR_TIERS as readonly string[]).indexOf(tier);
    return index < 0 ? SPONSOR_TIERS.length : index;
  };
  return [...sponsors].sort((a, b) => rank(a.tier) - rank(b.tier) || a.order - b.order);
}

export function sortTeam<T extends { role: string; order: number }>(team: T[]): T[] {
  const rank = (role: string) => {
    const index = ROLE_ORDER.indexOf(role);
    return index < 0 ? ROLE_ORDER.length : index;
  };
  return [...team].sort((a, b) => rank(a.role) - rank(b.role) || a.order - b.order);
}

export function sortSessions<T extends { startAt: string; order: number }>(sessions: T[]): T[] {
  return [...sessions].sort((a, b) => toMillis(a.startAt) - toMillis(b.startAt) || a.order - b.order);
}

export function latestBlogs(blogs: Blog[], limit = MAX_SITE_BLOGS): Blog[] {
  return [...blogs]
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || toMillis(b.publishedAt) - toMillis(a.publishedAt))
    .slice(0, limit);
}

export const newestFirst = <T extends { startAt: string }>(events: T[]) =>
  [...events].sort((a, b) => toMillis(b.startAt) - toMillis(a.startAt));

function versionsFor(all: Record<string, number>, test: (id: string) => boolean): Record<string, number> {
  return Object.fromEntries(Object.entries(all).filter(([id]) => test(id)));
}

function eventOf(id: string): { eventId: string; collection?: string } | null {
  const match = EVENT_SECTION.exec(id);
  return match ? { eventId: match[1], ...(match[2] ? { collection: match[2] } : {}) } : null;
}

async function bundleModules(read: BundleReader, modules: ModuleDoc[]) {
  const sorted = [...modules].sort((a, b) => a.placement.web.order - b.placement.web.order || a.id.localeCompare(b.id));
  return Promise.all(
    sorted.map(async (module) => {
      const base = strip(module);
      if (!isItemModule(module.type)) return base;
      const items = byOrder(await read.moduleItems(module.id));
      return items.length <= MAX_INLINE_ITEMS ? { ...base, items: items.map(strip) } : base;
    }),
  );
}

export function toBundleEvent(event: Event): BundleEvent {
  return strip(event) as BundleEvent;
}

export function toEventCard(event: Event, speakers: Speaker[]): EventCard {
  return compact({
    id: event.id,
    type: event.type,
    title: event.title,
    tagline: event.tagline,
    summary: event.summary,
    highlight: event.highlight,
    tags: event.tags,
    timeZone: event.timeZone,
    startAt: event.startAt,
    endAt: event.endAt,
    online: event.online,
    registration: event.registration,
    banner: event.banner,
    thumbnail: event.thumbnail,
    venue: event.venue ? compact({ name: event.venue.name, address: event.venue.address }) : undefined,
    speakerCount: event.sections.speakers ? speakers.length : 0,
  }) as EventCard;
}

export function navEntries(events: Event[]): NavEntry[] {
  return events
    .filter((event) => event.nav?.show)
    .sort((a, b) => (a.nav?.order ?? 0) - (b.nav?.order ?? 0) || toMillis(b.startAt) - toMillis(a.startAt))
    .map((event) => ({ eventId: event.id, label: navLabel(event), path: `/events/${event.id}` }));
}

async function eventCards(read: BundleReader, events: Event[]): Promise<EventCard[]> {
  return Promise.all(
    newestFirst(events).map(async (event) =>
      toEventCard(event, event.sections.speakers ? (await read.eventContent(event.id)).speakers : []),
    ),
  );
}

function featuredContent(content: EventContent): SiteBundle["featured"] {
  const { doc } = content;
  return {
    event: toBundleEvent(doc),
    sponsors: doc.sections.sponsors ? sortSponsors(content.sponsors).map(strip) : [],
    partners: doc.sections.partners ? byOrder(content.partners).map(strip) : [],
    faqs: doc.sections.faqs ? byOrder(content.faqs).map(strip) : [],
  };
}

function feedsSite(id: string, featuredId: string | undefined): boolean {
  const parsed = eventOf(id);
  if (!parsed) return true;
  if (!parsed.collection) return true;
  return parsed.eventId === featuredId && SITE_EVENT_LISTS.includes(parsed.collection);
}

export async function buildSiteBundle(read: BundleReader, { generatedAt }: BundleMeta): Promise<SiteBundle> {
  const site = await read.site();
  const [events, team, testimonials, faqs, blogs, showcase, modules, versions] = await Promise.all([
    read.events(),
    read.team(),
    read.testimonials(),
    read.faqs(),
    read.blogs(),
    read.showcase(),
    read.modules(),
    read.sourceVersions(),
  ]);
  const featuredId = events.some((event) => event.id === site.featuredEventId) ? site.featuredEventId : undefined;
  const shown = site.sections;
  const siteModules = modules.filter(
    (module) => module.enabled && (module.eventId === undefined || module.eventId === featuredId),
  );
  const bundle = {
    schemaVersion: 3,
    generatedAt,
    sourceVersions: versionsFor(versions, (id) => feedsSite(id, featuredId)),
    site: strip(site),
    nav: navEntries(events),
    featured: featuredId ? featuredContent(await read.eventContent(featuredId)) : null,
    events: shown.events ? (await eventCards(read, events)).slice(0, MAX_SITE_EVENTS) : [],
    faqs: shown.faqs ? byOrder(faqs).map(strip) : [],
    testimonials: shown.testimonials ? byOrder(testimonials.filter((item) => item.featured)).map(strip) : [],
    team: shown.team ? sortTeam(team.filter((member) => member.active)).map(strip) : [],
    blogs: shown.blogs ? latestBlogs(blogs).map(strip) : [],
    showcaseFeatured: shown.showcase
      ? byOrder(showcase.filter((item) => item.featured))
          .slice(0, MAX_FEATURED_SHOWCASE)
          .map(strip)
      : [],
    modules: await bundleModules(read, siteModules),
  };
  return siteBundle.parse(bundle);
}

export async function buildEventsBundle(read: BundleReader, { generatedAt }: BundleMeta): Promise<EventsBundle> {
  const [events, versions] = await Promise.all([read.events(), read.sourceVersions()]);
  const bundle = {
    schemaVersion: 3,
    generatedAt,
    sourceVersions: versionsFor(versions, (id) => eventOf(id) !== null),
    items: await eventCards(read, events),
  };
  return eventsBundle.parse(bundle);
}

export async function buildEventBundle(
  read: BundleReader,
  eventId: string,
  { generatedAt }: BundleMeta,
): Promise<EventBundle> {
  const [content, showcase, modules, versions] = await Promise.all([
    read.eventContent(eventId),
    read.showcase(),
    read.modules(),
    read.sourceVersions(),
  ]);
  const { doc, speakers } = content;
  const people = new Map<string, Speaker>(speakers.map((speaker) => [speaker.id, speaker]));
  const sessions = doc.sections.schedule ? sortSessions(content.sessions) : [];
  const sessionIdsBySpeaker = new Map<string, string[]>();
  for (const session of sessions) {
    for (const id of session.speakerIds)
      sessionIdsBySpeaker.set(id, [...(sessionIdsBySpeaker.get(id) ?? []), session.id]);
  }

  const bundle = {
    schemaVersion: 3,
    generatedAt,
    sourceVersions: versionsFor(
      versions,
      (id) => eventOf(id)?.eventId === eventId || id === "modules" || id.startsWith("module-"),
    ),
    event: toBundleEvent(doc),
    sessions: sessions.map((session) => ({
      ...strip(session),
      speakers: session.speakerIds.flatMap((id) => {
        const speaker = people.get(id);
        if (!speaker) return [];
        return [compact({ id, name: speaker.name, headline: speaker.headline, photo: speaker.photo })];
      }),
    })),
    speakers: doc.sections.speakers
      ? byOrder(speakers).map((speaker) => ({
          ...strip(speaker),
          sessionIds: sessionIdsBySpeaker.get(speaker.id) ?? [],
        }))
      : [],
    sponsors: doc.sections.sponsors ? sortSponsors(content.sponsors).map(strip) : [],
    partners: doc.sections.partners ? byOrder(content.partners).map(strip) : [],
    faqs: doc.sections.faqs ? byOrder(content.faqs).map(strip) : [],
    showcase: byOrder(showcase.filter((item) => item.eventId === eventId)).map(strip),
    modules: await bundleModules(
      read,
      modules.filter(
        (module) =>
          module.enabled &&
          (module.eventId === eventId ||
            (module.eventId === undefined && module.placement.web.slot === "eventSection")),
      ),
    ),
  };
  return eventBundle.parse(bundle);
}

export type AnyBundle = SiteBundle | EventsBundle | EventBundle;

export async function buildBundle(id: BundleId, read: BundleReader, meta: BundleMeta): Promise<AnyBundle> {
  if (id === "site") return buildSiteBundle(read, meta);
  if (id === "events") return buildEventsBundle(read, meta);
  return buildEventBundle(read, id.slice("event-".length), meta);
}

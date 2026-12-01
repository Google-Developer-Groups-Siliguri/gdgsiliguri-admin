import { isDevfest, legacyGaps } from "@/lib/legacy/adapter";
import type { EventDoc, Session, SiteConfig, Speaker } from "@/lib/schema/v3";
import { eventYear } from "@/lib/schema/v3/helpers";
import { parseSectionId, type SectionDef } from "@/lib/sections/registry";
import { toMillis } from "@/lib/time/tz";

import type { ContentIssue } from "./errors";
import type { FirestoreReader } from "./reader";

type Doc = Record<string, unknown>;

const EDGE_MS = 2 * 3600_000;

const SITE_LISTS: Record<string, string> = {
  team: "team",
  testimonials: "testimonials",
  faqs: "faqs",
};
const EVENT_LISTS: Record<string, string> = {
  schedule: "sessions",
  speakers: "speakers",
  sponsors: "sponsors",
  partners: "partners",
  faqs: "faqs",
};
const EVENT_STRINGS: Record<string, "perks" | "notes"> = { perks: "perks", notes: "notes" };

function sessionIssues(event: EventDoc, sessions: Session[], speakers: Speaker[]): ContentIssue[] {
  const from = toMillis(event.startAt) - EDGE_MS;
  const to = toMillis(event.endAt) + EDGE_MS;
  const tracks = new Set(event.tracks.map((track) => track.id));
  const people = new Set(speakers.map((speaker) => speaker.id));
  return sessions.flatMap((session, index) => {
    const issues: ContentIssue[] = [];
    const path = (field: string) => ["items", index, field];
    if (toMillis(session.startAt) < from || toMillis(session.endAt) > to) {
      issues.push({ path: path("startAt"), message: "This session is outside the event hours" });
    }
    if (session.trackId && !tracks.has(session.trackId)) {
      issues.push({ path: path("trackId"), message: `There is no "${session.trackId}" track in this event` });
    }
    session.speakerIds.forEach((id, position) => {
      if (!people.has(id)) {
        issues.push({
          path: ["items", index, "speakerIds", position],
          message: `"${id}" is not a published speaker. Publish the speakers first.`,
        });
      }
    });
    return issues;
  });
}

function speakerIssues(event: EventDoc, speakers: Speaker[], sessions: Session[]): ContentIssue[] {
  const tracks = new Set(event.tracks.map((track) => track.id));
  const kept = new Set(speakers.map((speaker) => speaker.id));
  const issues: ContentIssue[] = speakers.flatMap((speaker, index) =>
    speaker.trackId && !tracks.has(speaker.trackId)
      ? [{ path: ["items", index, "trackId"], message: `There is no "${speaker.trackId}" track in this event` }]
      : [],
  );
  for (const session of sessions) {
    for (const id of session.speakerIds) {
      if (!kept.has(id)) {
        issues.push({
          path: ["items"],
          message: `"${id}" speaks in "${session.title}". Remove them from the schedule before deleting them.`,
        });
      }
    }
  }
  if (isDevfest(event)) {
    speakers.forEach((speaker, index) => {
      if (!speaker.photo) {
        issues.push({ path: ["items", index, "photo"], message: "The current app needs a photo for every DevFest speaker" });
      }
    });
  }
  return issues;
}

const LEGACY_FIELDS: Record<string, string[]> = {
  "a summary": ["summary"],
  "a venue": ["venue", "name"],
  "a banner": ["banner", "url"],
};

async function devfestIssues(read: FirestoreReader, eventId: string, event: EventDoc): Promise<ContentIssue[]> {
  const issues: ContentIssue[] = legacyGaps(event).map((gap) => ({
    path: LEGACY_FIELDS[gap] ?? [],
    message: `The current app needs ${gap} for a DevFest`,
  }));
  const year = eventYear(event);
  const others = (await read.events()).filter(
    (other) => other.id !== eventId && isDevfest(other) && eventYear(other) === year,
  );
  if (others.length) {
    issues.push({ path: ["startAt"], message: `${others[0].title} is already the DevFest for ${year}` });
  }
  return issues;
}

async function eventDocIssues(read: FirestoreReader, eventId: string, event: EventDoc): Promise<ContentIssue[]> {
  const base = `events/${eventId}`;
  const [sessions, speakers] = await Promise.all([
    read.collection(`${base}/sessions`) as Promise<Session[]>,
    read.collection(`${base}/speakers`) as Promise<Speaker[]>,
  ]);
  const tracks = new Set(event.tracks.map((track) => track.id));
  const used = new Set(
    [...sessions, ...speakers].map((item) => item.trackId).filter((id): id is string => Boolean(id)),
  );
  const issues: ContentIssue[] = [...used]
    .filter((id) => !tracks.has(id))
    .map((id) => ({ path: ["tracks"], message: `The "${id}" track is still used by sessions or speakers` }));
  for (const [key, collection] of Object.entries(EVENT_LISTS)) {
    if (!event.sections[key as keyof EventDoc["sections"]]) continue;
    if ((await read.collection(`${base}/${collection}`)).length === 0) {
      issues.push({ path: ["sections", key], message: `Publish at least one item before turning ${key} on` });
    }
  }
  for (const [key, field] of Object.entries(EVENT_STRINGS)) {
    if (event.sections[key as keyof EventDoc["sections"]] && !event[field]?.length) {
      issues.push({ path: ["sections", key], message: `Add at least one item before turning ${key} on` });
    }
  }
  if (isDevfest(event)) issues.push(...(await devfestIssues(read, eventId, event)));
  return issues;
}

async function siteIssues(read: FirestoreReader, site: SiteConfig): Promise<ContentIssue[]> {
  const issues: ContentIssue[] = [];
  if (site.featuredEventId && !(await read.doc(`events/${site.featuredEventId}`))) {
    issues.push({ path: ["featuredEventId"], message: "Publish this event before featuring it" });
  }
  if (site.sections.events && (await read.events()).length === 0) {
    issues.push({ path: ["sections", "events"], message: "Publish at least one event before turning events on" });
  }
  for (const [key, collection] of Object.entries(SITE_LISTS)) {
    if (site.sections[key as keyof SiteConfig["sections"]] && (await read.collection(collection)).length === 0) {
      issues.push({ path: ["sections", key], message: `Publish at least one item before turning ${key} on` });
    }
  }
  return issues;
}

async function emptyWhileShown(def: SectionDef, value: Doc, read: FirestoreReader): Promise<ContentIssue[]> {
  const items = value.items;
  if (!def.visibilityKey || !Array.isArray(items) || items.length > 0) return [];
  const parsed = parseSectionId(def.id);
  const ownerPath = parsed.type === "event" ? `events/${parsed.eventId}` : "site/config";
  const owner = (await read.doc(ownerPath)) as { sections?: Record<string, boolean> } | null;
  if (!owner?.sections?.[def.visibilityKey.key]) return [];
  return [{ path: ["items"], message: `${def.label} is shown on the website. Turn it off before removing the last item.` }];
}

export async function crossSectionIssues(def: SectionDef, value: Doc, read: FirestoreReader): Promise<ContentIssue[]> {
  const empty = await emptyWhileShown(def, value, read);
  if (empty.length) return empty;
  const parsed = parseSectionId(def.id);
  if (parsed.type === "site-config") return siteIssues(read, value as SiteConfig);
  if (parsed.type !== "event") return [];

  const base = `events/${parsed.eventId}`;
  if (!parsed.collection) return eventDocIssues(read, parsed.eventId, value as EventDoc);

  const event = (await read.doc(base)) as EventDoc | null;
  if (!event) return [{ path: [], message: "Publish the event details first" }];
  const items = (value.items ?? []) as Doc[];
  if (parsed.collection === "sessions") {
    return sessionIssues(event, items as Session[], (await read.collection(`${base}/speakers`)) as Speaker[]);
  }
  if (parsed.collection === "speakers") {
    return speakerIssues(event, items as Speaker[], (await read.collection(`${base}/sessions`)) as Session[]);
  }
  return [];
}

export function speakersWithoutSessions(speakers: Speaker[], sessions: Session[]): string[] {
  const speaking = new Set(sessions.flatMap((session) => session.speakerIds));
  return speakers.filter((speaker) => !speaking.has(speaker.id)).map((speaker) => speaker.name);
}

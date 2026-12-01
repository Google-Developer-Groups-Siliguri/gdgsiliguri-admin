import { z } from "zod";

import { fields, listOf, uniqueIds, type Mode } from "../v2/common";
import { buildEdition, EDITION_CALL_KEYS, EDITION_SECTION_KEYS } from "../v2/edition";

export const EVENT_TYPES = [
  "devfest",
  "io-extended",
  "build-with-ai",
  "cloud",
  "meetup",
  "workshop",
  "study-jam",
  "other",
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export const EVENT_TYPE_LABELS: Record<EventType, string> = {
  devfest: "DevFest",
  "io-extended": "I/O Extended",
  "build-with-ai": "Build with AI",
  cloud: "Google Cloud",
  meetup: "Meetup",
  workshop: "Workshop",
  "study-jam": "Study Jam",
  other: "Other",
};

export const EVENT_SECTION_KEYS = EDITION_SECTION_KEYS;
export type EventSectionKey = (typeof EVENT_SECTION_KEYS)[number];
export const EVENT_CALL_KEYS = EDITION_CALL_KEYS;
export type EventCallKey = (typeof EVENT_CALL_KEYS)[number];

export const EVENT_COLLECTIONS = ["sessions", "speakers", "sponsors", "partners", "faqs"] as const;
export type EventCollection = (typeof EVENT_COLLECTIONS)[number];

export const EVENT_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function after(a: string | undefined, b: string | undefined): boolean {
  return Boolean(a && b) && Date.parse(a!) > Date.parse(b!);
}

export function buildEvent(mode: Mode) {
  const f = fields(mode);
  const edition = buildEdition(mode);
  const base = edition.editionBase.shape;

  const nav = f.object({
    show: f.flag(false),
    label: f.optionalText("Menu label", 30),
    order: f.order(),
  });

  const banner = f.media("Banner").extend({
    variants: f
      .object({ long: f.media("Long banner").optional(), square: f.media("Square banner").optional() })
      .optional(),
  });

  const eventBase = f.object({
    type: f.enumOf(EVENT_TYPES, "Type"),
    title: base.title,
    tagline: f.optionalText("Tagline", 200),
    summary: f.optionalText("Summary", 2_000),
    description: f.markdown("Description").optional(),
    highlight: base.highlight,
    techStack: base.techStack,
    tags: z.array(f.requiredText("Tag", 40)).optional(),
    timeZone: base.timeZone,
    startAt: base.startAt,
    endAt: base.endAt,
    online: z.boolean().optional(),
    registration: base.registration,
    calls: base.calls,
    venue: f.venue().optional(),
    banner: banner.optional(),
    thumbnail: f.media("Thumbnail").optional(),
    badges: base.badges,
    perks: base.perks,
    notes: base.notes,
    tracks: base.tracks,
    speakerFrameDefault: base.speakerFrameDefault,
    sections: base.sections,
    recap: base.recap,
    nav: nav.optional(),
    updatedAt: base.updatedAt,
  });

  const event = eventBase.superRefine((value, context) => {
    if (!f.strict) return;
    if (!after(value.endAt, value.startAt)) {
      context.addIssue({ code: "custom", path: ["endAt"], message: "The event must end after it starts" });
    }
    if (after(value.registration.closesAt, value.endAt)) {
      context.addIssue({
        code: "custom",
        path: ["registration", "closesAt"],
        message: "Registration must close before the event ends",
      });
    }
    if (after(value.registration.opensAt, value.registration.closesAt)) {
      context.addIssue({
        code: "custom",
        path: ["registration", "opensAt"],
        message: "Registration must open before it closes",
      });
    }
    for (const key of EVENT_CALL_KEYS) {
      const entry = value.calls[key];
      if (entry?.open && !entry.url) {
        context.addIssue({
          code: "custom",
          path: ["calls", key, "url"],
          message: "Add the form link before opening it",
        });
      }
    }
    uniqueIds(value.tracks, context, ["tracks"]);
  });

  const speaker = edition.speaker.extend({ photo: f.media("Photo", { altRequired: true }).optional() });

  return {
    track: edition.track,
    eventNav: nav,
    eventBase,
    event,
    sessionBase: edition.sessionBase,
    session: edition.session,
    speaker,
    sponsor: edition.sponsor,
    partner: edition.partner,
    faq: edition.faq,
    sessions: edition.sessions,
    speakers: listOf(speaker, mode),
    sponsors: edition.sponsors,
    partners: edition.partners,
    faqs: edition.faqs,
  };
}

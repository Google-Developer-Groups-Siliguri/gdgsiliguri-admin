import type { z } from "zod";

import type { Mode } from "../v2/common";
import { buildCommunity } from "../v2/community";
import { buildShowcase } from "../v2/showcase";

import { buildEvent } from "./event";
import { buildModules } from "./modules";
import { buildSite } from "./site";

export const SCHEMA_VERSION = 3;

export function buildSchemas(mode: Mode) {
  const community = buildCommunity(mode);
  return {
    ...buildSite(mode),
    ...buildEvent(mode),
    teamMember: community.teamMember,
    testimonial: community.testimonial,
    blog: community.blog,
    team: community.team,
    testimonials: community.testimonials,
    ...buildModules(mode),
    ...buildShowcase(mode),
  };
}

export const lenient = buildSchemas("lenient");
export const strict = buildSchemas("strict");

type Strict = typeof strict;

export type SiteConfig = z.output<Strict["siteConfig"]>;
export type SiteApp = z.output<Strict["siteApp"]>;
export type EventDoc = z.output<Strict["event"]>;
export type EventNav = z.output<Strict["eventNav"]>;
export type Track = z.output<Strict["track"]>;
export type Session = z.output<Strict["session"]>;
export type Speaker = z.output<Strict["speaker"]>;
export type Sponsor = z.output<Strict["sponsor"]>;
export type Partner = z.output<Strict["partner"]>;
export type Faq = z.output<Strict["faq"]>;
export type TeamMember = z.output<Strict["teamMember"]>;
export type Testimonial = z.output<Strict["testimonial"]>;
export type Blog = z.output<Strict["blog"]>;
export type ShowcaseItem = z.output<Strict["showcaseItem"]>;
export type ShowcaseSubmission = z.output<Strict["showcaseSubmission"]>;
export type ModuleDoc = z.output<Strict["moduleDoc"]>;
export type CardItem = z.output<Strict["cardItem"]>;
export type GalleryItem = z.output<Strict["galleryItem"]>;
export type LinkItem = z.output<Strict["linkItem"]>;
export type ModuleItem = CardItem | GalleryItem | LinkItem;
export type Media = NonNullable<EventDoc["badges"]>[number];

export type Event = EventDoc & { id: string };

export type EventContent = {
  doc: Event;
  sessions: Session[];
  speakers: Speaker[];
  sponsors: Sponsor[];
  partners: Partner[];
  faqs: Faq[];
};

export * from "../v2/common";
export { ITEM_MODULE_TYPES, isItemModule, SOURCE_KIND, type ItemModuleType } from "../v2/modules";
export {
  EVENT_CALL_KEYS,
  EVENT_COLLECTIONS,
  EVENT_ID_PATTERN,
  EVENT_SECTION_KEYS,
  EVENT_TYPE_LABELS,
  EVENT_TYPES,
  type EventCallKey,
  type EventCollection,
  type EventSectionKey,
  type EventType,
} from "./event";
export { WEB_SLOTS, type WebSlot } from "./modules";
export { SITE_SECTION_KEYS, type SiteSectionKey } from "./site";

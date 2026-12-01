import { z } from "zod";

import { buildCommunity } from "../v2/community";
import { buildShowcase } from "../v2/showcase";

import { buildEvent } from "./event";
import { buildModules } from "./modules";
import { buildSite } from "./site";

const strictSite = buildSite("strict");
const strictEvent = buildEvent("strict");
const strictCommunity = buildCommunity("strict");
const strictModules = buildModules("strict");
const strictShowcase = buildShowcase("strict");

const instant = z.iso.datetime({ offset: true });

const bundleMeta = {
  schemaVersion: z.literal(3),
  generatedAt: instant,
  sourceVersions: z.record(z.string(), z.number().int()),
};

const noUpdatedAt = { updatedAt: true } as const;

export const personRef = z.strictObject({
  id: z.string(),
  name: z.string(),
  headline: z.string().optional(),
  photo: strictEvent.speaker.shape.photo,
});

const anyModuleItem = z.union([
  strictModules.cardItem.omit(noUpdatedAt),
  strictModules.galleryItem.omit(noUpdatedAt),
  strictModules.linkItem.omit(noUpdatedAt),
]);

export const bundleModule = strictModules.moduleDocBase.omit(noUpdatedAt).extend({
  items: z.array(anyModuleItem).optional(),
});

const sponsor = strictEvent.sponsor.omit(noUpdatedAt);
const partner = strictEvent.partner.omit(noUpdatedAt);
const faq = strictEvent.faq.omit(noUpdatedAt);
const showcase = strictShowcase.showcaseItem.omit(noUpdatedAt);

export const bundleEvent = strictEvent.eventBase.omit(noUpdatedAt).extend({ id: z.string() });

export const eventCard = bundleEvent
  .pick({
    id: true,
    type: true,
    title: true,
    tagline: true,
    summary: true,
    highlight: true,
    tags: true,
    timeZone: true,
    startAt: true,
    endAt: true,
    online: true,
    registration: true,
    banner: true,
    thumbnail: true,
  })
  .extend({
    venue: z.strictObject({ name: z.string(), address: z.string().optional() }).optional(),
    speakerCount: z.number().int().min(0),
  });

export const navEntry = z.strictObject({
  eventId: z.string(),
  label: z.string(),
  path: z.string(),
});

export const featuredEvent = z.strictObject({
  event: bundleEvent,
  sponsors: z.array(sponsor),
  partners: z.array(partner),
  faqs: z.array(faq),
});

export const siteBundle = z.strictObject({
  ...bundleMeta,
  site: strictSite.siteConfig.omit(noUpdatedAt),
  nav: z.array(navEntry),
  featured: featuredEvent.nullable(),
  events: z.array(eventCard),
  faqs: z.array(faq),
  testimonials: z.array(strictCommunity.testimonial.omit(noUpdatedAt)),
  team: z.array(strictCommunity.teamMember.omit(noUpdatedAt)),
  blogs: z.array(strictCommunity.blog.omit(noUpdatedAt)),
  showcaseFeatured: z.array(showcase),
  modules: z.array(bundleModule),
});

export const eventsBundle = z.strictObject({
  ...bundleMeta,
  items: z.array(eventCard),
});

export const eventBundle = z.strictObject({
  ...bundleMeta,
  event: bundleEvent,
  sessions: z.array(strictEvent.sessionBase.omit(noUpdatedAt).extend({ speakers: z.array(personRef) })),
  speakers: z.array(strictEvent.speaker.omit(noUpdatedAt).extend({ sessionIds: z.array(z.string()) })),
  sponsors: z.array(sponsor),
  partners: z.array(partner),
  faqs: z.array(faq),
  showcase: z.array(showcase),
  modules: z.array(bundleModule),
});

export type SiteBundle = z.output<typeof siteBundle>;
export type EventsBundle = z.output<typeof eventsBundle>;
export type EventBundle = z.output<typeof eventBundle>;
export type EventCard = z.output<typeof eventCard>;
export type NavEntry = z.output<typeof navEntry>;
export type BundleEvent = z.output<typeof bundleEvent>;
export type BundleModule = z.output<typeof bundleModule>;
export type PersonRef = z.output<typeof personRef>;

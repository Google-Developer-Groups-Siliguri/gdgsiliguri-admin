import { z } from "zod";

import { EVENT_MODES, fields, type Mode } from "../v2/common";
import { buildSite as buildV2Site } from "../v2/site";

import { EVENT_ID_PATTERN } from "./event";

export const SITE_SECTION_KEYS = ["team", "events", "testimonials", "faqs", "blogs", "showcase", "pastEvents"] as const;
export type SiteSectionKey = (typeof SITE_SECTION_KEYS)[number];

export function buildSite(mode: Mode) {
  const f = fields(mode);
  const v2 = buildV2Site(mode);
  const shape = v2.siteConfig.shape;

  const sections = f.object(
    Object.fromEntries(SITE_SECTION_KEYS.map((key) => [key, f.flag(false)])) as {
      [K in SiteSectionKey]: ReturnType<typeof f.flag>;
    },
  );

  const siteConfig = f.object({
    schemaVersion: f.strict ? z.literal(3) : z.number().default(3),
    name: shape.name,
    tagline: shape.tagline,
    description: shape.description,
    email: shape.email,
    joinUrl: shape.joinUrl,
    links: shape.links,
    region: shape.region,
    appLinks: shape.appLinks,
    featuredEventId: f.strict
      ? z.string().regex(EVENT_ID_PATTERN, "Choose an event").optional()
      : z.string().optional(),
    eventMode: f.enumOf(EVENT_MODES, "Event mode"),
    eventModeLeadDays: shape.eventModeLeadDays,
    sections: sections.default(Object.fromEntries(SITE_SECTION_KEYS.map((key) => [key, false])) as never),
    updatedAt: shape.updatedAt,
  });

  return { siteConfig, siteAppBase: v2.siteAppBase, siteApp: v2.siteApp };
}

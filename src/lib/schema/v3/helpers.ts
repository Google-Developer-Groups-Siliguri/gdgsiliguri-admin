import type { EventDoc, SiteConfig } from "./index";

const DAY_MS = 24 * 3600_000;

export function eventYear(event: Pick<EventDoc, "startAt" | "timeZone">): number {
  const year = new Intl.DateTimeFormat("en-US", { timeZone: event.timeZone, year: "numeric" }).format(
    Date.parse(event.startAt),
  );
  return Number(year);
}

export function isEventMode(
  site: Pick<SiteConfig, "eventMode" | "eventModeLeadDays">,
  event: Pick<EventDoc, "startAt" | "endAt"> | null | undefined,
  now = Date.now(),
): boolean {
  if (site.eventMode === "on") return true;
  if (site.eventMode === "off" || !event) return false;
  const start =
    site.eventModeLeadDays === undefined || site.eventModeLeadDays === null
      ? Number.NEGATIVE_INFINITY
      : Date.parse(event.startAt) - site.eventModeLeadDays * DAY_MS;
  return start <= now && now < Date.parse(event.endAt) + DAY_MS;
}

export function navLabel(event: Pick<EventDoc, "title" | "nav">): string {
  return event.nav?.label?.trim() || event.title;
}

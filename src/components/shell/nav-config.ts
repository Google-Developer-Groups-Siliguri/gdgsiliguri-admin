import { EVENT_TYPE_ICONS } from "@/components/events/event-types";
import type { NavGroup, NavItem } from "@/components/m3/navigation";
import { isItemModule } from "@/lib/schema/v3";
import { EVENT_PAGES, eventHref, type EventSummary, type RegistryInput } from "@/lib/sections/registry";

const MAX_SHORTCUTS = 4;
const DAY_MS = 24 * 3600_000;

export function eventFromPath(pathname: string): string | null {
  const match = /^\/events\/([a-z0-9]+(?:-[a-z0-9]+)*)(?:\/|$)/.exec(pathname);
  return match ? match[1] : null;
}

function isUpcoming(event: EventSummary, now: number): boolean {
  const end = Date.parse(event.endAt ?? event.startAt ?? "");
  return !Number.isFinite(end) || end + DAY_MS >= now;
}

export function eventShortcuts(events: EventSummary[], now = Date.now()): EventSummary[] {
  const pinned = events.filter((event) => event.nav?.show);
  const upcoming = events
    .filter((event) => isUpcoming(event, now))
    .sort((a, b) => Date.parse(a.startAt ?? "") - Date.parse(b.startAt ?? ""));
  const seen = new Set<string>();
  return [...pinned, ...upcoming]
    .filter((event) => {
      if (seen.has(event.id)) return false;
      seen.add(event.id);
      return true;
    })
    .slice(0, MAX_SHORTCUTS);
}

function shortcutItem(event: EventSummary): NavItem {
  const label = event.title || event.id;
  return { href: eventHref(event.id), label, shortLabel: label.split(" ")[0], icon: EVENT_TYPE_ICONS[event.type] };
}

function eventGroup(event: EventSummary): NavGroup {
  return {
    label: event.title || event.id,
    icon: EVENT_TYPE_ICONS[event.type],
    items: EVENT_PAGES.map((page) => ({ href: eventHref(event.id, page.route), label: page.label, icon: page.icon })),
  };
}

export function navGroups(registry: RegistryInput, pathname: string, now = Date.now()): NavGroup[] {
  const currentId = eventFromPath(pathname);
  const current = registry.events.find((event) => event.id === currentId);
  const shortcuts = eventShortcuts(registry.events, now).filter((event) => event.id !== current?.id);
  return [
    {
      label: "Overview",
      icon: "dashboard",
      items: [{ href: "/", label: "Dashboard", icon: "dashboard" }],
    },
    {
      label: "Events",
      icon: "event",
      items: [
        { href: "/events", label: "All events", shortLabel: "Events", icon: "calendar_month" },
        ...shortcuts.map(shortcutItem),
      ],
    },
    ...(current ? [eventGroup(current)] : []),
    {
      label: "Community",
      icon: "groups",
      items: [
        { href: "/community/team", label: "Team", icon: "groups" },
        { href: "/community/reviews", label: "Reviews", icon: "reviews" },
        { href: "/community/faq", label: "FAQ", icon: "help" },
        { href: "/community/blogs", label: "Blogs", icon: "article" },
        { href: "/community/showcase", label: "Showcase", icon: "rocket_launch" },
      ],
    },
    {
      label: "Modules",
      icon: "widgets",
      items: [
        ...registry.modules
          .filter((module) => isItemModule(module.type))
          .map((module) => ({
            href: `/modules/${module.id}`,
            label: module.title || module.id,
            icon: module.icon || "widgets",
          })),
        { href: "/modules", label: "Manage modules", shortLabel: "Modules", icon: "tune" },
      ],
    },
    {
      label: "Notifications",
      icon: "campaign",
      items: [{ href: "/notifications", label: "Notifications", shortLabel: "Notify", icon: "campaign" }],
    },
    {
      label: "Settings",
      icon: "settings",
      items: [
        { href: "/settings/site", label: "Site", icon: "tune" },
        { href: "/settings/app", label: "App", icon: "smartphone", ownerOnly: true },
        { href: "/settings/showcase", label: "Showcase form", shortLabel: "Form", icon: "assignment", ownerOnly: true },
        { href: "/settings/admins", label: "Admins", icon: "admin_panel_settings", ownerOnly: true },
        { href: "/settings/activity", label: "Activity log", shortLabel: "Activity", icon: "history" },
      ],
    },
  ];
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { Icon } from "@/components/m3/Icon";
import { cn } from "@/lib/cn";
import type { SectionState } from "@/lib/cms/repository";
import type { EventDoc } from "@/lib/schema/v3";
import { EVENT_PAGES, eventHref } from "@/lib/sections/registry";
import { formatEventMoment } from "@/lib/time";

import { DeleteEventButton } from "./DeleteEventButton";
import { EVENT_TYPE_ICONS, eventTypeLabel } from "./event-types";

type EventHeaderProps = { eventId: string; state: SectionState<EventDoc>; canDelete?: boolean };

function Pill({ icon, children, tone = "neutral" }: { icon: string; children: string; tone?: "neutral" | "primary" }) {
  return (
    <span
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-label-medium",
        tone === "primary"
          ? "bg-primary-container text-on-primary-container"
          : "bg-surface-container-high text-on-surface-variant",
      )}
    >
      <Icon name={icon} size={16} />
      {children}
    </span>
  );
}

export function EventHeader({ eventId, state, canDelete = false }: EventHeaderProps) {
  const pathname = usePathname();
  const published = Boolean(state.publishedAt);
  const event = (published ? state.published : state.draft) as Partial<EventDoc>;
  const type = event.type ?? "other";
  const start = event.startAt ? Date.parse(event.startAt) : NaN;

  return (
    <div className="mb-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Pill icon={EVENT_TYPE_ICONS[type] ?? "event"} tone="primary">
          {eventTypeLabel(type)}
        </Pill>
        {Number.isFinite(start) && <Pill icon="calendar_today">{formatEventMoment(start)}</Pill>}
        <Pill icon={published ? "public" : "edit_note"}>{published ? "On the website" : "Draft only"}</Pill>
        {event.nav?.show && <Pill icon="menu">In the website menu</Pill>}
        {canDelete && (
          <span className="ms-auto">
            <DeleteEventButton eventId={eventId} title={event.title || eventId} />
          </span>
        )}
      </div>
      <nav aria-label="Event parts" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
        {EVENT_PAGES.map((page) => {
          const href = eventHref(eventId, page.route);
          const active = pathname === href;
          return (
            <Link
              key={page.route}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "state-layer focus-ring inline-flex h-10 shrink-0 items-center gap-2 rounded-full px-4 text-label-large transition-colors",
                active
                  ? "bg-secondary-container text-on-secondary-container"
                  : "text-on-surface-variant hover:text-on-surface",
              )}
            >
              <Icon name={page.icon} size={18} filled={active} />
              {page.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

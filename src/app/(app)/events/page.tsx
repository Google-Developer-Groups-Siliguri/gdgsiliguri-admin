import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageTitle } from "@/components/PageTitle";
import { RelativeTime } from "@/components/RelativeTime";
import { EVENT_TYPE_ICONS, eventTypeLabel } from "@/components/events/event-types";
import { NewEventDialog } from "@/components/events/NewEventDialog";
import { Card } from "@/components/m3/Card";
import { Icon } from "@/components/m3/Icon";
import { LinearProgress } from "@/components/m3/Progress";
import { loadRegistry, loadSectionStates } from "@/lib/cms/queries";
import type { SectionState } from "@/lib/cms/repository";
import type { EventDoc } from "@/lib/schema/v3";
import { eventHref, eventSectionId, type EventSummary } from "@/lib/sections/registry";
import { formatEventMoment } from "@/lib/time";

export const metadata: Metadata = { title: "Events" };

const DAY_MS = 24 * 3600_000;

type Row = { summary: EventSummary; state: SectionState | undefined; featured: boolean };

const startOf = (row: Row) => Date.parse(row.summary.startAt ?? "") || 0;
const endOf = (row: Row) => Date.parse(row.summary.endAt ?? row.summary.startAt ?? "") || 0;

function splitByTime(rows: Row[], now = Date.now()) {
  const live = rows.filter((row) => row.summary.published);
  return {
    drafts: rows.filter((row) => !row.summary.published),
    upcoming: live.filter((row) => endOf(row) + DAY_MS >= now).sort((a, b) => startOf(a) - startOf(b)),
    past: live.filter((row) => endOf(row) + DAY_MS < now).sort((a, b) => startOf(b) - startOf(a)),
    newestFirst: [...live].sort((a, b) => startOf(b) - startOf(a)),
  };
}

function Badge({ icon, children }: { icon: string; children: string }) {
  return (
    <span className="inline-flex h-6 items-center gap-1 rounded-full bg-primary px-2.5 text-label-medium text-on-primary">
      <Icon name={icon} size={16} />
      {children}
    </span>
  );
}

function EventCard({ summary, state, featured }: Row) {
  const event = (state?.publishedAt ? state.published : state?.draft) as Partial<EventDoc> | undefined;
  const start = event?.startAt ? Date.parse(event.startAt) : NaN;
  const where = event?.online ? "Online" : event?.venue?.name;
  return (
    <Card variant="tinted" className="lift relative flex flex-col gap-3 rounded-[28px] bg-surface-container p-5">
      <div className="flex items-center gap-2">
        <Icon name={EVENT_TYPE_ICONS[summary.type]} className="text-primary" />
        <span className="text-label-large text-on-surface-variant">{eventTypeLabel(summary.type)}</span>
        <span className="ms-auto flex gap-1">
          {featured && <Badge icon="star">Featured</Badge>}
          {summary.nav?.show && <Badge icon="menu">Menu</Badge>}
        </span>
      </div>
      <Link
        href={eventHref(summary.id)}
        className="focus-ring rounded-xs font-display text-[20px] leading-tight font-bold text-on-surface after:absolute after:inset-0"
      >
        {summary.title || summary.id}
      </Link>
      <span className="text-body-medium text-on-surface-variant">
        {Number.isFinite(start) ? formatEventMoment(start) : "No date yet"}
        {where ? ` · ${where}` : ""}
      </span>
      <span className="text-body-small text-on-surface-variant">
        {state?.publishedAt ? (
          <>
            Published <RelativeTime iso={state.publishedAt} />
            {state.hasDraftChanges ? " · has unpublished changes" : ""}
          </>
        ) : (
          "Draft only, not public yet"
        )}
      </span>
    </Card>
  );
}

function Group({ title, rows, empty }: { title: string; rows: Row[]; empty?: string }) {
  if (!rows.length && !empty) return null;
  return (
    <section className="flex flex-col gap-3" aria-label={title}>
      <h2 className="text-title-medium text-on-surface">
        {title} <span className="text-on-surface-variant">· {rows.length}</span>
      </h2>
      {rows.length ? (
        <div className="grid grid-cols-1 gap-3 compact:grid-cols-2 expanded:grid-cols-3">
          {rows.map((row) => (
            <EventCard key={row.summary.id} {...row} />
          ))}
        </div>
      ) : (
        <p className="text-body-medium text-on-surface-variant">{empty}</p>
      )}
    </section>
  );
}

async function Events() {
  const registry = await loadRegistry();
  const states = await loadSectionStates(registry.events.map((event) => eventSectionId(event.id)));
  const rows: Row[] = registry.events.map((summary) => ({
    summary,
    state: states[eventSectionId(summary.id)],
    featured: summary.id === registry.featuredEventId,
  }));
  const { drafts, upcoming, past, newestFirst } = splitByTime(rows);
  const sources = newestFirst.map((row) => ({ id: row.summary.id, title: row.summary.title || row.summary.id, type: row.summary.type }));

  return (
    <div className="flex flex-col gap-8">
      <div>
        <NewEventDialog sources={sources} />
      </div>
      <Group title="Upcoming" rows={upcoming} empty="Nothing scheduled. Create the next event." />
      <Group title="Drafts" rows={drafts} />
      <Group title="Past" rows={past} />
    </div>
  );
}

export default function Page() {
  return (
    <div className="flex flex-col gap-6 pt-2">
      <PageTitle title="All events" eyebrow="Events" />
      <Suspense fallback={<LinearProgress label="Loading events" />}>
        <Events />
      </Suspense>
    </div>
  );
}

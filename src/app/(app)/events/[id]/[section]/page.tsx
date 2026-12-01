import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { UploadProvider } from "@/components/editor/upload";
import { EventEditor } from "@/components/editors/EventEditor";
import { FaqEditor } from "@/components/editors/FaqEditor";
import { PartnersEditor } from "@/components/editors/PartnersEditor";
import { ScheduleEditor } from "@/components/editors/ScheduleEditor";
import { SpeakersEditor } from "@/components/editors/SpeakersEditor";
import { SponsorsEditor } from "@/components/editors/SponsorsEditor";
import { EventHeader } from "@/components/events/EventHeader";
import { EditorFallback } from "@/components/section/EditorFallback";
import { getCurrentAdmin } from "@/lib/auth/session";
import { mergeItems, orNotFound } from "@/lib/cms/load";
import { loadSection } from "@/lib/cms/queries";
import type { SectionState } from "@/lib/cms/repository";
import { EVENT_ID_PATTERN, type EventDoc, type Faq, type Partner, type Session, type Speaker, type Sponsor } from "@/lib/schema/v3";
import { EVENT_PAGES, eventSectionId } from "@/lib/sections/registry";

type Params = { id: string; section: string };

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { id, section } = await params;
  const page = EVENT_PAGES.find((entry) => entry.route === section);
  return { title: `${id} · ${page?.label ?? "Event"}` };
}

type Items<T> = SectionState<{ items: T[] }>;

function items<T>(state: SectionState): T[] {
  const draft = (state.draft.items ?? []) as T[];
  const published = (state.published.items ?? []) as T[];
  return mergeItems(draft as never[], published as never[]) as T[];
}

function yearOf(doc: EventDoc): number {
  const parsed = Date.parse(doc.startAt);
  return Number.isFinite(parsed) ? new Date(parsed).getUTCFullYear() : new Date().getFullYear();
}

async function Editor({ params }: { params: Promise<Params> }) {
  const { id, section } = await params;
  const page = EVENT_PAGES.find((entry) => entry.route === section);
  if (!EVENT_ID_PATTERN.test(id) || !page) notFound();
  const base = eventSectionId(id);
  const { state, visibility } = await orNotFound(loadSection(eventSectionId(id, page.collection)));
  const details = page.collection ? (await loadSection(base)).state : state;
  const doc = { ...(details.draft as EventDoc), id };
  const year = yearOf(doc);
  const canDelete = (await getCurrentAdmin())?.role === "owner";
  const header = <EventHeader eventId={id} state={details as SectionState<EventDoc>} canDelete={canDelete} />;

  if (!page.collection) {
    const [sessions, speakers] = await Promise.all([
      loadSection(eventSectionId(id, "sessions")),
      loadSection(eventSectionId(id, "speakers")),
    ]);
    const usedTrackIds: Record<string, number> = {};
    for (const item of [...items<Session>(sessions.state), ...items<Speaker>(speakers.state)]) {
      if (item.trackId) usedTrackIds[item.trackId] = (usedTrackIds[item.trackId] ?? 0) + 1;
    }
    return (
      <UploadProvider kind="branding" year={year}>
        {header}
        <EventEditor state={state as SectionState<EventDoc>} usedTrackIds={usedTrackIds} />
      </UploadProvider>
    );
  }

  if (page.collection === "sessions" || page.collection === "speakers") {
    const other = await loadSection(eventSectionId(id, page.collection === "sessions" ? "speakers" : "sessions"));
    return (
      <UploadProvider kind="speaker" year={year}>
        {header}
        {page.collection === "sessions" ? (
          <ScheduleEditor
            state={state as Items<Session>}
            visibility={visibility}
            event={doc}
            speakers={items<Speaker>(other.state)}
          />
        ) : (
          <SpeakersEditor
            state={state as Items<Speaker>}
            visibility={visibility}
            event={doc}
            sessions={(other.state.draft.items ?? []) as Session[]}
          />
        )}
      </UploadProvider>
    );
  }

  if (page.collection === "sponsors") {
    return (
      <UploadProvider kind="sponsor" year={year}>
        {header}
        <SponsorsEditor state={state as Items<Sponsor>} visibility={visibility} />
      </UploadProvider>
    );
  }
  if (page.collection === "partners") {
    return (
      <UploadProvider kind="partner" year={year}>
        {header}
        <PartnersEditor state={state as Items<Partner>} visibility={visibility} />
      </UploadProvider>
    );
  }
  return (
    <>
      {header}
      <FaqEditor state={state as Items<Faq>} visibility={visibility} />
    </>
  );
}

export default function Page({ params }: { params: Promise<Params> }) {
  return (
    <Suspense fallback={<EditorFallback />}>
      <Editor params={params} />
    </Suspense>
  );
}

import type { Metadata } from "next";
import { Suspense } from "react";

import { SiteEditor } from "@/components/editors/SiteEditor";
import { EditorFallback } from "@/components/section/EditorFallback";
import { orNotFound } from "@/lib/cms/load";
import { loadRegistry, loadSection } from "@/lib/cms/queries";
import type { SectionState } from "@/lib/cms/repository";
import type { SiteConfig } from "@/lib/schema/v3";

export const metadata: Metadata = { title: "Site" };

async function Editor() {
  const [{ state }, registry] = await Promise.all([orNotFound(loadSection("site-config")), loadRegistry()]);
  const events = registry.events
    .flatMap((event) =>
      event.published && event.startAt && event.endAt
        ? [{ id: event.id, title: event.title, startAt: event.startAt, endAt: event.endAt }]
        : [],
    )
    .sort((a, b) => Date.parse(b.startAt) - Date.parse(a.startAt));
  return <SiteEditor state={state as SectionState<SiteConfig>} events={events} />;
}

export default function Page() {
  return (
    <Suspense fallback={<EditorFallback />}>
      <Editor />
    </Suspense>
  );
}

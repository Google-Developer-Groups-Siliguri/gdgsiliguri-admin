"use client";

import { useMemo, useState } from "react";
import { Controller, useWatch } from "react-hook-form";

import { LinksInput } from "@/components/editor/content-fields";
import { FormSection } from "@/components/editor/FormSection";
import { SegmentedInput, TextInput, UrlInput } from "@/components/editor/fields";
import { SectionEditorLayout } from "@/components/editor/SectionEditorLayout";
import { useDocForm } from "@/components/editor/useDocForm";
import { useSectionEditor, type SectionEditor } from "@/components/editor/useSectionEditor";
import { ConfirmDialog } from "@/components/m3/Dialog";
import { Select } from "@/components/m3/Select";
import { Switch } from "@/components/m3/Switch";
import { TextField } from "@/components/m3/TextField";
import type { SectionState } from "@/lib/cms/repository";
import { LINK_KEYS, SITE_SECTION_KEYS, type SiteConfig, type SiteSectionKey } from "@/lib/schema/v3";
import { isEventMode } from "@/lib/schema/v3/helpers";
import type { EventSummary } from "@/lib/sections/registry";
import { formatEventMoment } from "@/lib/time";
import { toMillis } from "@/lib/time/tz";

import { docFormSchema } from "./forms";

const SECTION_LABELS: Record<SiteSectionKey, string> = {
  team: "Team",
  events: "Events list",
  testimonials: "Reviews",
  faqs: "Community FAQ",
  blogs: "Blog posts",
  showcase: "Project showcase",
  pastEvents: "Past events",
};

type FeaturableEvent = Required<Pick<EventSummary, "id" | "title" | "startAt" | "endAt">>;

type SiteEditorProps = {
  state: SectionState<SiteConfig>;
  events: FeaturableEvent[];
};

const NO_FEATURE = "__none";

function eventModeSummary(site: SiteConfig, event: FeaturableEvent | undefined): string {
  const on = isEventMode(site, event);
  if (site.eventMode !== "auto") return `Event mode is ${on ? "ON" : "OFF"} because it is set to ${site.eventMode}.`;
  if (!event) return "Event mode is OFF because no event is featured.";
  const end = formatEventMoment(toMillis(event.endAt));
  return on
    ? `Event mode is currently ON because ${event.title} ends on ${end}.`
    : `Event mode is currently OFF. ${event.title} ends on ${end}.`;
}

export function SiteEditor({ state, events }: SiteEditorProps) {
  const editor = useSectionEditor<SiteConfig>(state);
  const { draft, setDraft, def } = editor;
  const schema = useMemo(() => docFormSchema<SiteConfig>(def.schema.strict), [def]);
  const form = useDocForm<SiteConfig>(schema, draft, setDraft);
  const { control } = form;
  const [pending, setPending] = useState<string | null>(null);
  const values = useWatch({ control }) as SiteConfig;
  const featured = events.find((event) => event.id === values.featuredEventId);
  const pendingTitle = events.find((event) => event.id === pending)?.title ?? "no featured event";

  return (
    <SectionEditorLayout editor={editor as unknown as SectionEditor} describePath={(path) => path.join(" · ")}>
      <FormSection title="Community" description="Who GDG Siliguri is and how to reach it.">
        <TextInput control={control} name="name" label="Name" required />
        <TextInput control={control} name="tagline" label="Tagline" />
        <TextInput control={control} name="description" label="Description" required multiline rows={4} showCounter />
        <TextInput control={control} name="email" label="Email" required />
        <UrlInput control={control} name="joinUrl" label="Join link" leadingIcon="group_add" />
        <TextInput control={control} name="region" label="Region" />
      </FormSection>

      <FormSection title="Social links" description="Shown in the footer and the app's About screen.">
        <LinksInput control={control} name="links" keys={[...LINK_KEYS]} optional={false} />
      </FormSection>

      <FormSection title="Get the app" description="Store links for the website's app prompt.">
        <UrlInput control={control} name={"appLinks.android" as never} label="Google Play" leadingIcon="android" />
        <UrlInput control={control} name={"appLinks.ios" as never} label="App Store" leadingIcon="phone_iphone" />
      </FormSection>

      <FormSection
        title="Featured event"
        description="The event the home page leads with: its banner, countdown, sponsors and partners. The current app keeps showing the latest DevFest."
      >
        <Controller
          control={control}
          name="featuredEventId"
          render={({ field }) => (
            <Select
              label="Featured event"
              value={field.value || NO_FEATURE}
              options={[
                { value: NO_FEATURE, label: "No featured event" },
                ...events.map((event) => ({ value: event.id, label: event.title })),
              ]}
              onValueChange={(value) => setPending(value)}
            />
          )}
        />
        <SegmentedInput
          control={control}
          name="eventMode"
          label="Event mode"
          segments={[
            { value: "auto", label: "Auto" },
            { value: "on", label: "On" },
            { value: "off", label: "Off" },
          ]}
        />
        <p className="px-1 text-body-medium text-on-surface" aria-live="polite">
          {eventModeSummary(values, featured)}
        </p>
        {values.eventMode === "auto" && (
          <Controller
            control={control}
            name="eventModeLeadDays"
            render={({ field }) => (
              <TextField
                label="Days before the event"
                type="number"
                value={field.value ?? ""}
                supportingText="Leave empty to stay in event mode the whole time before the event"
                onChange={(event) => field.onChange(event.target.value === "" ? undefined : Number(event.target.value))}
              />
            )}
          />
        )}
      </FormSection>

      <FormSection
        title="Website sections"
        description="What the website and the app show. These change with the next publish."
      >
        {SITE_SECTION_KEYS.map((key) => (
          <label
            key={key}
            className="flex h-14 cursor-pointer items-center justify-between gap-4 rounded-full bg-surface-container-high ps-5 pe-2.5"
          >
            <span className="text-label-large text-on-surface">{SECTION_LABELS[key]}</span>
            <Switch
              checked={Boolean(draft.sections[key])}
              aria-label={`Show ${SECTION_LABELS[key]}`}
              onCheckedChange={(value) =>
                setDraft((current) => ({ ...current, sections: { ...current.sections, [key]: value } }))
              }
            />
          </label>
        ))}
      </FormSection>

      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(open) => !open && setPending(null)}
        icon="swap_horiz"
        title={`Feature ${pendingTitle}?`}
        description="After you publish, the website's home page will lead with this event."
        confirmLabel="Feature"
        onConfirm={() => {
          if (pending !== null) {
            form.setValue("featuredEventId", pending === NO_FEATURE ? undefined : pending, {
              shouldDirty: true,
              shouldValidate: true,
            });
          }
          setPending(null);
        }}
      />
    </SectionEditorLayout>
  );
}

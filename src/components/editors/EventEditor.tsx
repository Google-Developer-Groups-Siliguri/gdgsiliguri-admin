"use client";

import { useMemo, useState, type ReactNode } from "react";
import { useWatch } from "react-hook-form";

import { EVENT_TYPE_OPTIONS } from "@/components/events/event-types";
import {
  EmbedUrlInput,
  InstantInput,
  MarkdownInput,
  MediaSlotInput,
  TagsInput,
} from "@/components/editor/content-fields";
import { FormSection } from "@/components/editor/FormSection";
import {
  SelectInput,
  SwitchInput,
  TextInput,
  UrlInput,
} from "@/components/editor/fields";
import {
  fieldMessages,
  issuesUnder,
  itemIssues,
} from "@/components/editor/issues";
import { SectionEditorLayout } from "@/components/editor/SectionEditorLayout";
import { StringListEditor } from "@/components/editor/StringListEditor";
import { useDocForm } from "@/components/editor/useDocForm";
import {
  useSectionEditor,
  type SectionEditor,
} from "@/components/editor/useSectionEditor";
import { Switch } from "@/components/m3/Switch";
import { Tab, TabList, TabPanel, Tabs } from "@/components/m3/Tabs";
import { TextField } from "@/components/m3/TextField";
import type { SectionState } from "@/lib/cms/repository";
import { sectionWarnings } from "@/lib/cms/warnings";
import {
  EVENT_CALL_KEYS,
  EVENT_SECTION_KEYS,
  type EventCallKey,
  type EventDoc,
  type EventSectionKey,
  type Media,
} from "@/lib/schema/v3";
import { formatEventMoment } from "@/lib/time";
import { toMillis } from "@/lib/time/tz";

import { MapPreview } from "./event/MapPreview";
import { TracksEditor } from "./event/TracksEditor";
import { docFormSchema } from "./forms";

const SECTION_LABELS: Record<EventSectionKey, { label: string; hint: string }> =
  {
    schedule: {
      label: "Agenda",
      hint: "Sessions, breaks and the rest of the day",
    },
    speakers: { label: "Speakers", hint: "Speaker cards" },
    sponsors: { label: "Sponsors", hint: "Sponsor logos by tier" },
    partners: { label: "Community partners", hint: "Partner logos" },
    faqs: { label: "FAQ", hint: "Questions about this event" },
    perks: { label: "Perks", hint: "The perks list" },
    notes: { label: "Points to note", hint: "The points-to-note list" },
    registration: {
      label: "Registration",
      hint: "The ticket button and dates",
    },
  };

const CALL_LABELS: Record<
  EventCallKey,
  { title: string; description: string; icon: string }
> = {
  speakers: {
    title: "Call for speakers",
    description: "The form people use to propose a talk or workshop.",
    icon: "record_voice_over",
  },
  sponsors: {
    title: "Call for sponsors",
    description: "The form companies use to sponsor this event.",
    icon: "handshake",
  },
  partners: {
    title: "Call for community partners",
    description: "The form communities use to partner with this event.",
    icon: "diversity_3",
  },
};

const VISIBILITY_KEYS = EVENT_SECTION_KEYS.filter(
  (key) => key !== "registration",
);

const TAB_FOR_FIELD: Record<string, string> = {
  type: "basics",
  title: "basics",
  tagline: "basics",
  summary: "basics",
  description: "basics",
  tags: "basics",
  highlight: "basics",
  techStack: "basics",
  startAt: "when",
  online: "venue",
  endAt: "when",
  timeZone: "when",
  registration: "when",
  calls: "calls",
  venue: "venue",
  banner: "branding",
  badges: "branding",
  speakerFrameDefault: "branding",
  tracks: "tracks",
  perks: "lists",
  notes: "lists",
  sections: "visibility",
  nav: "visibility",
  recap: "visibility",
};

const PATH_LABELS: Record<string, string> = {
  type: "Type",
  title: "Title",
  tagline: "Tagline",
  summary: "Summary",
  description: "Description",
  nav: "Website menu",
  startAt: "Start",
  endAt: "End",
  registration: "Registration",
  calls: "Calls",
  venue: "Venue",
  banner: "Banner",
  tracks: "Tracks",
  perks: "Perks",
  notes: "Points to note",
  sections: "Sections",
};

function Toggle({
  label,
  hint,
  checked,
  onChange,
  ariaLabel = `Show ${label.toLowerCase()}`,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  ariaLabel?: string;
}) {
  return (
    <label className="flex min-h-14 cursor-pointer items-center justify-between gap-4 rounded-full bg-surface-container-high ps-5 pe-2.5">
      <span className="flex flex-col">
        <span className="text-label-large text-on-surface">{label}</span>
        <span className="text-label-medium text-on-surface-variant">
          {hint}
        </span>
      </span>
      <Switch
        checked={checked}
        onCheckedChange={onChange}
        aria-label={ariaLabel}
      />
    </label>
  );
}

function CallToggle({
  title,
  open,
  onChange,
}: {
  title: string;
  open: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <Toggle
      label={open ? "Open" : "Closed"}
      hint={open ? "Visitors can open the form" : "The card shows as closed"}
      checked={open}
      onChange={onChange}
      ariaLabel={`${title} open`}
    />
  );
}

function SummaryChip({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex h-7 items-center rounded-full bg-primary-container px-3 text-label-medium font-bold text-on-primary-container animate-pop-in">
      {children}
    </span>
  );
}

function BadgesEditor({
  badges,
  onChange,
}: {
  badges: Media[];
  onChange: (badges: Media[] | undefined) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      {badges.map((badge, index) => (
        <div key={index} className="flex items-center gap-2">
          <TextField
            label={`Badge ${index + 1} URL`}
            value={badge.url}
            onChange={(event) =>
              onChange(
                badges.map((entry, position) =>
                  position === index
                    ? { ...entry, url: event.target.value }
                    : entry,
                ),
              )
            }
          />
          <TextField
            label="Description"
            value={badge.alt}
            onChange={(event) =>
              onChange(
                badges.map((entry, position) =>
                  position === index
                    ? { ...entry, alt: event.target.value }
                    : entry,
                ),
              )
            }
          />
        </div>
      ))}
    </div>
  );
}

type EventEditorProps = {
  state: SectionState<EventDoc>;
  usedTrackIds: Record<string, number>;
};

export function EventEditor({ state, usedTrackIds }: EventEditorProps) {
  const editor = useSectionEditor<EventDoc>(state, {
    warnings: (draft) => sectionWarnings(state.id, draft),
  });
  const { draft, setDraft, def } = editor;
  const schema = useMemo(
    () => docFormSchema<EventDoc>(def.schema.strict),
    [def],
  );
  const form = useDocForm<EventDoc>(schema, draft, setDraft);
  const { control } = form;
  const [tab, setTab] = useState("basics");
  const zone = useWatch({ control, name: "timeZone" }) || "Asia/Kolkata";
  const [startAt, embedUrl, online] = useWatch({
    control,
    name: ["startAt", "venue.embedUrl", "online"],
  }) as [string, string | undefined, boolean | undefined];
  const warnings = fieldMessages(editor.warnings);
  const publishedTracks = useMemo(
    () =>
      new Set(
        ((state.published.tracks as EventDoc["tracks"] | undefined) ?? []).map(
          (track) => track.id,
        ),
      ),
    [state.published.tracks],
  );

  function setCallOpen(key: EventCallKey, open: boolean) {
    setDraft((current) => ({
      ...current,
      calls: { ...current.calls, [key]: { ...current.calls?.[key], open } },
    }));
  }

  function setList<K extends "perks" | "notes" | "techStack">(
    key: K,
    values: string[],
  ) {
    setDraft((current) => ({
      ...current,
      [key]: values.length ? values : undefined,
    }));
  }

  function describePath(path: (string | number)[]) {
    const [first, second] = path;
    const base = PATH_LABELS[String(first)] ?? String(first);
    if (first === "calls" && typeof second === "string")
      return CALL_LABELS[second as EventCallKey]?.title ?? base;
    if (first === "tracks" && typeof second === "number")
      return `${base} · ${draft.tracks[second]?.label || `Track ${second + 1}`}`;
    return [
      base,
      typeof second === "string"
        ? second
        : typeof second === "number"
          ? `item ${second + 1}`
          : "",
    ]
      .filter(Boolean)
      .join(" · ");
  }

  const listErrors = (key: string) =>
    Object.fromEntries(
      issuesUnder(editor.errors, [key]).map((issue) => [
        issue.path[0],
        issue.message,
      ]),
    );

  return (
    <SectionEditorLayout
      editor={editor as unknown as SectionEditor}
      describePath={describePath}
      onSelectIssue={(path) =>
        setTab(
          path[0] === "registration" && path[1] === "url"
            ? "calls"
            : (TAB_FOR_FIELD[String(path[0])] ?? "basics"),
        )
      }
    >
      <Tabs value={tab} onValueChange={setTab}>
        <TabList aria-label="Event">
          <Tab value="basics" icon="tune">
            Basics
          </Tab>
          <Tab value="when" icon="event">
            When
          </Tab>
          <Tab value="calls" icon="campaign">
            Calls
          </Tab>
          <Tab value="venue" icon="location_on">
            Venue
          </Tab>
          <Tab value="branding" icon="panorama">
            Branding
          </Tab>
          <Tab value="tracks" icon="category">
            Tracks
          </Tab>
          <Tab value="lists" icon="checklist">
            Perks and notes
          </Tab>
          <Tab value="visibility" icon="visibility">
            Sections
          </Tab>
        </TabList>

        <div className="mt-5">
          <TabPanel
            value="basics"
            forceMount
            hidden={tab !== "basics"}
            className="flex flex-col gap-4"
          >
            <FormSection
              title="Basics"
              description="How this event is named and described."
            >
              <SelectInput
                control={control}
                name="type"
                label="Type"
                required
                options={EVENT_TYPE_OPTIONS}
              />
              <TextInput
                control={control}
                name="title"
                label="Title"
                required
              />
              <TextInput
                control={control}
                name="tagline"
                label="Tagline or theme"
                supportingText="One line under the title. Leave empty until it is decided."
              />
              <TextInput
                control={control}
                name="summary"
                label="Summary"
                multiline
                rows={3}
                showCounter
                supportingText="A few sentences for the event card and the top of its page"
              />
              <MarkdownInput
                control={control}
                name="description"
                label="Description"
                rows={6}
              />
              <TextInput
                control={control}
                name="highlight"
                label="Archive highlight"
                supportingText="One line for the past events list"
              />
              <TagsInput control={control} name="tags" label="Tags" />
              <TagsInput
                control={control}
                name="techStack"
                label="Tech stack"
              />
            </FormSection>
          </TabPanel>

          <TabPanel
            value="when"
            forceMount
            hidden={tab !== "when"}
            className="flex flex-col gap-4"
          >
            <FormSection title="When" description={`All times are in ${zone}.`}>
              <InstantInput
                control={control}
                name="startAt"
                label="Starts"
                required
                timeZone={zone}
                defaultTime="08:00 AM"
                summary={
                  startAt && (
                    <SummaryChip>
                      {formatEventMoment(toMillis(startAt))}
                    </SummaryChip>
                  )
                }
              />
              <InstantInput
                control={control}
                name="endAt"
                label="Ends"
                required
                timeZone={zone}
                defaultTime="05:30 PM"
              />
              <TextInput
                control={control}
                name="timeZone"
                label="Time zone"
                required
                supportingText="An IANA zone, for example Asia/Kolkata"
              />
            </FormSection>
            <FormSection
              title="Registration"
              description="Optional window for the ticket button. The link and the switch are under Calls."
            >
              <InstantInput
                control={control}
                name={"registration.opensAt" as never}
                label="Opens"
                timeZone={zone}
                optional
              />
              <InstantInput
                control={control}
                name={"registration.closesAt" as never}
                label="Closes"
                timeZone={zone}
                defaultTime="11:59 PM"
                optional
              />
            </FormSection>
          </TabPanel>

          <TabPanel
            value="calls"
            forceMount
            hidden={tab !== "calls"}
            className="flex flex-col gap-4"
          >
            <FormSection
              title="Register for tickets"
              description="The ticket form. It also needs the registration window under When to be open, if one is set."
            >
              <CallToggle
                title="Tickets"
                open={Boolean(draft.sections.registration)}
                onChange={(value) =>
                  setDraft((current) => ({
                    ...current,
                    sections: { ...current.sections, registration: value },
                  }))
                }
              />
              <UrlInput
                control={control}
                name={"registration.url" as never}
                label="Registration link"
                leadingIcon="confirmation_number"
                warning={warnings["registration.url"]}
              />
            </FormSection>
            {EVENT_CALL_KEYS.map((key) => (
              <FormSection
                key={key}
                title={CALL_LABELS[key].title}
                description={CALL_LABELS[key].description}
              >
                <CallToggle
                  title={CALL_LABELS[key].title}
                  open={Boolean(draft.calls?.[key]?.open)}
                  onChange={(value) => setCallOpen(key, value)}
                />
                <UrlInput
                  control={control}
                  name={`calls.${key}.url` as never}
                  label="Form link"
                  leadingIcon={CALL_LABELS[key].icon}
                  supportingText="A Google Form or any https:// link"
                />
              </FormSection>
            ))}
          </TabPanel>

          <TabPanel
            value="venue"
            forceMount
            hidden={tab !== "venue"}
            className="flex flex-col gap-4 expanded:flex-row"
          >
            <FormSection
              title="Venue"
              description="Where the event happens."
              className="flex-1"
              stacked
            >
              <SwitchInput
                control={control}
                name="online"
                label="Online event"
                supportingText="Online events don't need a venue"
              />
              <TextInput
                control={control}
                name={"venue.name" as never}
                label="Venue name"
                required={!online}
              />
              <TextInput
                control={control}
                name={"venue.address" as never}
                label="Address"
              />
              <UrlInput
                control={control}
                name={"venue.mapsUrl" as never}
                label="Google Maps link"
                leadingIcon="pin_drop"
                supportingText="Used by the Directions button"
              />
              <EmbedUrlInput
                control={control}
                name={"venue.embedUrl" as never}
                label="Map embed"
                supportingText="In Google Maps: Share → Embed a map. Pasting the whole iframe works too."
              />
            </FormSection>
            <div className="flex flex-col gap-3 expanded:w-100 expanded:shrink-0">
              <MediaSlotInput
                control={control}
                name={"venue.image" as never}
                label="Venue photo"
                aspect="4 / 3"
                fit="cover"
                optional
              />
              <MapPreview url={embedUrl ?? ""} />
            </div>
          </TabPanel>

          <TabPanel
            value="branding"
            forceMount
            hidden={tab !== "branding"}
            className="flex flex-col gap-4"
          >
            <div className="grid grid-cols-1 gap-4 medium:grid-cols-2">
              <MediaSlotInput
                control={control}
                name="banner"
                label="Banner"
                size="2400 × 920"
                aspect="2.6"
                fit="cover"
                hint="Hero on the event page, and on the home page when featured"
                className="medium:col-span-2"
                optional
              />
              <MediaSlotInput
                control={control}
                name="thumbnail"
                label="Thumbnail"
                size="800 × 800"
                aspect="1"
                hint="Event cards and lists. The banner is used when empty."
                optional
              />
              {draft.banner?.url && (
                <>
                  <MediaSlotInput
                    control={control}
                    name={"banner.variants.long" as never}
                    label="Long banner"
                    size="3200 × 600"
                    aspect="5.3"
                    fit="cover"
                    hint="Header strip"
                    className="medium:col-span-2"
                    optional
                  />
                  <MediaSlotInput
                    control={control}
                    name={"banner.variants.square" as never}
                    label="Square banner"
                    size="1080 × 1080"
                    aspect="1"
                    optional
                  />
                </>
              )}
              <MediaSlotInput
                control={control}
                name="speakerFrameDefault"
                label="Default speaker frame"
                aspect="1"
                optional
              />
            </div>
            <FormSection
              title="Badges"
              description="Small logos shown with the banner, such as a partner summit."
            >
              <BadgesEditor
                badges={draft.badges ?? []}
                onChange={(badges) =>
                  setDraft((current) => ({ ...current, badges }))
                }
              />
            </FormSection>
          </TabPanel>

          <TabPanel value="tracks" forceMount hidden={tab !== "tracks"}>
            <FormSection
              title="Tracks"
              description="Each session and speaker can belong to a track. Tracks used by sessions or speakers can't be deleted."
            >
              <TracksEditor
                tracks={draft.tracks}
                onChange={(tracks) =>
                  setDraft((current) => ({ ...current, tracks }))
                }
                lockedIds={publishedTracks}
                usage={usedTrackIds}
                issuesFor={(index) =>
                  itemIssues(editor.errors, editor.warnings, ["tracks", index])
                }
              />
            </FormSection>
          </TabPanel>

          <TabPanel
            value="lists"
            forceMount
            hidden={tab !== "lists"}
            className="flex flex-col gap-4"
          >
            <FormSection
              title="Perks"
              description="Shown when Perks is switched on."
            >
              <StringListEditor
                label="Perks"
                noun="Perk"
                values={draft.perks ?? []}
                errors={listErrors("perks")}
                onChange={(values) => setList("perks", values)}
              />
            </FormSection>
            <FormSection
              title="Points to note"
              description="Shown when Points to note is switched on."
            >
              <StringListEditor
                label="Points to note"
                noun="Point"
                values={draft.notes ?? []}
                errors={listErrors("notes")}
                onChange={(values) => setList("notes", values)}
              />
            </FormSection>
          </TabPanel>

          <TabPanel
            value="visibility"
            forceMount
            hidden={tab !== "visibility"}
            className="flex flex-col gap-4"
          >
            <FormSection
              title="Sections"
              description="Turn on only the parts this event has. A meetup can keep everything off and still gets a page."
            >
              {VISIBILITY_KEYS.map((key) => (
                <Toggle
                  key={key}
                  label={SECTION_LABELS[key].label}
                  hint={SECTION_LABELS[key].hint}
                  checked={Boolean(draft.sections[key])}
                  onChange={(value) =>
                    setDraft((current) => ({
                      ...current,
                      sections: { ...current.sections, [key]: value },
                    }))
                  }
                />
              ))}
            </FormSection>
            <FormSection
              title="Website menu"
              description="Put this event in the website's top menu, for example DevFest or I/O Extended."
            >
              <SwitchInput
                control={control}
                name={"nav.show" as never}
                label="Show in the menu"
              />
              <TextInput
                control={control}
                name={"nav.label" as never}
                label="Menu label"
                supportingText="Short, like “DevFest 2026”. The title is used when empty."
              />
              <TextField
                label="Menu order"
                type="number"
                value={draft.nav?.order ?? 0}
                supportingText="Lower numbers come first"
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    nav: {
                      show: Boolean(current.nav?.show),
                      ...current.nav,
                      order: Number(event.target.value) || 0,
                    },
                  }))
                }
              />
            </FormSection>
            <FormSection
              title="Recap"
              description="For past events: shown on the event page."
            >
              <TextField
                label="Attendees"
                type="number"
                value={draft.recap?.attendees ?? ""}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    recap: {
                      ...current.recap,
                      attendees: event.target.value
                        ? Number(event.target.value)
                        : undefined,
                    },
                  }))
                }
              />
              <UrlInput
                control={control}
                name={"recap.photosUrl" as never}
                label="Photos link"
                leadingIcon="photo_library"
              />
              <UrlInput
                control={control}
                name={"recap.videoUrl" as never}
                label="Video link"
                leadingIcon="smart_display"
              />
            </FormSection>
          </TabPanel>
        </div>
      </Tabs>
    </SectionEditorLayout>
  );
}

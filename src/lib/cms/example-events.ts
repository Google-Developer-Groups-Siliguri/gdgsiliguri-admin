import "server-only";

import { eventSectionId } from "@/lib/sections/registry";

import { createEvent, type NewEvent } from "./events";
import { publish, toggleSection } from "./publish";
import { getSection, saveDraft, type Actor } from "./repository";

type Doc = Record<string, unknown>;

type ExampleEvent = {
  input: NewEvent;
  details: Doc;
  speakers?: Doc[];
  sessions?: (speakerIds: string[]) => Doc[];
  nav?: Doc;
};

const PHOTO = "https://ik.imagekit.io/gdgsiliguri1/teams/Debajit%20Mallick.webp";

const EXAMPLES: ExampleEvent[] = [
  {
    input: {
      type: "io-extended",
      title: "Google I/O Extended Siliguri 2026",
      id: "io-extended-2026",
      date: "2026-07-12",
      startTime: "10:00",
      endTime: "17:00",
    },
    details: {
      tagline: "Everything new from Google I/O, live in Siliguri",
      summary: "A day of talks on what Google announced at I/O: Gemini, Android, Flutter, Firebase and the web.",
      venue: { name: "Siliguri Institute of Technology", address: "Sukna, Siliguri" },
      registration: { url: "https://gdg.community.dev/gdg-siliguri/" },
    },
    speakers: [
      { name: "Debajit Mallick", headline: "Organizer, GDG Siliguri", photo: { url: PHOTO, alt: "Debajit Mallick" }, order: 10 },
      { name: "Riya Sen", headline: "Android Engineer", order: 20 },
    ],
    sessions: ([debajit, riya]) => [
      {
        title: "What's new in Gemini",
        type: "keynote",
        startAt: "2026-07-12T04:30:00.000Z",
        endAt: "2026-07-12T05:15:00.000Z",
        speakerIds: [debajit],
        order: 10,
      },
      {
        title: "Lunch",
        type: "break",
        startAt: "2026-07-12T07:00:00.000Z",
        endAt: "2026-07-12T08:00:00.000Z",
        speakerIds: [],
        order: 20,
      },
      {
        title: "Android XR for app developers",
        type: "talk",
        startAt: "2026-07-12T08:00:00.000Z",
        endAt: "2026-07-12T08:45:00.000Z",
        speakerIds: [riya],
        order: 30,
      },
    ],
    nav: { show: true, label: "I/O Extended", order: 20 },
  },
  {
    input: {
      type: "meetup",
      title: "Flutter Meetup",
      id: "flutter-meetup-2026-12",
      date: "2026-12-13",
      startTime: "17:00",
      endTime: "19:30",
    },
    details: {
      tagline: "Dart, widgets and pizza",
      online: true,
      registration: { url: "https://gdg.community.dev/gdg-siliguri/" },
    },
  },
];

async function publishDraft(id: string, change: (draft: Doc) => Doc, actor: Actor) {
  const state = await getSection(id);
  const saved = await saveDraft(id, change(state.draft), state.draftVersion, actor);
  return publish(id, saved.version, actor);
}

export async function createExampleEvents(actor: Actor): Promise<string[]> {
  const created: string[] = [];
  for (const example of EXAMPLES) {
    const { id } = await createEvent(example.input, actor);
    await publishDraft(
      eventSectionId(id),
      (draft) => ({
        ...draft,
        ...example.details,
        nav: example.nav,
        sections: { ...(draft.sections as Doc), registration: Boolean(example.details.registration) },
      }),
      actor,
    );
    if (example.speakers) {
      await publishDraft(eventSectionId(id, "speakers"), () => ({ items: example.speakers }), actor);
      await toggleSection(eventSectionId(id, "speakers"), true, actor);
    }
    if (example.sessions) {
      const speakers = ((await getSection(eventSectionId(id, "speakers"))).published.items ?? []) as { id: string }[];
      await publishDraft(
        eventSectionId(id, "sessions"),
        () => ({ items: example.sessions!(speakers.map((speaker) => speaker.id)) }),
        actor,
      );
      await toggleSection(eventSectionId(id, "sessions"), true, actor);
    }
    created.push(id);
  }
  return created;
}

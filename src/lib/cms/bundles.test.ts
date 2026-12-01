import { describe, expect, it } from "vitest";

import type { ModuleDoc, ShowcaseItem } from "@/lib/schema/v3";

import { buildEventBundle, buildEventsBundle, buildSiteBundle, navEntries } from "./bundles";
import { backfillV3, memoryReader } from "./test-data";

const meta = { generatedAt: "2026-10-26T04:30:00.000Z" };

function withMeetup() {
  const data = backfillV3();
  data.events.push({
    doc: {
      id: "io-extended-2026",
      type: "io-extended",
      title: "Google I/O Extended Siliguri 2026",
      timeZone: "Asia/Kolkata",
      startAt: "2026-07-12T04:30:00.000Z",
      endAt: "2026-07-12T11:30:00.000Z",
      online: false,
      registration: {},
      calls: {},
      tracks: [],
      sections: {
        schedule: false,
        speakers: true,
        sponsors: false,
        partners: false,
        faqs: false,
        perks: false,
        notes: false,
        registration: false,
      },
      nav: { show: true, label: "I/O Extended", order: 20 },
    },
    sessions: [],
    speakers: [{ id: "riya-sen", name: "Riya Sen", order: 10 }],
    sponsors: [],
    partners: [],
    faqs: [],
  });
  data.site.sections = { ...data.site.sections, events: true };
  return data;
}

const eventModule: ModuleDoc = {
  id: "study-jams",
  type: "cards",
  title: "Study Jams",
  source: { kind: "items" },
  placement: { app: { slot: "eventSection", order: 10 }, web: { slot: "eventSection", order: 10 } },
  eventId: "io-extended-2026",
  enabled: true,
};

describe("site bundle", () => {
  it("features the DevFest the migration marked and builds the menu", async () => {
    const bundle = await buildSiteBundle(memoryReader(withMeetup()), meta);
    expect(bundle.schemaVersion).toBe(3);
    expect(bundle.site.featuredEventId).toBe("devfest-2026");
    expect(bundle.featured?.event).toMatchObject({ id: "devfest-2026", type: "devfest" });
    expect(bundle.featured?.partners.length).toBeGreaterThan(0);
    expect(bundle.nav).toEqual([
      { eventId: "devfest-2026", label: "DevFest 2026", path: "/events/devfest-2026" },
      { eventId: "io-extended-2026", label: "I/O Extended", path: "/events/io-extended-2026" },
    ]);
  });

  it("lists events newest first as cards", async () => {
    const bundle = await buildSiteBundle(memoryReader(withMeetup()), meta);
    expect(bundle.events.map((event) => event.id)).toEqual(["devfest-2026", "io-extended-2026", "devfest-2025"]);
    expect(bundle.events[1]).toMatchObject({ type: "io-extended", speakerCount: 1 });
    expect(bundle.events[1]).not.toHaveProperty("venue");
  });

  it("has no featured event when none is set", async () => {
    const data = withMeetup();
    data.site = { ...data.site, featuredEventId: undefined };
    const bundle = await buildSiteBundle(memoryReader(data), meta);
    expect(bundle.featured).toBeNull();
  });

  it("leaves out modules that belong to an event that is not featured", async () => {
    const bundle = await buildSiteBundle(memoryReader(withMeetup(), { modules: [eventModule] }), meta);
    expect(bundle.modules).toEqual([]);
  });

  it("only takes section versions that feed it", async () => {
    const versions = { team: 2, "event-devfest-2026--partners": 3, "event-devfest-2026--sessions": 4 };
    const bundle = await buildSiteBundle(memoryReader(withMeetup(), { versions }), meta);
    expect(bundle.sourceVersions).toEqual({ team: 2, "event-devfest-2026--partners": 3 });
  });
});

describe("events bundle", () => {
  it("lists every published event", async () => {
    const bundle = await buildEventsBundle(memoryReader(withMeetup()), meta);
    expect(bundle.items.map((event) => [event.id, event.venue?.name])).toEqual([
      ["devfest-2026", "ITC Fortune Select Siliguri"],
      ["io-extended-2026", undefined],
      ["devfest-2025", "Royal Sarovar Portico"],
    ]);
  });
});

describe("event bundle", () => {
  it("resolves speakers on sessions and session ids on speakers", async () => {
    const data = withMeetup();
    const devfest = data.events.find((content) => content.doc.id === "devfest-2025")!;
    devfest.doc.sections.schedule = true;
    const bundle = await buildEventBundle(memoryReader(data), "devfest-2025", meta);
    const satish = bundle.sessions.find((session) => session.id === "supercharge-app-dev-with-gen-ai-utilery-1000");
    expect(satish?.speakers).toEqual([
      { id: "satish-vj", name: "Satish VJ", headline: "Tech Architect, Investor", photo: expect.any(Object) },
    ]);
    expect(bundle.speakers.find((speaker) => speaker.id === "satish-vj")?.sessionIds).toEqual([
      "supercharge-app-dev-with-gen-ai-utilery-1000",
    ]);
  });

  it("is a plain page for an event with only speakers", async () => {
    const showcase: ShowcaseItem[] = [
      { id: "a", title: "A", summary: "s", team: [{ name: "x" }], eventId: "io-extended-2026", featured: false, order: 10 },
      { id: "b", title: "B", summary: "s", team: [{ name: "y" }], eventId: "devfest-2025", featured: false, order: 20 },
    ];
    const bundle = await buildEventBundle(
      memoryReader(withMeetup(), { modules: [eventModule], showcase }),
      "io-extended-2026",
      meta,
    );
    expect([bundle.sessions, bundle.sponsors, bundle.partners, bundle.faqs]).toEqual([[], [], [], []]);
    expect(bundle.speakers.map((speaker) => speaker.name)).toEqual(["Riya Sen"]);
    expect(bundle.showcase.map((item) => item.id)).toEqual(["a"]);
    expect(bundle.modules.map((module) => module.id)).toEqual(["study-jams"]);
  });
});

describe("menu", () => {
  it("orders shown events and falls back to the title", () => {
    const event = (id: string, order: number, label?: string) =>
      ({ id, title: `Title ${id}`, startAt: "2026-01-01T00:00:00.000Z", nav: { show: true, order, label } }) as never;
    expect(navEntries([event("b", 20), event("a", 10, "A")]).map((entry) => entry.label)).toEqual(["A", "Title b"]);
  });
});

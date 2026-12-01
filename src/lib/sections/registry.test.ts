import { describe, expect, it } from "vitest";

import { legacyImpact, type LegacyContext } from "@/lib/legacy/impact";

import {
  buildRegistry,
  isSectionId,
  parseSectionId,
  sectionDefFor,
  UnknownSectionError,
  visibilitySectionId,
  type RegistryInput,
} from "./registry";

const input: RegistryInput = {
  featuredEventId: "devfest-2026",
  events: [
    { id: "devfest-2026", title: "DevFest Siliguri 2026", type: "devfest", published: true },
    { id: "io-extended-2026", title: "I/O Extended 2026", type: "io-extended", published: true },
  ],
  modules: [
    { id: "study-jams", title: "Study Jams", type: "cards" },
    { id: "project-showcase", title: "Community Projects", type: "showcase", eventId: "devfest-2026" },
  ],
};

const registry = buildRegistry(input);
const byId = (id: string) => sectionDefFor(id, input);

describe("section ids", () => {
  it.each([
    "site-config",
    "site-app",
    "event-devfest-2026",
    "event-devfest-2025--sessions",
    "event-io-extended-2026--faqs",
    "event-meetup",
    "team",
    "testimonials",
    "faqs",
    "modules",
    "module-study-jams",
  ])("accepts %s", (id) => {
    expect(isSectionId(id)).toBe(true);
  });

  it.each([
    "eventDetails",
    "edition-2026",
    "events",
    "event-",
    "event-Bad",
    "event-devfest-2026--tracks",
    "event-devfest--2026",
    "module-",
    "team/x",
    "",
  ])("rejects %s", (id) => {
    expect(isSectionId(id)).toBe(false);
    expect(() => parseSectionId(id)).toThrow(UnknownSectionError);
  });

  it("parses scope from the id", () => {
    expect(parseSectionId("event-devfest-2025--speakers")).toEqual({
      type: "event",
      eventId: "devfest-2025",
      collection: "speakers",
    });
    expect(parseSectionId("event-io-extended-2026")).toEqual({ type: "event", eventId: "io-extended-2026" });
    expect(parseSectionId("module-study-jams")).toEqual({ type: "module", moduleId: "study-jams" });
    expect(parseSectionId("faqs")).toEqual({ type: "community", collection: "faqs" });
  });
});

describe("registry", () => {
  it("lists site, every event, community and modules", () => {
    expect(registry.map((def) => def.id)).toEqual([
      "site-config",
      "site-app",
      "event-devfest-2026",
      "event-devfest-2026--sessions",
      "event-devfest-2026--speakers",
      "event-devfest-2026--sponsors",
      "event-devfest-2026--partners",
      "event-devfest-2026--faqs",
      "event-io-extended-2026",
      "event-io-extended-2026--sessions",
      "event-io-extended-2026--speakers",
      "event-io-extended-2026--sponsors",
      "event-io-extended-2026--partners",
      "event-io-extended-2026--faqs",
      "team",
      "testimonials",
      "faqs",
      "modules",
      "module-study-jams",
    ]);
  });

  it("targets the right Firestore paths and admin pages", () => {
    expect(byId("site-config").target).toEqual({ type: "doc", path: "site/config" });
    expect(byId("event-devfest-2026").target).toEqual({ type: "doc", path: "events/devfest-2026" });
    expect(byId("event-io-extended-2026--sessions").target).toEqual({
      type: "collection",
      path: "events/io-extended-2026/sessions",
    });
    expect(byId("event-io-extended-2026--sessions").href).toBe("/events/io-extended-2026/schedule");
    expect(byId("event-devfest-2026--faqs").label).toBe("DevFest Siliguri 2026 · FAQ");
    expect(byId("testimonials").target).toEqual({ type: "collection", path: "testimonials" });
    expect(byId("module-study-jams").target).toEqual({ type: "collection", path: "moduleItems/study-jams/items" });
  });

  it("rebuilds the bundles that read each section", () => {
    const bundles = Object.fromEntries(registry.map((def) => [def.id, def.bundles]));
    expect(bundles).toMatchObject({
      "site-config": ["site"],
      "site-app": [],
      "event-devfest-2026": ["site", "events", "event-devfest-2026"],
      "event-devfest-2026--sessions": ["event-devfest-2026"],
      "event-devfest-2026--speakers": ["event-devfest-2026", "events", "site"],
      "event-devfest-2026--sponsors": ["event-devfest-2026", "site"],
      "event-io-extended-2026--sponsors": ["event-io-extended-2026"],
      team: ["site"],
      modules: ["site", "event-devfest-2026"],
      "module-study-jams": ["site"],
    });
  });

  it("knows which singleton owns each on/off switch", () => {
    expect(visibilitySectionId(byId("event-io-extended-2026--speakers"))).toBe("event-io-extended-2026");
    expect(byId("event-io-extended-2026--speakers").visibilityKey).toEqual({ doc: "event", key: "speakers" });
    expect(visibilitySectionId(byId("testimonials"))).toBe("site-config");
    expect(visibilitySectionId(byId("event-devfest-2026"))).toBeNull();
  });

  it("finds sections of an event the registry has not listed yet", () => {
    expect(byId("event-new-meetup--speakers").target.path).toBe("events/new-meetup/speakers");
  });

  it("only gives item-based modules an items section", () => {
    expect(() => byId("module-project-showcase")).toThrow(UnknownSectionError);
  });

  it("marks App settings as owner-only", () => {
    expect(byId("site-app").ownerOnly).toBe(true);
    expect(byId("site-config").ownerOnly).toBeUndefined();
  });
});

describe("legacy impact", () => {
  const context: LegacyContext = {
    active: 2026,
    years: new Map([
      ["devfest-2026", 2026],
      ["devfest-2025", 2025],
    ]),
  };
  const impact = (id: string, previous = {}, next = {}) => legacyImpact(byId(id), context, previous, next);

  it("regenerates the active DevFest's nodes and bundles", () => {
    expect(impact("event-devfest-2026--speakers")).toEqual({
      bundles: ["edition-2026"],
      nodes: ["speakers", "schedule"],
    });
    expect(impact("event-devfest-2026--partners")).toEqual({
      bundles: ["edition-2026", "home"],
      nodes: ["communityPartners"],
    });
  });

  it("only rebuilds the edition bundle of an older DevFest", () => {
    const old = { ...input, events: [...input.events, { id: "devfest-2025", title: "DevFest 2025", type: "devfest" as const, published: true }] };
    expect(legacyImpact(sectionDefFor("event-devfest-2025--faqs", old), context, {}, {})).toEqual({
      bundles: ["edition-2025"],
      nodes: [],
    });
  });

  it("refreshes the community events node for other events' speakers", () => {
    expect(impact("event-io-extended-2026--speakers")).toEqual({ bundles: ["home"], nodes: ["events"] });
    expect(impact("event-io-extended-2026--sponsors")).toEqual({ bundles: [], nodes: [] });
  });

  it("refreshes everything event-related when event details change", () => {
    const result = impact("event-io-extended-2026", {}, { type: "devfest", startAt: "2027-11-20T04:00:00.000Z", timeZone: "Asia/Kolkata" });
    expect(result.bundles).toEqual(["home", "editions", "edition-2026", "edition-2025", "edition-2027"]);
    expect(result.nodes).toEqual(expect.arrayContaining(["eventDetails", "events", "home/pastDevfests"]));
  });

  it("maps community lists to their nodes and leaves app settings alone", () => {
    expect(impact("team")).toEqual({ bundles: ["home"], nodes: ["teams"] });
    expect(impact("faqs")).toEqual({ bundles: ["home"], nodes: ["home/gdgFAQs"] });
    expect(impact("site-app")).toEqual({ bundles: [], nodes: [] });
  });

  it("rebuilds the edition bundle of a module's DevFest", () => {
    expect(impact("modules", { items: [] }, { items: [{ eventId: "devfest-2025" }] })).toEqual({
      bundles: ["home", "edition-2025"],
      nodes: [],
    });
  });
});

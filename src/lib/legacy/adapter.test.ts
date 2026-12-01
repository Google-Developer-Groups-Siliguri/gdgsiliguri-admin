import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { backfill, memoryReader as v3Reader } from "@/lib/cms/test-data";
import type * as V2 from "@/lib/schema/v2";

import { legacyActiveYear, legacyReader, LegacyIncompleteError, toLegacyModule } from "./adapter";
import { buildLegacyBundle, type LegacyBundleId } from "./bundles";
import type { V2Data } from "./from-rtdb";
import { LEGACY_NODES } from "./nodes";
import { memoryReader as v2Reader } from "./test-data";
import { buildLegacyNode } from "./to-rtdb";
import { upgradeData, upgradeModule, upgradeShowcase } from "./upgrade";

const meta = { generatedAt: "2026-10-26T04:30:00.000Z" };
const uncleaned = JSON.parse(
  readFileSync(new URL("../../../seed/rtdb-export.uncleaned.json", import.meta.url), "utf8"),
);

const meetup: V2.CommunityEvent = {
  id: "flutter-forward-meetup",
  title: "Flutter Forward Meetup",
  tagline: "An evening of Flutter",
  description: "Talks and **pizza**.",
  startAt: "2026-03-14T12:30:00.000Z",
  endAt: "2026-03-14T15:30:00.000Z",
  timeZone: "Asia/Kolkata",
  venue: { name: "Siliguri Institute of Technology" },
  registration: { url: "https://gdg.community.dev/events/flutter-forward", closesAt: "2026-03-13T18:30:00.000Z" },
  cover: { url: "https://ik.imagekit.io/gdgsiliguri1/events/2026/flutter.webp", alt: "Flutter Forward" },
  speakers: [
    {
      name: "Debajit Mallick",
      headline: "Organizer",
      photo: { url: "https://ik.imagekit.io/gdgsiliguri1/teams/debajit.webp", alt: "Debajit Mallick" },
    },
  ],
  tags: ["flutter"],
};

const cardsModule: V2.ModuleDoc = {
  id: "study-jams",
  type: "cards",
  title: "Study Jams",
  source: { kind: "items" },
  placement: { app: { slot: "eventSection", order: 10 }, web: { slot: "devfestSection", order: 10 } },
  edition: 2025,
  enabled: true,
};

const showcase: V2.ShowcaseItem = {
  id: "Pq8sT2vW6yZ0aB4cD7eF",
  title: "Rain Alert",
  summary: "Alerts for Siliguri rain",
  team: [{ name: "Riya" }],
  edition: 2025,
  featured: true,
  order: 10,
};

function withExtras(data: V2Data): V2Data {
  return {
    ...data,
    events: [meetup],
    site: { ...data.site, sections: { ...data.site.sections, events: true, pastEditions: true } },
  };
}

function withEnds(data: V2Data): V2Data {
  return {
    ...data,
    events: data.events.map((event) =>
      event.endAt ? event : { ...event, endAt: new Date(Date.parse(event.startAt) + 2 * 3600_000).toISOString() },
    ),
  };
}

async function compare(source: V2Data, modules: V2.ModuleDoc[] = [], items: V2.ShowcaseItem[] = []) {
  const data = withEnds(source);
  const versions = { "edition-2026-partners": 3, "edition-2025": 2, team: 4 };
  const expected = v2Reader(data, { modules, showcase: items, versions });
  const upgraded = upgradeData({ ...data, modules });
  const actual = legacyReader(
    v3Reader(upgraded, {
      modules: modules.map(upgradeModule),
      showcase: items.map(upgradeShowcase),
      versions: { "event-devfest-2026--partners": 3, "event-devfest-2025": 2, team: 4 },
    }),
  );
  const years = Object.keys(data.editions).map(Number);
  const ids: LegacyBundleId[] = ["home", "editions", ...years.map((year) => `edition-${year}` as const)];
  for (const id of ids) {
    const before = await buildLegacyBundle(id, expected, meta);
    const after = await buildLegacyBundle(id, actual, meta);
    expect({ id, bundle: after }).toEqual({ id, bundle: before });
  }
  const sources = await actual.legacySources();
  const original = {
    site: await expected.site(),
    active: await expected.editionContent(data.site.activeEdition),
    editions: await expected.editions(),
    team: data.team,
    testimonials: data.testimonials,
    faqs: data.faqs,
    events: data.events,
  };
  for (const path of LEGACY_NODES) {
    expect({ path, node: buildLegacyNode(path, sources) }).toEqual({ path, node: buildLegacyNode(path, original) });
  }
}

describe("legacy output generated from v3 events", () => {
  it("matches the v2 bundles and RTDB nodes for the production snapshot", async () => {
    await compare(backfill());
  });

  it("matches for the uncleaned snapshot", async () => {
    await compare(backfill(uncleaned));
  });

  it("matches with a community event, an event module and showcase entries", async () => {
    await compare(withExtras(backfill()), [cardsModule], [showcase]);
  });

  it("keeps the active edition when the featured event is not a DevFest", async () => {
    const upgraded = upgradeData(withExtras(backfill()));
    const events = upgraded.events.map((content) => content.doc);
    expect(legacyActiveYear({ featuredEventId: "flutter-forward-meetup" }, events)).toBe(2026);
    expect(legacyActiveYear({ featuredEventId: "devfest-2025" }, events)).toBe(2025);
    expect(legacyActiveYear({}, events.filter((event) => event.type !== "devfest"))).toBeNull();
  });

  it("refuses to build a DevFest the current app could not show", async () => {
    const upgraded = upgradeData(backfill());
    const devfest = upgraded.events.find((content) => content.doc.id === "devfest-2026")!;
    devfest.doc = { ...devfest.doc, banner: undefined };
    const reader = legacyReader(v3Reader(upgraded));
    await expect(buildLegacyBundle("home", reader, meta)).rejects.toBeInstanceOf(LegacyIncompleteError);
  });

  it("leaves modules of non-DevFest events out of the legacy bundles", () => {
    const meetupModule = { ...upgradeModule(cardsModule), eventId: "flutter-forward-meetup" };
    expect(toLegacyModule(meetupModule, new Map([["devfest-2025", 2025]]))).toBeNull();
    expect(toLegacyModule(upgradeModule(cardsModule), new Map([["devfest-2025", 2025]]))).toEqual(cardsModule);
  });
});

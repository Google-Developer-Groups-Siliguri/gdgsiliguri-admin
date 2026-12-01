import { describe, expect, it } from "vitest";

import type { V2Data } from "@/lib/legacy/from-rtdb";
import { toFirestore } from "@/lib/schema/v2/convert";

import { validateMigration } from "./migrate";
import type { CmsSectionDoc } from "./paths";
import { backfill } from "./test-data";
import { isV2Cms, planUpgrade } from "./upgrade-v3";

type Doc = Record<string, unknown>;

function section(published: Doc, draft: Doc = published, version = 3): CmsSectionDoc {
  return {
    kind: "items" in published ? "list" : "singleton",
    scope: {},
    published: toFirestore(published),
    draft: toFirestore(draft),
    version,
    draftVersion: 1,
    ...(Object.keys(published).length ? { publishedAt: { seconds: 1 } } : {}),
  } as unknown as CmsSectionDoc;
}

function v2Sections(data: V2Data): Map<string, CmsSectionDoc> {
  const sections = new Map<string, CmsSectionDoc>([
    ["site-config", section(data.site)],
    ["site-app", section(data.siteApp)],
    ["team", section({ items: data.team })],
    ["events", section({ items: data.events })],
    ["testimonials", section({ items: data.testimonials })],
    ["faqs", section({ items: data.faqs })],
    ["modules", section({ items: data.modules })],
  ]);
  for (const [year, content] of Object.entries(data.editions)) {
    sections.set(`edition-${year}`, section(content.doc));
    for (const key of ["sessions", "speakers", "sponsors", "partners", "faqs"] as const) {
      sections.set(`edition-${year}-${key}`, section({ items: content[key] }));
    }
  }
  return sections;
}

describe("upgrading a v2 CMS to events", () => {
  it("recognises a v2 CMS and refuses one that is already on events", () => {
    expect(isV2Cms(["site-config", "edition-2026", "edition-2026-faqs"])).toBe(true);
    expect(isV2Cms(["site-config", "event-devfest-2026"])).toBe(false);
  });

  it("turns each published edition into a DevFest event that passes the strict schemas", () => {
    const plan = planUpgrade(v2Sections(backfill()));
    expect(plan.data.events.map((content) => content.doc.id).sort()).toEqual(["devfest-2025", "devfest-2026"]);
    expect(plan.data.site.featuredEventId).toBe("devfest-2026");
    expect(validateMigration(plan.migration)).toEqual([]);
    expect(plan.migration.legacyBundles).toEqual(["home", "editions", "edition-2025", "edition-2026"]);
    expect(plan.removed).toContain("edition-2026-partners");
    expect(plan.removed).toContain("events");
    expect(plan.removed).not.toContain("site-config");
  });

  it("continues each section's version so its history stays in order", () => {
    const plan = planUpgrade(v2Sections(backfill()));
    expect(plan.versions).toMatchObject({
      "event-devfest-2026": 4,
      "event-devfest-2026--partners": 4,
      "site-config": 4,
      team: 4,
    });
    expect(plan.revisions.find((copy) => copy.from === "edition-2025-faqs")?.to).toBe("event-devfest-2025--faqs");
  });

  it("carries pending drafts over and keeps an unpublished DevFest as a draft", () => {
    const data = backfill();
    const sections = v2Sections(data);
    const edition = data.editions[2026].doc;
    sections.set("edition-2026", section(edition, { ...edition, theme: "Draft theme" }));
    sections.set("edition-2027", section({}, { ...edition, year: 2027, title: "DevFest Siliguri 2027" }, 1));
    const plan = planUpgrade(sections);
    expect(plan.drafts).toEqual([
      { sectionId: "event-devfest-2026", draft: expect.objectContaining({ tagline: "Draft theme", type: "devfest" }) },
    ]);
    expect(plan.draftOnly.map((event) => [event.id, event.title])).toEqual([["devfest-2027", "DevFest Siliguri 2027"]]);
    expect(plan.data.events.map((content) => content.doc.id)).not.toContain("devfest-2027");
  });

  it("converts site settings revisions to the v3 shape", () => {
    const plan = planUpgrade(v2Sections(backfill()));
    const convert = plan.revisions.find((copy) => copy.from === "site-config")!.convert;
    const converted = convert(backfill().site as unknown as Doc);
    expect(converted).toMatchObject({ schemaVersion: 3, featuredEventId: "devfest-2026" });
    expect(converted).not.toHaveProperty("activeEdition");
  });
});

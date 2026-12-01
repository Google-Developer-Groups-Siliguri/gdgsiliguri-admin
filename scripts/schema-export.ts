import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

import { z } from "zod";

import { editionBundle, editionsBundle, homeBundle } from "../src/lib/schema/v2/bundles";
import { SCHEMA_VERSION as V2_VERSION, strict as v2 } from "../src/lib/schema/v2";
import { eventBundle, eventsBundle, siteBundle } from "../src/lib/schema/v3/bundles";
import { SCHEMA_VERSION as V3_VERSION, strict as v3 } from "../src/lib/schema/v3";

const withoutId = <T extends z.ZodObject>(schema: T) => schema.omit({ id: true } as never);

type SchemaSet = { dir: string; version: number; docs: Record<string, z.ZodType> };

const SETS: SchemaSet[] = [
  {
    dir: "v2",
    version: V2_VERSION,
    docs: {
      "site-config": v2.siteConfig,
      "site-app": v2.siteAppBase,
      edition: v2.editionBase,
      session: withoutId(v2.sessionBase),
      speaker: withoutId(v2.speaker),
      sponsor: withoutId(v2.sponsor),
      partner: withoutId(v2.partner),
      faq: withoutId(v2.faq),
      "team-member": withoutId(v2.teamMember),
      "community-event": withoutId(v2.communityEventBase),
      testimonial: withoutId(v2.testimonial),
      blog: withoutId(v2.blog),
      showcase: withoutId(v2.showcaseItem),
      module: withoutId(v2.moduleDocBase),
      "module-item-cards": withoutId(v2.cardItem),
      "module-item-gallery": withoutId(v2.galleryItem),
      "module-item-links": withoutId(v2.linkItem),
      "bundle-home": homeBundle,
      "bundle-edition": editionBundle,
      "bundle-editions": editionsBundle,
    },
  },
  {
    dir: "v3",
    version: V3_VERSION,
    docs: {
      "site-config": v3.siteConfig,
      "site-app": v3.siteAppBase,
      event: v3.eventBase,
      session: withoutId(v3.sessionBase),
      speaker: withoutId(v3.speaker),
      sponsor: withoutId(v3.sponsor),
      partner: withoutId(v3.partner),
      faq: withoutId(v3.faq),
      "team-member": withoutId(v3.teamMember),
      testimonial: withoutId(v3.testimonial),
      blog: withoutId(v3.blog),
      showcase: withoutId(v3.showcaseItem),
      module: withoutId(v3.moduleDocBase),
      "module-item-cards": withoutId(v3.cardItem),
      "module-item-gallery": withoutId(v3.galleryItem),
      "module-item-links": withoutId(v3.linkItem),
      "bundle-site": siteBundle,
      "bundle-events": eventsBundle,
      "bundle-event": eventBundle,
    },
  },
];

function title(name: string): string {
  return name.replace(/(^|-)(\w)/g, (_, __, letter: string) => letter.toUpperCase());
}

export function renderSchemas({ dir, version, docs }: SchemaSet): Record<string, string> {
  return Object.fromEntries(
    Object.entries(docs).map(([name, schema]) => {
      const json = {
        $id: `https://gdgsiliguri.com/schema/${dir}/${name}.schema.json`,
        title: title(name),
        "x-schema-version": version,
        ...z.toJSONSchema(schema, { io: "output", unrepresentable: "any" }),
      };
      return [`${name}.schema.json`, `${JSON.stringify(json, null, 2)}\n`];
    }),
  );
}

function outDir(dir: string): URL {
  return new URL(`../schema/${dir}/`, import.meta.url);
}

function committed(dir: string): Record<string, string> {
  try {
    return Object.fromEntries(
      readdirSync(outDir(dir))
        .filter((file) => file.endsWith(".schema.json"))
        .map((file) => [file, readFileSync(new URL(file, outDir(dir)), "utf8")]),
    );
  } catch {
    return {};
  }
}

function main() {
  const check = process.argv.includes("--check");
  let stale = false;
  for (const set of SETS) {
    const next = renderSchemas(set);
    const current = committed(set.dir);
    const changed = Object.keys({ ...next, ...current }).filter((file) => next[file] !== current[file]);
    if (check) {
      if (changed.length) {
        stale = true;
        console.error(`schema/${set.dir} is out of date: ${changed.join(", ")}`);
      } else {
        console.log(`schema/${set.dir} is up to date.`);
      }
      continue;
    }
    rmSync(outDir(set.dir), { recursive: true, force: true });
    mkdirSync(outDir(set.dir), { recursive: true });
    for (const [file, content] of Object.entries(next)) writeFileSync(new URL(file, outDir(set.dir)), content);
    console.log(`Wrote ${Object.keys(next).length} schemas to schema/${set.dir} (${changed.length} changed).`);
  }
  if (stale) {
    console.error("Run npm run schema:export and commit the result. schema/v2 is the current app's contract: keep it unchanged.");
    process.exit(1);
  }
}

main();

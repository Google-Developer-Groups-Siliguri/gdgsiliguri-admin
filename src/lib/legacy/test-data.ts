import type { Blog, ModuleDoc, ModuleItem, ShowcaseItem } from "@/lib/schema/v2";

import type { LegacyBundleReader } from "./bundles";
import type { V2Data } from "./from-rtdb";

export type Extras = {
  blogs?: Blog[];
  showcase?: ShowcaseItem[];
  modules?: ModuleDoc[];
  moduleItems?: Record<string, ModuleItem[]>;
  versions?: Record<string, number>;
};

export function memoryReader(data: V2Data, extras: Extras = {}): LegacyBundleReader {
  return {
    site: async () => data.site,
    editions: async () => Object.values(data.editions).map((content) => content.doc),
    editionContent: async (year) => {
      const content = data.editions[year];
      if (!content) throw new Error(`No edition ${year}`);
      return content;
    },
    team: async () => data.team,
    events: async () => data.events,
    testimonials: async () => data.testimonials,
    faqs: async () => data.faqs,
    blogs: async () => extras.blogs ?? [],
    showcase: async () => extras.showcase ?? [],
    modules: async () => extras.modules ?? [],
    moduleItems: async (id) => extras.moduleItems?.[id] ?? [],
    sourceVersions: async () => extras.versions ?? {},
  };
}

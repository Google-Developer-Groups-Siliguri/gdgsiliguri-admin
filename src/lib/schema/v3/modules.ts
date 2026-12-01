import { z } from "zod";

import { APP_SLOTS, fields, listOf, MODULE_TYPES, type Mode, type ModuleType } from "../v2/common";
import { buildModules as buildV2Modules, SOURCE_KIND, type ItemModuleType } from "../v2/modules";

export const WEB_SLOTS = ["page", "homeSection", "eventSection", "none"] as const;
export type WebSlot = (typeof WEB_SLOTS)[number];

const WEB_PATH = /^\/[a-z0-9]+(?:[-/][a-z0-9]+)*$/;

export function buildModules(mode: Mode) {
  const f = fields(mode);
  const v2 = buildV2Modules(mode);
  const shape = v2.moduleDocBase.shape;

  const placement = f.object({
    app: f.required(f.object({ slot: f.enumOf(APP_SLOTS, "App slot"), order: f.order() })),
    web: f.required(
      f.object({
        slot: f.enumOf(WEB_SLOTS, "Website slot"),
        order: f.order(),
        path: f.strict ? z.string().regex(WEB_PATH, "Use a path like /showcase").optional() : z.string().optional(),
      }),
    ),
  });

  const moduleDocBase = f.object({
    id: shape.id,
    type: f.enumOf(MODULE_TYPES, "Type"),
    title: shape.title,
    subtitle: shape.subtitle,
    icon: shape.icon,
    eventId: z.string().optional(),
    source: shape.source,
    placement: f.required(placement),
    minAppBuild: shape.minAppBuild,
    enabled: shape.enabled,
    updatedAt: shape.updatedAt,
  });

  const moduleDoc = moduleDocBase.superRefine((value, context) => {
    if (!f.strict) return;
    if (SOURCE_KIND[value.type as ModuleType] !== value.source.kind) {
      context.addIssue({
        code: "custom",
        path: ["source", "kind"],
        message: `A ${value.type} module needs a "${SOURCE_KIND[value.type as ModuleType]}" source`,
      });
    }
    if (value.placement.web.slot === "page" && !value.placement.web.path) {
      context.addIssue({ code: "custom", path: ["placement", "web", "path"], message: "A page module needs a path" });
    }
  });

  const modules = listOf(moduleDoc, mode).superRefine((value, context) => {
    if (mode !== "strict") return;
    const paths = new Map<string, number>();
    value.items.forEach((module, index) => {
      const path = module.placement.web.slot === "page" ? module.placement.web.path : undefined;
      if (!path) return;
      const first = paths.get(path);
      if (first !== undefined) {
        context.addIssue({
          code: "custom",
          path: ["items", index, "placement", "web", "path"],
          message: `The path ${path} is already used by module ${first + 1}`,
        });
      } else {
        paths.set(path, index);
      }
    });
  });

  return {
    moduleDocBase,
    moduleDoc,
    modules,
    cardItem: v2.cardItem,
    galleryItem: v2.galleryItem,
    linkItem: v2.linkItem,
    itemSchemas: v2.itemSchemas,
    moduleItems: (type: ItemModuleType) => v2.moduleItems(type),
  };
}

import type { DocumentReference, Firestore, Query, Transaction } from "firebase-admin/firestore";

import { legacyReader, type LegacyReader } from "@/lib/legacy/adapter";
import type {
  Blog,
  Event,
  EventContent,
  EventDoc,
  Faq,
  ModuleDoc,
  ModuleItem,
  Partner,
  Session,
  ShowcaseItem,
  SiteConfig,
  Speaker,
  Sponsor,
  TeamMember,
  Testimonial,
} from "@/lib/schema/v3";
import { lenient, strict } from "@/lib/schema/v3";
import { fromFirestore } from "@/lib/schema/v2/convert";

import type { BundleReader } from "./bundles";
import { ContentError } from "./errors";
import { sectionsRef } from "./paths";

type Doc = Record<string, unknown>;

type Parser = { parse(value: unknown): unknown; safeParse(value: unknown): { success: boolean } };
type SchemaKey = { [K in keyof typeof lenient]: (typeof lenient)[K] extends Parser ? K : never }[keyof typeof lenient];

const EVENT_DOC = /^events\/([^/]+)$/;

const DOC_SCHEMAS: [RegExp, SchemaKey][] = [
  [/^site\/config$/, "siteConfig"],
  [/^site\/app$/, "siteApp"],
  [EVENT_DOC, "event"],
  [/^events\/[^/]+\/sessions$/, "session"],
  [/^events\/[^/]+\/speakers$/, "speaker"],
  [/^events\/[^/]+\/sponsors$/, "sponsor"],
  [/^events\/[^/]+\/partners$/, "partner"],
  [/^events\/[^/]+\/faqs$/, "faq"],
  [/^team$/, "teamMember"],
  [/^testimonials$/, "testimonial"],
  [/^faqs$/, "faq"],
  [/^blogs$/, "blog"],
  [/^showcase$/, "showcaseItem"],
  [/^modules$/, "moduleDoc"],
];

const schemaKeyFor = (path: string) => DOC_SCHEMAS.find(([pattern]) => pattern.test(path))?.[1];

function parsePublic(path: string, value: Doc): Doc {
  const key = schemaKeyFor(path);
  return key ? (lenient[key].parse(value) as Doc) : value;
}

// The events collection also holds documents that old app builds still read, such as
// events/devfest_2025. Publishing and the migrations only write documents that pass the strict
// schema, so anything else is not CMS content.
function isCurrentDoc(path: string, value: Doc): boolean {
  const key = schemaKeyFor(path);
  if (!key || strict[key].safeParse(value).success) return true;
  console.warn(`Skipping ${path}: not a v3 document`);
  return false;
}

export type Overrides = Map<string, Doc | Doc[]>;

export type FirestoreReader = BundleReader & {
  doc(path: string): Promise<Doc | null>;
  collection(path: string): Promise<(Doc & { id: string })[]>;
  legacy(): LegacyReader;
};

type ReaderOptions = { tx?: Transaction; overrides?: Overrides; versions?: Record<string, number> };

export function createReader(db: Firestore, { tx, overrides = new Map(), versions = {} }: ReaderOptions = {}) {
  const cache = new Map<string, Promise<unknown>>();
  const memo = <T>(key: string, load: () => Promise<T>): Promise<T> => {
    if (!cache.has(key)) cache.set(key, load());
    return cache.get(key) as Promise<T>;
  };
  const getDoc = (ref: DocumentReference) => (tx ? tx.get(ref) : ref.get());
  const getQuery = (query: Query) => (tx ? tx.get(query) : query.get());

  const doc = (path: string) =>
    memo(`doc:${path}`, async () => {
      if (overrides.has(path)) return overrides.get(path) as Doc;
      const snapshot = await getDoc(db.doc(path));
      if (!snapshot.exists) return null;
      const value = fromFirestore<Doc>(snapshot.data());
      return isCurrentDoc(path, value) ? parsePublic(path, value) : null;
    });

  const collection = (path: string) =>
    memo(`collection:${path}`, async () => {
      if (overrides.has(path)) return overrides.get(path) as (Doc & { id: string })[];
      const snapshot = await getQuery(db.collection(path));
      return snapshot.docs
        .map((entry) => ({ ...fromFirestore<Doc>(entry.data()), id: entry.id }))
        .filter((value) => isCurrentDoc(path, value))
        .map((value) => parsePublic(path, value) as Doc & { id: string });
    });

  const required = async <T>(path: string, message: string) => {
    const value = await doc(path);
    if (!value) throw new ContentError(message, "not_imported");
    return value as T;
  };

  const site = () => required<SiteConfig>("site/config", "Publish the site settings first.");

  const eventIds = () =>
    memo("eventIds", async () => {
      const ids = new Set((await getQuery(db.collection("events").select())).docs.map((entry) => entry.id));
      for (const path of overrides.keys()) {
        const match = EVENT_DOC.exec(path);
        if (match) ids.add(match[1]);
      }
      return [...ids];
    });

  const events = () =>
    memo("events", async () => {
      const ids = await eventIds();
      const docs = await Promise.all(ids.map(async (id) => [id, await doc(`events/${id}`)] as const));
      return docs.flatMap(([id, value]) => (value ? [{ ...(value as EventDoc), id } as Event] : []));
    });

  const eventContent = (id: string) =>
    memo(`event:${id}`, async (): Promise<EventContent> => {
      const base = `events/${id}`;
      const [event, sessions, speakers, sponsors, partners, faqs] = await Promise.all([
        required<EventDoc>(base, `Publish the details of ${id} first.`),
        collection(`${base}/sessions`),
        collection(`${base}/speakers`),
        collection(`${base}/sponsors`),
        collection(`${base}/partners`),
        collection(`${base}/faqs`),
      ]);
      return {
        doc: { ...event, id },
        sessions: sessions as Session[],
        speakers: speakers as Speaker[],
        sponsors: sponsors as Sponsor[],
        partners: partners as Partner[],
        faqs: faqs as Faq[],
      };
    });

  const sourceVersions = () =>
    memo("versions", async () => {
      const snapshot = await getQuery(sectionsRef(db));
      return { ...Object.fromEntries(snapshot.docs.map((entry) => [entry.id, entry.data().version])), ...versions };
    });

  let legacy: LegacyReader | undefined;

  const reader: FirestoreReader = {
    doc,
    collection,
    site,
    events,
    eventContent,
    team: () => collection("team") as Promise<TeamMember[]>,
    testimonials: () => collection("testimonials") as Promise<Testimonial[]>,
    faqs: () => collection("faqs") as Promise<Faq[]>,
    blogs: () => collection("blogs") as Promise<Blog[]>,
    showcase: () => collection("showcase") as Promise<ShowcaseItem[]>,
    modules: () => collection("modules") as Promise<ModuleDoc[]>,
    moduleItems: (moduleId) => collection(`moduleItems/${moduleId}/items`) as Promise<ModuleItem[]>,
    sourceVersions,
    legacy() {
      legacy ??= legacyReader(reader);
      return legacy;
    },
  };
  return reader;
}

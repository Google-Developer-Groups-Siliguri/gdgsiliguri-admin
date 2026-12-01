export const LEGACY_NODES = [
  "eventDetails",
  "schedule",
  "speakers",
  "sponsors",
  "communityPartners",
  "FAQs",
  "home/gdgFAQs",
  "home/pastDevfests",
  "teams",
  "feedbacks",
  "events",
] as const;
export type LegacyNode = (typeof LEGACY_NODES)[number];

export const ALL_LEGACY_EDITION_NODES: LegacyNode[] = [
  "eventDetails",
  "schedule",
  "speakers",
  "sponsors",
  "communityPartners",
  "FAQs",
];

import { EVENT_TYPE_LABELS, EVENT_TYPES, type EventType } from "@/lib/schema/v3";

export const EVENT_TYPE_ICONS: Record<EventType, string> = {
  devfest: "festival",
  "io-extended": "co_present",
  "build-with-ai": "smart_toy",
  cloud: "cloud",
  meetup: "groups",
  workshop: "handyman",
  "study-jam": "school",
  other: "event",
};

export const EVENT_TYPE_OPTIONS = EVENT_TYPES.map((type) => ({ value: type, label: EVENT_TYPE_LABELS[type] }));

export function eventTypeLabel(type: EventType): string {
  return EVENT_TYPE_LABELS[type] ?? "Event";
}

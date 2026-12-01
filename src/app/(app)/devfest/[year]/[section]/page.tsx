import { redirect } from "next/navigation";

import { devfestId } from "@/lib/legacy/upgrade";
import { EVENT_PAGES, eventHref } from "@/lib/sections/registry";

export default async function Page({ params }: { params: Promise<{ year: string; section: string }> }) {
  const { year, section } = await params;
  if (!/^\d{4}$/.test(year)) redirect("/events");
  const route = EVENT_PAGES.some((page) => page.route === section) ? section : "details";
  redirect(eventHref(devfestId(Number(year)), route));
}

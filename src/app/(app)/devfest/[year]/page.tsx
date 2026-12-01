import { redirect } from "next/navigation";

import { devfestId } from "@/lib/legacy/upgrade";
import { eventHref } from "@/lib/sections/registry";

export default async function Page({ params }: { params: Promise<{ year: string }> }) {
  const { year } = await params;
  redirect(/^\d{4}$/.test(year) ? eventHref(devfestId(Number(year))) : "/events");
}

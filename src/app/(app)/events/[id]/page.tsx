import { redirect } from "next/navigation";

import { eventHref } from "@/lib/sections/registry";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(eventHref(id));
}

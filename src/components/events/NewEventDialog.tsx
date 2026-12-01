"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button } from "@/components/m3/Button";
import { DatePicker } from "@/components/m3/DatePicker";
import { Dialog } from "@/components/m3/Dialog";
import { Select } from "@/components/m3/Select";
import { useSnackbar } from "@/components/m3/Snackbar";
import { Switch } from "@/components/m3/Switch";
import { TextField } from "@/components/m3/TextField";
import { TimePicker } from "@/components/m3/TimePicker";
import { createEventAction } from "@/lib/cms/actions";
import { EVENT_TYPE_LABELS, type EventType } from "@/lib/schema/v3";
import { eventHref } from "@/lib/sections/registry";
import { slugify } from "@/lib/slug";
import { time12To24 } from "@/lib/time/tz";

import { EVENT_TYPE_OPTIONS } from "./event-types";

export type CopySource = { id: string; title: string; type: EventType };

type NewEventDialogProps = { sources: CopySource[] };

const NO_COPY = "__none";
const TIME_12 = /^(0?[1-9]|1[0-2]):[0-5]\d (AM|PM)$/;

function suggestedId(title: string, date: string): string {
  const year = date.slice(0, 4);
  const base = slugify(title);
  return !year || base.includes(year) ? base : slugify(`${title} ${year}`);
}

export function NewEventDialog({ sources }: NewEventDialogProps) {
  const router = useRouter();
  const showSnackbar = useSnackbar();
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<EventType>("meetup");
  const [title, setTitle] = useState("");
  const [id, setId] = useState("");
  const [date, setDate] = useState("");
  const [startTime, setStartTime] = useState("10:00 AM");
  const [endTime, setEndTime] = useState("01:00 PM");
  const [from, setFrom] = useState(NO_COPY);
  const [copyPartners, setCopyPartners] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const linkName = id || suggestedId(title, date);
  const valid = title.trim() !== "" && /^\d{4}-\d{2}-\d{2}$/.test(date) && TIME_12.test(startTime) && TIME_12.test(endTime);
  const sameType = sources.filter((source) => source.type === type);
  const copyOptions = [...sameType, ...sources.filter((source) => source.type !== type)];

  function chooseType(value: string) {
    const next = value as EventType;
    setType(next);
    if (next === "devfest") {
      setStartTime("09:00 AM");
      setEndTime("05:30 PM");
      const latest = sources.find((source) => source.type === "devfest");
      if (latest) setFrom(latest.id);
    }
  }

  function create() {
    setError(null);
    startTransition(async () => {
      const result = await createEventAction({
        type,
        title,
        id: linkName,
        date,
        startTime: time12To24(startTime),
        endTime: time12To24(endTime),
        from: from === NO_COPY ? undefined : from,
        copyPartners: from !== NO_COPY && copyPartners,
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setOpen(false);
      showSnackbar({ message: `${title} was created as a draft. Nothing is public until you publish it.` });
      router.push(eventHref(result.data.id));
    });
  }

  return (
    <>
      <Button icon="add" size="large" onClick={() => setOpen(true)}>
        New event…
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="New event"
        description="It starts as a draft with every part switched off. Turn on what this event has: agenda, speakers, sponsors, partners or FAQ."
        confirmLabel={pending ? "Creating…" : "Create"}
        confirmDisabled={!valid || pending}
        onConfirm={create}
      >
        <div className="flex flex-col gap-4">
          <Select label="Type" value={type} options={EVENT_TYPE_OPTIONS} onValueChange={chooseType} />
          <TextField
            label="Title"
            value={title}
            supportingText={type === "devfest" ? "For example DevFest Siliguri 2027" : `For example ${EVENT_TYPE_LABELS[type]} Siliguri`}
            onChange={(event) => setTitle(event.target.value)}
          />
          <DatePicker label="Date" value={date} onChange={setDate} />
          <div className="grid grid-cols-1 gap-4 compact:grid-cols-2">
            <TimePicker label="Starts" value={startTime} onChange={setStartTime} />
            <TimePicker label="Ends" value={endTime} onChange={setEndTime} />
          </div>
          <TextField
            label="Link name"
            value={linkName}
            supportingText={linkName ? `gdgsiliguri.com/events/${linkName}. It can't be changed later.` : "Made from the title"}
            onChange={(event) => setId(slugify(event.target.value))}
          />
          <Select
            label="Copy details from"
            value={from}
            options={[
              { value: NO_COPY, label: "Start empty" },
              ...copyOptions.map((source) => ({ value: source.id, label: source.title })),
            ]}
            onValueChange={setFrom}
            supportingText="Copies the venue, branding, tracks and calls. Registration and sections are cleared."
          />
          {from !== NO_COPY && (
            <label className="flex min-h-14 cursor-pointer items-center justify-between gap-4">
              <span className="text-body-large text-on-surface">Copy the community partners</span>
              <Switch
                checked={copyPartners}
                onCheckedChange={setCopyPartners}
                aria-label="Copy the community partners"
              />
            </label>
          )}
          {error && <p className="text-body-medium text-error">{error}</p>}
        </div>
      </Dialog>
    </>
  );
}

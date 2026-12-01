"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button } from "@/components/m3/Button";
import { ConfirmDialog } from "@/components/m3/Dialog";
import { useSnackbar } from "@/components/m3/Snackbar";
import { deleteEventAction } from "@/lib/cms/actions";

export function DeleteEventButton({ eventId, title }: { eventId: string; title: string }) {
  const router = useRouter();
  const showSnackbar = useSnackbar();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function remove() {
    setError(null);
    startTransition(async () => {
      const result = await deleteEventAction(eventId);
      if (!result.ok) {
        setError(result.message);
        setOpen(false);
        return;
      }
      setOpen(false);
      showSnackbar({ message: `${title} was deleted.` });
      router.push("/events");
    });
  }

  return (
    <>
      <Button variant="text" icon="delete" onClick={() => setOpen(true)}>
        Delete event
      </Button>
      {error && <span className="text-body-medium text-error">{error}</span>}
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        icon="delete"
        destructive
        busy={pending}
        title={`Delete ${title}?`}
        description="This removes the event, its agenda, speakers, sponsors, partners, FAQ and history from the admin and the website. It can't be undone; take a backup first if you might need it."
        confirmLabel="Delete"
        onConfirm={remove}
      />
    </>
  );
}

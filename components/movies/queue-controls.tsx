"use client";

import { useActionState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";

import { moveQueueMovieAction } from "@/app/(app)/actions/management";
import { Button } from "@/components/ui/button";
import { initialLibraryActionState } from "@/lib/library/action-state";

type QueueControlsProps = {
  libraryId: string;
  isFirst: boolean;
  isLast: boolean;
};

export function QueueControls({
  libraryId,
  isFirst,
  isLast,
}: QueueControlsProps) {
  const [state, action, isPending] = useActionState(
    moveQueueMovieAction,
    initialLibraryActionState,
  );

  // Icon-only: the queue is a list of movies, and two labelled buttons per row
  // buried the posters and titles under form chrome. The accessible name and
  // the hover tooltip still carry the full explanation.
  return (
    <form action={action} className="flex items-center gap-1">
      <input type="hidden" name="libraryId" value={libraryId} />
      <Button
        type="submit"
        name="direction"
        value="up"
        size="icon"
        variant="ghost"
        disabled={isPending || isFirst}
        aria-label={
          isFirst
            ? "Move movie earlier in the queue (already first at this priority)"
            : "Move movie earlier in the queue"
        }
        title={
          isFirst
            ? "This movie is already first at this priority."
            : "Move earlier in Watch Next"
        }
      >
        <ArrowUp className="size-4" aria-hidden="true" />
      </Button>
      <Button
        type="submit"
        name="direction"
        value="down"
        size="icon"
        variant="ghost"
        disabled={isPending || isLast}
        aria-label={
          isLast
            ? "Move movie later in the queue (already last at this priority)"
            : "Move movie later in the queue"
        }
        title={
          isLast
            ? "This movie is already last at this priority."
            : "Move later in Watch Next"
        }
      >
        <ArrowDown className="size-4" aria-hidden="true" />
      </Button>
      {state.message ? (
        <span
          className={
            state.status === "error"
              ? "ml-1 break-words text-xs text-destructive"
              : "sr-only"
          }
          role={state.status === "error" ? "alert" : "status"}
        >
          {state.message}
        </span>
      ) : null}
    </form>
  );
}

"use client";

import { useActionState, useEffect, useRef } from "react";

import { setQueueMoviePriorityAction } from "@/app/(app)/actions/management";
import { initialLibraryActionState } from "@/lib/library/action-state";
import {
  WATCH_NEXT_PRIORITY_LABELS,
  type WatchNextPriority,
} from "@/lib/library/watch-next-priority";

import { Select } from "../ui/select";

export function QueuePriorityControl({
  libraryId,
  priority,
  title,
}: {
  libraryId: string;
  priority: WatchNextPriority;
  title: string;
}) {
  const [state, action, isPending] = useActionState(
    setQueueMoviePriorityAction,
    initialLibraryActionState,
  );
  const formRef = useRef<HTMLFormElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Tracked in a ref, not state, so the blur handler reads the current value
  // rather than the one captured when it was last rendered.
  const dirtyRef = useRef(false);
  const labelId = `watch-next-priority-${libraryId}`;

  const clearTimer = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  // The queue saves the priority itself, so the row carries no Save button.
  // Arrowing through a native select fires `change` on every keypress in some
  // browsers, so a bare change-submit would send one request per keystroke for
  // keyboard users. Wait for the value to settle, and commit early on blur.
  const scheduleSubmit = () => {
    dirtyRef.current = true;
    clearTimer();
    timerRef.current = setTimeout(() => {
      dirtyRef.current = false;
      formRef.current?.requestSubmit();
    }, 500);
  };

  const submitNow = () => {
    if (!dirtyRef.current) return;
    dirtyRef.current = false;
    clearTimer();
    formRef.current?.requestSubmit();
  };

  useEffect(() => clearTimer, []);

  return (
    <form ref={formRef} action={action} className="flex min-w-0 items-center gap-2">
      <input type="hidden" name="libraryId" value={libraryId} />
      <label htmlFor={labelId} className="sr-only">
        Priority for {title}
      </label>
      <Select
        id={labelId}
        name="priority"
        defaultValue={String(priority)}
        disabled={isPending}
        onChange={scheduleSubmit}
        onBlur={submitNow}
        containerClassName="w-[9.5rem]"
        className="min-h-9 py-1.5 text-sm"
        aria-describedby={`${labelId}-feedback`}
      >
        {WATCH_NEXT_PRIORITY_LABELS.map((label, value) => (
          <option key={value} value={value}>
            {value} — {label}
          </option>
        ))}
      </Select>
      <p
        id={`${labelId}-feedback`}
        aria-live="polite"
        className={`min-w-0 text-xs ${
          state.status === "error" ? "text-destructive" : "text-muted-foreground"
        }`}
        role={state.status === "error" ? "alert" : undefined}
      >
        {isPending ? "Saving…" : state.status === "error" ? state.message : ""}
      </p>
    </form>
  );
}

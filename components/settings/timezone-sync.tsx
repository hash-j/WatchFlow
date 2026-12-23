"use client";

import { useEffect, useRef } from "react";

import { adoptDetectedTimezoneAction } from "@/app/(app)/actions/timezone";

/**
 * Reports the device's timezone once per session. The server decides whether
 * to keep it — see `adoptDetectedTimezoneAction`, which only fills a zone
 * that was never chosen.
 *
 * Renders nothing. It exists because the timezone a schedule is interpreted
 * in has to be right before the first reminder, and asking the user to go and
 * set it is a step almost nobody takes.
 */
export function TimezoneSync() {
  const sent = useRef(false);

  useEffect(() => {
    if (sent.current) return;
    sent.current = true;

    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!zone) return;

    // Best effort: a failure here must never interrupt the page.
    void adoptDetectedTimezoneAction(zone).catch(() => undefined);
  }, []);

  return null;
}

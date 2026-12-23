"use client";

import { Compass } from "lucide-react";

import { START_TOUR_EVENT } from "@/components/onboarding/welcome-tour";
import { Button } from "@/components/ui/button";

export function StartTourButton() {
  return (
    <Button
      type="button"
      variant="outline"
      onClick={() => window.dispatchEvent(new Event(START_TOUR_EVENT))}
    >
      <Compass className="size-4" aria-hidden="true" />
      Take the tour again
    </Button>
  );
}

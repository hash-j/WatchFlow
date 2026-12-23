"use client";

import * as React from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";

import { cn } from "@/lib/utils";

/**
 * Shared motion vocabulary. Keeping durations and easing here is what stops a
 * dashboard from feeling like several different products stitched together.
 *
 * Two rules this module enforces:
 *
 * 1. Animations run with `gsap.from()`, so the natural DOM state is always the
 *    finished state. If JavaScript never runs, content is simply visible —
 *    there is no CSS class leaving elements stuck at `opacity: 0`.
 * 2. Everything is wrapped in `gsap.matchMedia()` scoped to
 *    `prefers-reduced-motion: no-preference`, so a reduced-motion visitor gets
 *    the final layout instantly rather than a degraded animation.
 */
export const EASE = "power2.out";
export const DURATION = { fast: 0.3, base: 0.45, slow: 0.6 } as const;
const MOTION_OK = "(prefers-reduced-motion: no-preference)";

type RevealProps = React.HTMLAttributes<HTMLDivElement> & {
  delay?: number;
  /** Distance in px the element travels up into place. */
  distance?: number;
  as?: "div" | "section" | "article" | "header";
};

/** Fades and lifts a single block into place on mount. */
export function Reveal({
  as: Component = "div",
  delay = 0,
  distance = 12,
  className,
  children,
  ...props
}: RevealProps) {
  const ref = React.useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        gsap.from(ref.current, {
          opacity: 0,
          y: distance,
          duration: DURATION.base,
          delay,
          ease: EASE,
        });
      });
      return () => mm.revert();
    },
    { scope: ref, dependencies: [delay, distance] },
  );

  return (
    <Component ref={ref} className={cn("min-w-0", className)} {...props}>
      {children}
    </Component>
  );
}

type StaggerProps = React.HTMLAttributes<HTMLDivElement> & {
  delay?: number;
  stagger?: number;
  distance?: number;
  /** Selector for the children to animate. Defaults to direct children. */
  selector?: string;
};

/** Fades a group of sibling cards in one after another. */
export function Stagger({
  delay = 0,
  stagger = 0.06,
  distance = 14,
  selector = ":scope > *",
  className,
  children,
  ...props
}: StaggerProps) {
  const ref = React.useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const root = ref.current;
      if (!root) return;
      const targets = Array.from(root.querySelectorAll(selector));
      if (targets.length === 0) return;

      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        gsap.from(targets, {
          opacity: 0,
          y: distance,
          duration: DURATION.base,
          delay,
          ease: EASE,
          stagger,
        });
      });
      return () => mm.revert();
    },
    { scope: ref, dependencies: [delay, stagger, distance, selector] },
  );

  return (
    <div ref={ref} className={cn("min-w-0", className)} {...props}>
      {children}
    </div>
  );
}

type CountUpProps = {
  value: number;
  className?: string;
};

/**
 * Counts a statistic up from zero. The final value is what renders on the
 * server, so the correct number is present before (and without) JavaScript.
 */
export function CountUp({ value, className }: CountUpProps) {
  const ref = React.useRef<HTMLSpanElement>(null);

  useGSAP(
    () => {
      const node = ref.current;
      if (!node || value <= 0) return;

      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const counter = { n: 0 };
        gsap.to(counter, {
          n: value,
          duration: DURATION.slow,
          ease: EASE,
          onUpdate: () => {
            node.textContent = String(Math.round(counter.n));
          },
          onComplete: () => {
            node.textContent = String(value);
          },
        });
      });
      return () => mm.revert();
    },
    { scope: ref, dependencies: [value] },
  );

  return (
    <span ref={ref} className={className}>
      {value}
    </span>
  );
}

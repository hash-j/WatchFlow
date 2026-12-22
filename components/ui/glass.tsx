import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

/**
 * The single panel surface used across the app.
 *
 * Two materials are available, both defined by tokens in `app/globals.css`
 * so the look is tuned, or replaced, from one place:
 *
 * - `flat` (default) — a quiet card: hairline border, soft shadow.
 * - `neu` — a soft-extruded neumorphic panel. It only reads correctly inside
 *   a `.neu-base` container, which supplies the mid-tone parent colour it
 *   extrudes from. On a near-black background it will look flat.
 */
const glassPanelVariants = cva("min-w-0 text-card-foreground", {
  variants: {
    material: {
      flat: "glass",
      neu: "neu",
    },
    variant: {
      /** Default surface: sits directly on the page background. */
      panel: "rounded-2xl",
      /** Slightly lifted, for a panel sitting on top of another. */
      raised: "rounded-2xl",
      /** Chrome that spans the viewport, e.g. a sticky header. */
      overlay: "rounded-none border-x-0 border-t-0",
      /** Compact tile, e.g. a quick action. */
      tile: "rounded-xl",
    },
    interactive: {
      true: "focus-within:border-ring",
      false: "",
    },
    /** Adds a scrim, required when the panel sits over artwork. */
    overArtwork: {
      true: "glass-scrim",
      false: "",
    },
  },
  compoundVariants: [
    // Elevation only means something for the flat material.
    { material: "flat", variant: "raised", class: "glass-strong" },
    // Each material has its own idea of what hover should do.
    { material: "flat", interactive: true, class: "glass-lift" },
    { material: "neu", interactive: true, class: "neu-press" },
  ],
  defaultVariants: {
    material: "flat",
    variant: "panel",
    interactive: false,
    overArtwork: false,
  },
});

export type GlassPanelProps = React.HTMLAttributes<HTMLDivElement> &
  VariantProps<typeof glassPanelVariants> & {
    as?: "div" | "section" | "article" | "aside" | "header" | "nav";
  };

const GlassPanel = React.forwardRef<HTMLDivElement, GlassPanelProps>(
  (
    {
      as: Component = "div",
      className,
      material,
      variant,
      interactive,
      overArtwork,
      children,
      ...props
    },
    ref,
  ) => (
    <Component
      ref={ref}
      className={cn(
        glassPanelVariants({ material, variant, interactive, overArtwork }),
        className,
      )}
      {...props}
    >
      {/*
        Children are wrapped so they sit above the scrim pseudo-element.
        Layout classes that act on direct children (space-y-*, flex) must go
        on an element inside this wrapper, not on the panel itself.
      */}
      <div className="relative z-[1] min-w-0">{children}</div>
    </Component>
  ),
);
GlassPanel.displayName = "GlassPanel";

export { GlassPanel, glassPanelVariants };

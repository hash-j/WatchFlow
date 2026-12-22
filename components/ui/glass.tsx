import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

/**
 * The single panel surface used across the app.
 *
 * The look is defined by the `--glass-*` tokens in `app/globals.css` and
 * applied through the `.glass` classes, so the whole app can be retuned, or
 * replaced, from one place rather than per component.
 *
 * It is deliberately minimal: a flat, quiet card with a hairline border and a
 * soft shadow.
 */
const glassPanelVariants = cva("glass min-w-0 text-card-foreground", {
  variants: {
    variant: {
      /** Default surface: sits directly on the page background. */
      panel: "rounded-2xl",
      /** Slightly lifted, for a panel sitting on top of another. */
      raised: "glass-strong rounded-2xl",
      /** Chrome that spans the viewport, e.g. a sticky header. */
      overlay: "glass-strong rounded-none border-x-0 border-t-0",
      /** Compact tile, e.g. a quick action. */
      tile: "rounded-xl",
    },
    interactive: {
      true: "glass-lift focus-within:border-ring",
      false: "",
    },
    /** Adds a scrim, required when the panel sits over artwork. */
    overArtwork: {
      true: "glass-scrim",
      false: "",
    },
  },
  defaultVariants: {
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
        glassPanelVariants({ variant, interactive, overArtwork }),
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

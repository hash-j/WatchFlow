import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

/**
 * The single frosted surface used across the app.
 *
 * Glass is treated as a material, not a theme: the look is defined by the
 * `--glass-*` tokens in `app/globals.css` and applied through the `.glass`
 * classes, so the whole app can be retuned (or reverted) from one place.
 *
 * Use it for structural surfaces — shell, headers, stat panels, overlays.
 * Avoid it inside long scrolling lists: `backdrop-filter` composites on every
 * frame and the cost compounds per layer.
 */
const glassPanelVariants = cva(
  "glass min-w-0 text-card-foreground",
  {
    variants: {
      variant: {
        /** Default surface: subtle, sits directly on the page background. */
        panel: "glass-hairline rounded-2xl",
        /** More opaque: for panels carrying dense text or sitting over artwork. */
        raised: "glass-strong glass-hairline rounded-2xl",
        /** Chrome that overlays content, e.g. a sticky header or sheet. */
        overlay: "glass-strong rounded-none border-x-0 border-t-0",
        /** Compact tile, e.g. a quick action. */
        tile: "glass-hairline rounded-xl",
      },
      interactive: {
        true:
          "transition-[transform,background-color,border-color,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:border-[hsl(var(--glass-highlight))] focus-within:border-[hsl(var(--glass-highlight))] motion-reduce:transition-none motion-reduce:hover:translate-y-0",
        false: "",
      },
      /** Adds a scrim layer, required when glass sits over poster artwork. */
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
  },
);

export type GlassPanelProps = React.HTMLAttributes<HTMLDivElement> &
  VariantProps<typeof glassPanelVariants> & {
    as?: "div" | "section" | "article" | "aside" | "header" | "nav";
  };

const GlassPanel = React.forwardRef<HTMLDivElement, GlassPanelProps>(
  (
    { as: Component = "div", className, variant, interactive, overArtwork, children, ...props },
    ref,
  ) => (
    <Component
      ref={ref}
      className={cn(glassPanelVariants({ variant, interactive, overArtwork }), className)}
      {...props}
    >
      {/* Content sits above the scrim pseudo-element. */}
      <div className="relative z-[1] min-w-0">{children}</div>
    </Component>
  ),
);
GlassPanel.displayName = "GlassPanel";

export { GlassPanel, glassPanelVariants };

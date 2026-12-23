"use client";

import { useRef, type ReactNode } from "react";
import { SlidersHorizontal } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DialogBody,
  DialogCloseButton,
  DialogHeader,
  ResponsiveDialog,
} from "@/components/ui/responsive-dialog";

/**
 * Sorting and filters for a phone, behind a button at the top of the Library.
 *
 * They used to sit above the movie grid, which pushed the first poster past
 * the fold, and then below it, which buried them under 24 posters where
 * nobody would scroll. A sheet keeps them one tap from the top while the
 * Library still opens on movies.
 *
 * Only the trigger lives in the client bundle. The controls themselves are
 * passed in as children, so they stay server-rendered.
 */
export function LibraryControlsSheet({
  activeFilterCount,
  children,
}: {
  activeFilterCount: number;
  children: ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeSheet = () => dialogRef.current?.close();

  return (
    <div className="lg:hidden">
      <Button
        type="button"
        variant="outline"
        className="w-full justify-between"
        aria-haspopup="dialog"
        onClick={() => dialogRef.current?.showModal()}
      >
        <span className="flex min-w-0 items-center gap-2">
          <SlidersHorizontal className="size-4 shrink-0" aria-hidden="true" />
          <span className="truncate">Sort &amp; filter</span>
        </span>
        <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
          {activeFilterCount > 0
            ? `${activeFilterCount} active`
            : "0 active"}
        </span>
      </Button>

      <ResponsiveDialog
        ref={dialogRef}
        aria-label="Sort and filter your library"
      >
        <DialogHeader>
          <h2 className="text-lg font-semibold">Sort &amp; filter</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Applying a change reloads your library.
          </p>
          <DialogCloseButton
            onClick={closeSheet}
            label="Close sort and filter"
          />
        </DialogHeader>
        <DialogBody>{children}</DialogBody>
      </ResponsiveDialog>
    </div>
  );
}

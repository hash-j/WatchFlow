import Link from "next/link";
import {
  Filter,
  Grid2X2,
  List,
  Search,
  X,
} from "lucide-react";

import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  buildClearLibraryFiltersUrl,
  buildLibraryUrl,
  countActiveLibraryFilters,
  LIBRARY_SORTS,
  LIBRARY_SORT_LABELS,
  LIBRARY_WATCHED_FILTERS,
  libraryStateToSearchParams,
  MAX_LIBRARY_SEARCH_LENGTH,
  MIN_LIBRARY_RELEASE_YEAR,
  type LibraryFacets,
  type LibraryPagination,
  type LibraryQueryState,
} from "@/lib/library/query";
import {
  LIBRARY_MOVIE_STATUS_LABELS,
  SELECTABLE_LIBRARY_MOVIE_STATUSES,
} from "@/lib/movies/types";
import { MOVIES_PER_PAGE_OPTIONS } from "@/lib/settings/types";
import { cn } from "@/lib/utils";

function HiddenLibraryParams({
  state,
  omit,
}: {
  state: LibraryQueryState;
  omit: string[];
}) {
  const params = libraryStateToSearchParams(state);
  params.delete("page");
  for (const name of omit) params.delete(name);

  return [...params.entries()].map(([name, value]) => (
    <input key={name} type="hidden" name={name} value={value} />
  ));
}

function watchedLabel(value: (typeof LIBRARY_WATCHED_FILTERS)[number]) {
  if (value === "watched") return "Watched";
  if (value === "unwatched") return "Unwatched";
  return "All watched states";
}

type FilterChip = {
  key: string;
  label: string;
  url: string;
};

function getFilterChips(state: LibraryQueryState): FilterChip[] {
  const chips: FilterChip[] = [];

  if (state.status !== "all") {
    chips.push({
      key: "status",
      label: `Status: ${LIBRARY_MOVIE_STATUS_LABELS[state.status]}`,
      url: buildLibraryUrl(state, { status: "all" }, { resetPage: true }),
    });
  }
  if (state.watched !== "all") {
    chips.push({
      key: "watched",
      label: watchedLabel(state.watched),
      url: buildLibraryUrl(state, { watched: "all" }, { resetPage: true }),
    });
  }
  if (state.genre) {
    chips.push({
      key: "genre",
      label: `Genre: ${state.genre}`,
      url: buildLibraryUrl(state, { genre: null }, { resetPage: true }),
    });
  }
  if (state.director) {
    chips.push({
      key: "director",
      label: `Director: ${state.director}`,
      url: buildLibraryUrl(state, { director: null }, { resetPage: true }),
    });
  }
  if (state.actor) {
    chips.push({
      key: "actor",
      label: `Actor: ${state.actor}`,
      url: buildLibraryUrl(state, { actor: null }, { resetPage: true }),
    });
  }
  if (state.year !== null) {
    chips.push({
      key: "year",
      label: `Year: ${state.year}`,
      url: buildLibraryUrl(state, { year: null }, { resetPage: true }),
    });
  }

  return chips;
}

export function LibrarySearch({
  state,
  warnings,
}: {
  state: LibraryQueryState;
  warnings: string[];
}) {
  const clearSearchUrl = buildLibraryUrl(
    state,
    { q: "" },
    { resetPage: true },
  );

  return (
    <div className="space-y-4">
      <form
        role="search"
        method="get"
        action="/library"
        className="grid min-w-0 grid-cols-2 gap-2 min-[480px]:grid-cols-[minmax(0,1fr)_auto_auto]"
      >
        <HiddenLibraryParams state={state} omit={["q"]} />
        <Label htmlFor="library-search" className="sr-only">
          Search your library
        </Label>
        <Input
          id="library-search"
          name="q"
          type="search"
          maxLength={MAX_LIBRARY_SEARCH_LENGTH}
          defaultValue={state.q}
          placeholder="Search titles, directors, cast, or genres"
          className="col-span-2 min-[480px]:col-span-1"
        />
        <Button type="submit" className="min-h-11">
          <Search className="size-4" aria-hidden="true" />
          <span>Search</span>
        </Button>
        {state.q ? (
          <Button asChild type="button" variant="outline" className="min-h-11">
            <Link href={clearSearchUrl} aria-label="Clear library search">
              <X className="size-4" aria-hidden="true" />
              <span>Clear</span>
            </Link>
          </Button>
        ) : null}
      </form>

      {warnings.length > 0 ? (
        <div
          className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100"
          role="status"
        >
          {warnings.map((warning) => (
            <p key={warning}>{warning}</p>
          ))}
        </div>
      ) : null}
    </div>
  );
}

// Sorting, filters and the status legend. Split from the search box so the
// page can put the movies above them on a phone: a Library should open on
// movies, not on a screenful of adjustments.
export function LibraryControls({
  state,
  facets,
  pagination,
  className,
  // The phone renders these controls inside a sheet and the desktop renders
  // them inline, so both exist in the markup and only one is ever displayed.
  // The datalist ids have to differ between the two or the second copy's
  // inputs would bind to the first copy's suggestions.
  idPrefix = "library",
}: {
  state: LibraryQueryState;
  facets: LibraryFacets;
  pagination: LibraryPagination;
  className?: string;
  idPrefix?: string;
}) {
  const activeFilterCount = countActiveLibraryFilters(state);
  const chips = getFilterChips(state);

  return (
    <div className={cn("space-y-4", className)}>
      {/* One toolbar band. Sort, page size and the view toggle used to stack
          as three separate rows above a 164-poster grid, which pushed every
          movie below the fold. */}
      <div className="min-w-0 rounded-xl glass glass-hairline p-4">
       <div className="flex min-w-0 flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
        <form
          method="get"
          action="/library"
          className="grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-[minmax(12rem,1fr)_8rem_auto] lg:items-end"
        >
          <HiddenLibraryParams state={state} omit={["sort", "perPage"]} />
          <label className="col-span-2 space-y-1 text-sm font-medium lg:col-span-1">
            Sort
            <Select name="sort" defaultValue={state.sort}>
              {LIBRARY_SORTS.map((sort) => (
                <option key={sort} value={sort}>
                  {LIBRARY_SORT_LABELS[sort]}
                </option>
              ))}
            </Select>
          </label>
          <label className="space-y-1 text-sm font-medium">
            Per page
            <Select
              name="perPage"
              defaultValue={String(state.perPage)}
            >
              {MOVIES_PER_PAGE_OPTIONS.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </Select>
          </label>
          {/* Pairs with "Per page" on a phone. It used to span the full width
              on its own row, leaving an empty cell beside the page size. */}
          <Button type="submit" variant="outline" className="self-end lg:col-span-1">
            Apply
          </Button>
        </form>

        <div className="grid shrink-0 grid-cols-2 gap-2 min-[520px]:flex min-[520px]:flex-wrap" aria-label="Library view">
          <Link
            href={buildLibraryUrl(
              state,
              { view: "grid" },
              { resetPage: true },
            )}
            aria-current={state.view === "grid" ? "page" : undefined}
            className={cn(
              buttonVariants({ variant: "outline", size: "sm" }),
              "w-full min-[520px]:w-auto",
              state.view === "grid" && "bg-accent",
            )}
          >
            <Grid2X2 className="size-4" aria-hidden="true" />
            Grid
          </Link>
          <Link
            href={buildLibraryUrl(
              state,
              { view: "list" },
              { resetPage: true },
            )}
            aria-current={state.view === "list" ? "page" : undefined}
            className={cn(
              buttonVariants({ variant: "outline", size: "sm" }),
              "w-full min-[520px]:w-auto",
              state.view === "list" && "bg-accent",
            )}
          >
            <List className="size-4" aria-hidden="true" />
            List
          </Link>
        </div>
       </div>
        <p className="mt-3 text-sm text-muted-foreground" aria-live="polite">
          {pagination.totalItems === 0
            ? "0 matching movies"
            : `Showing ${pagination.firstItem}–${pagination.lastItem} of ${pagination.totalItems} movies`}
        </p>
      </div>

      {/* Filters and the status legend share a band on wide screens. The
          legend is reference material, not a control, so it should never have
          had a full-width row of its own above the movies. */}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] xl:items-start">
      <div className="min-w-0 space-y-4">
      <details className="rounded-xl glass glass-hairline">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span className="inline-flex items-center gap-2">
            <Filter className="size-4" aria-hidden="true" />
            Filters
          </span>
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs">
            {activeFilterCount} active
          </span>
        </summary>
        <form
          method="get"
          action="/library"
          className="grid gap-4 border-t p-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          <HiddenLibraryParams
            state={state}
            omit={[
              "status",
              "watched",
              "genre",
              "director",
              "actor",
              "year",
            ]}
          />

          <label className="space-y-1 text-sm font-medium">
            Status
            <Select name="status" defaultValue={state.status}>
              <option value="all">All statuses</option>
              {SELECTABLE_LIBRARY_MOVIE_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {LIBRARY_MOVIE_STATUS_LABELS[status]}
                </option>
              ))}
            </Select>
          </label>

          <label className="space-y-1 text-sm font-medium">
            Watched state
            <Select name="watched" defaultValue={state.watched}>
              {LIBRARY_WATCHED_FILTERS.map((value) => (
                <option key={value} value={value}>
                  {watchedLabel(value)}
                  {value === "watched"
                    ? ` (${facets.counts.watched})`
                    : value === "unwatched"
                      ? ` (${facets.counts.unwatched})`
                      : ` (${facets.counts.all})`}
                </option>
              ))}
            </Select>
          </label>

          <label className="space-y-1 text-sm font-medium">
            Genre
            <Select name="genre" defaultValue={state.genre ?? ""}>
              <option value="">All genres</option>
              {facets.genres.map((genre) => (
                <option key={genre} value={genre}>
                  {genre}
                </option>
              ))}
            </Select>
          </label>

          <label className="space-y-1 text-sm font-medium">
            Director
            <Input
              name="director"
              list={`${idPrefix}-directors`}
              maxLength={150}
              defaultValue={state.director ?? ""}
              placeholder="Any director"
            />
            <datalist id={`${idPrefix}-directors`}>
              {facets.directors.map((director) => (
                <option key={director} value={director} />
              ))}
            </datalist>
          </label>

          <label className="space-y-1 text-sm font-medium">
            Actor
            <Input
              name="actor"
              maxLength={150}
              defaultValue={state.actor ?? ""}
              placeholder="Any actor"
            />
          </label>

          <label className="space-y-1 text-sm font-medium">
            Exact release year
            <Input
              name="year"
              type="number"
              min={MIN_LIBRARY_RELEASE_YEAR}
              max={new Date().getUTCFullYear() + 5}
              step="1"
              list={`${idPrefix}-release-years`}
              defaultValue={state.year ?? ""}
              placeholder="Any year"
            />
            <datalist id={`${idPrefix}-release-years`}>
              {facets.years.map((year) => (
                <option key={year} value={year} />
              ))}
            </datalist>
          </label>

          <div className="grid grid-cols-1 gap-2 sm:col-span-2 sm:grid-cols-2 lg:col-span-3 lg:flex lg:flex-wrap">
            <Button type="submit" className="w-full lg:w-auto">Apply filters</Button>
            <Button asChild type="button" variant="outline" className="w-full lg:w-auto">
              <Link href={buildClearLibraryFiltersUrl(state)}>
                Clear all filters
              </Link>
            </Button>
          </div>
        </form>
      </details>

      {chips.length > 0 ? (
        <div className="flex flex-wrap gap-2" aria-label="Active library filters">
          {chips.map((chip) => (
            <Link
              key={chip.key}
              href={chip.url}
              aria-label={`Remove filter: ${chip.label}`}
              className="inline-flex min-h-11 items-center gap-1 rounded-full border bg-background px-3 text-xs font-medium hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {chip.label}
              <X className="size-3.5" aria-hidden="true" />
            </Link>
          ))}
        </div>
      ) : null}
      </div>

      <details className="rounded-xl glass glass-hairline">
        <summary className="flex min-h-12 cursor-pointer list-none items-center px-4 py-3 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Status guide
        </summary>
        <dl className="grid gap-3 border-t p-4 text-sm sm:grid-cols-2 xl:grid-cols-1">
          <div>
            <dt className="font-semibold">Saved</dt>
            <dd className="mt-1 text-muted-foreground">Saved for sometime later without joining Watch Next.</dd>
          </div>
          <div>
            <dt className="font-semibold">Watch Next</dt>
            <dd className="mt-1 text-muted-foreground">In your ordered near-term queue.</dd>
          </div>
          <div>
            <dt className="font-semibold">Scheduled</dt>
            <dd className="mt-1 text-muted-foreground">Planned for a specific local date and time.</dd>
          </div>
          <div>
            <dt className="font-semibold">Watched</dt>
            <dd className="mt-1 text-muted-foreground">Finished and ready for a rating or review.</dd>
          </div>
        </dl>
      </details>
      </div>
    </div>
  );
}


import Link from "next/link";
import { Suspense } from "react";
import {
  ArrowRight,
  CalendarDays,
  Dices,
  ListOrdered,
  Search,
} from "lucide-react";

import { MoviePoster } from "@/components/movies/movie-poster";
import { MovieTile } from "@/components/movies/movie-tile";
import { Button } from "@/components/ui/button";
import { GlassPanel } from "@/components/ui/glass";
import { CountUp, Reveal, Stagger } from "@/components/ui/motion";
import { PageContainer, PageHeader } from "@/components/ui/responsive-layout";
import { getDashboardData } from "@/lib/library/supabase-overview";
import { normalizeTimeZone } from "@/lib/library/timezone";
import { getMovieReleaseYear } from "@/lib/movies/images";
import type { LibraryMovie } from "@/lib/movies/types";
import { getAuthContext } from "@/lib/supabase/auth";
import { formatUserDateTime } from "@/lib/settings/formatting";
import { DEFAULT_USER_PREFERENCES } from "@/lib/settings/types";

/**
 * The bento canvas. Neumorphic panels extrude from a parent of the same
 * tone, so the tiles need this mid-tone surface underneath to read as raised
 * rather than as flat rectangles.
 */
function BentoCanvas({ children }: { children: React.ReactNode }) {
  return (
    <div className="depth-canvas rounded-3xl p-4 sm:p-6">
      <div className="grid grid-cols-2 gap-4 sm:gap-5 lg:grid-cols-6">
        {children}
      </div>
    </div>
  );
}

function DashboardLoading() {
  return (
    <div className="space-y-8" aria-busy="true">
      <span className="sr-only">Loading your dashboard</span>
      <div className="depth-canvas rounded-3xl p-4 sm:p-6">
        <div className="grid grid-cols-2 gap-4 sm:gap-5 lg:grid-cols-6">
          <div className="depth col-span-2 h-64 animate-pulse rounded-2xl lg:col-span-4 lg:row-span-2" />
          <div className="depth col-span-1 h-28 animate-pulse rounded-2xl lg:col-span-2" />
          <div className="depth col-span-1 h-28 animate-pulse rounded-2xl lg:col-span-2" />
          {Array.from({ length: 3 }).map((_, index) => (
            <div
              key={index}
              className="depth col-span-2 h-20 animate-pulse rounded-xl sm:col-span-1 lg:col-span-2"
            />
          ))}
        </div>
      </div>
    </div>
  );
}

/** A single honest number. Capped list lengths are never shown as totals. */
function StatTile({
  label,
  value,
  hint,
  href,
  className,
}: {
  label: string;
  value: number;
  hint: string;
  href: string;
  className?: string;
}) {
  return (
    <GlassPanel material="depth" interactive className={className}>
      <Link
        href={href}
        className="block rounded-lg p-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          {label}
        </p>
        <p className="mt-2 text-3xl font-semibold tabular-nums tracking-tight">
          <CountUp value={value} />
        </p>
        <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
      </Link>
    </GlassPanel>
  );
}

function QuickAction({
  href,
  icon: Icon,
  title,
  description,
  className,
}: {
  href: string;
  icon: typeof Search;
  title: string;
  description: string;
  className?: string;
}) {
  return (
    <GlassPanel material="depth" variant="tile" interactive className={className}>
      <Link
        href={href}
        className="flex min-h-[4.5rem] items-center gap-4 rounded-xl p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/15 text-primary">
          <Icon className="size-5" aria-hidden="true" />
        </span>
        <span className="min-w-0">
          <span className="block text-sm font-semibold">{title}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {description}
          </span>
        </span>
        <ArrowRight
          className="ml-auto size-4 shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
      </Link>
    </GlassPanel>
  );
}

/** The feature tile: the one movie the app thinks you should watch next. */
function UpNext({
  item,
  className,
}: {
  item: LibraryMovie | undefined;
  className?: string;
}) {
  if (!item) {
    return (
      <GlassPanel
        material="depth"
        as="section"
        aria-labelledby="dashboard-up-next-heading"
        className={className}
      >
        <div className="flex h-full flex-col justify-center p-6 sm:p-8">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary/80">
            Up next
          </p>
          <h2
            id="dashboard-up-next-heading"
            className="mt-2 text-2xl font-semibold tracking-tight"
          >
            Nothing queued yet
          </h2>
          <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">
            Add a movie to Watch Next and it will appear here, ready to start.
          </p>
          <div className="mt-5">
            <Button asChild>
              <Link href="/search">
                <Search className="size-4" aria-hidden="true" />
                Find a movie
              </Link>
            </Button>
          </div>
        </div>
      </GlassPanel>
    );
  }

  const { movie } = item;
  const year = getMovieReleaseYear(movie.releaseDate);

  return (
    <GlassPanel
      material="depth"
      as="section"
      aria-labelledby="dashboard-up-next-heading"
      className={className}
    >
      <div className="flex h-full flex-col gap-5 p-5 sm:flex-row sm:gap-6 sm:p-6">
        <Link
          href={`/library/${movie.id}`}
          className="group w-32 shrink-0 self-start rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:w-40"
        >
          {/* The poster is pressed into the surface rather than raised, so it
              reads as sitting in the panel instead of floating on it. */}
          <div className="depth-well overflow-hidden rounded-xl p-2">
            <div className="overflow-hidden rounded-lg">
              <MoviePoster
                path={movie.posterPath}
                title={movie.title}
                priority
                sizes="(max-width: 640px) 35vw, 160px"
              />
            </div>
          </div>
        </Link>

        <div className="flex min-w-0 flex-col">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary/80">
            Up next
          </p>
          <h2
            id="dashboard-up-next-heading"
            className="mt-2 text-balance break-words text-2xl font-semibold leading-tight tracking-tight sm:text-3xl"
          >
            <Link
              href={`/library/${movie.id}`}
              className="rounded hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {movie.title}
            </Link>
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {year ?? "Release date unavailable"}
            {movie.runtimeMinutes ? ` · ${movie.runtimeMinutes} min` : ""}
          </p>
          {movie.overview ? (
            <p className="mt-3 line-clamp-3 max-w-xl break-words text-sm leading-6 text-muted-foreground">
              {movie.overview}
            </p>
          ) : null}
          <div className="mt-auto flex flex-wrap gap-3 pt-5">
            <Button asChild>
              <Link href="/watch-next">
                <ListOrdered className="size-4" aria-hidden="true" />
                Open Watch Next
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link href={`/library/${movie.id}`}>View details</Link>
            </Button>
          </div>
        </div>
      </div>
    </GlassPanel>
  );
}

function TileSection({
  id,
  title,
  href,
  linkLabel,
  items,
  emptyMessage,
  meta,
}: {
  id: string;
  title: string;
  href: string;
  linkLabel: string;
  items: LibraryMovie[];
  emptyMessage: string;
  meta?: (item: LibraryMovie) => string | null;
}) {
  return (
    <section aria-labelledby={id}>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h2 id={id} className="text-lg font-semibold tracking-tight">
          {title}
        </h2>
        <Button asChild variant="ghost" size="sm">
          <Link href={href}>{linkLabel}</Link>
        </Button>
      </div>

      {items.length === 0 ? (
        <GlassPanel className="mt-4 p-5">
          <p className="text-sm text-muted-foreground">{emptyMessage}</p>
        </GlassPanel>
      ) : (
        /* A rail, not a grid. A four-column grid holding a single scheduled
           movie left three empty cells across the full width and read as
           broken; a rail with one poster reads as a rail with one poster, and
           it also stops long sections wrapping into several ragged rows.
           The container is focusable so it can be scrolled from the keyboard,
           which a plain overflow region cannot. */
        <div className="relative mt-4">
          <Stagger
            role="group"
            aria-labelledby={id}
            tabIndex={0}
            className="-mx-1 flex snap-x gap-4 overflow-x-auto rounded-xl px-1 pb-3 [scrollbar-color:hsl(var(--depth-edge-hover))_transparent] [scrollbar-width:thin] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            {items.map((item) => (
              <MovieTile
                key={item.libraryId}
                item={item}
                meta={meta?.(item)}
                sizes="160px"
                className="w-36 shrink-0 snap-start sm:w-40"
              />
            ))}
          </Stagger>
          {/* A rail that can scroll ends on a half-cut poster, which reads as
              a rendering fault rather than an invitation. The fade says the
              row continues. Only drawn when there are enough tiles to
              overflow a normal viewport, so a short row stays clean. */}
          {items.length > 5 ? (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-0 w-16 rounded-r-xl bg-gradient-to-l from-background to-transparent"
            />
          ) : null}
        </div>
      )}
    </section>
  );
}

async function DashboardContent() {
  const authContext = await getAuthContext();
  const { user, profile, profileLoadFailed, profileName } = authContext;
  const timezone = normalizeTimeZone(profile?.timezone);
  const data = await getDashboardData(user.id, timezone);
  const preferences = data.preferences ?? DEFAULT_USER_PREFERENCES;

  const showtime = (item: LibraryMovie) =>
    item.scheduledFor
      ? formatUserDateTime(
          item.scheduledFor,
          normalizeTimeZone(item.scheduleTimezone, timezone),
          preferences.dateFormat,
          preferences.timeFormat,
        )
      : null;

  return (
    <div className="space-y-10">
      <PageHeader
        eyebrow={<>Welcome{profileName ? `, ${profileName}` : " to WatchFlow"}</>}
        title="Dashboard"
        description="See what is coming up and choose your next movie task."
        className="mb-0"
      />

      <Reveal>
        <BentoCanvas>
          <UpNext
            item={data.nextMovie[0]}
            className="depth-accent col-span-2 lg:col-span-4 lg:row-span-2"
          />
          <StatTile
            label="In your library"
            value={data.libraryCount}
            hint={data.libraryCount === 1 ? "movie saved" : "movies saved"}
            href="/library"
            className="col-span-1 lg:col-span-2"
          />
          <StatTile
            label="Planned today"
            value={data.scheduledToday.length}
            hint={
              data.scheduledToday.length === 1
                ? "movie night scheduled"
                : "movie nights scheduled"
            }
            href="/schedule"
            className="col-span-1 lg:col-span-2"
          />
          {/* The actions keep their own labelled region. It spans the full
              bento row and sub-grids inside, so the landmark survives the
              grid layout rather than being flattened into it. */}
          <section
            aria-labelledby="dashboard-next-actions-heading"
            className="col-span-2 lg:col-span-6"
          >
            <h2 id="dashboard-next-actions-heading" className="sr-only">
              Next actions
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 sm:gap-5">
              <QuickAction
                href={data.nextMovie.length > 0 ? "/watch-next" : "/search"}
                icon={data.nextMovie.length > 0 ? ListOrdered : Search}
                title={
                  data.nextMovie.length > 0 ? "Watch Next" : "Search movies"
                }
                description={
                  data.nextMovie.length > 0
                    ? "Your queue, in order"
                    : "Find something to add"
                }
              />
              <QuickAction
                href="/picker"
                icon={Dices}
                title="Pick for me"
                description="Let WatchFlow choose"
              />
              <QuickAction
                href="/schedule"
                icon={CalendarDays}
                title="Schedule"
                description="Plan a movie night"
              />
            </div>
          </section>
        </BentoCanvas>
      </Reveal>

      <TileSection
        id="dashboard-tonight-heading"
        title="Planned today"
        href="/schedule"
        linkLabel="Open Schedule"
        items={data.scheduledToday}
        emptyMessage="Nothing is planned for today."
        meta={showtime}
      />

      {/* Full-width rails, not two columns. Side by side, each rail showed
          three and a half posters and clipped the rest; stacked, each one
          shows a proper row. */}
      <div className="space-y-10">
        <TileSection
          id="dashboard-recent-heading"
          title="Recently added"
          href="/library"
          linkLabel="Open Library"
          items={data.recentlyAdded}
          emptyMessage="Your Library is empty. Search for a movie to get started."
        />
        <TileSection
          id="dashboard-watched-heading"
          title="Recently watched"
          href="/library"
          linkLabel="Open Library"
          items={data.recentlyWatched}
          emptyMessage="No watched movies yet. Mark a movie as Watched to build recent activity."
          meta={(item) =>
            item.personalRating !== null ? `Your rating: ${item.personalRating}/10` : null
          }
        />
      </div>

      {profileLoadFailed || !profile || !user.email ? (
        <GlassPanel as="section" className="border-dashed p-5">
          <p className="text-sm text-muted-foreground">
            Some account details are temporarily unavailable. Your movie tools
            are still available; open Settings to review your profile later.
          </p>
          <Button asChild variant="outline" size="sm" className="mt-3">
            <Link href="/settings">Open Settings</Link>
          </Button>
        </GlassPanel>
      ) : null}
    </div>
  );
}

export default function DashboardPage() {
  return (
    <PageContainer className="max-w-7xl">
      <Suspense fallback={<DashboardLoading />}>
        <DashboardContent />
      </Suspense>
    </PageContainer>
  );
}

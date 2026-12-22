import Link from "next/link";

import { MoviePoster } from "@/components/movies/movie-poster";
import { getMovieReleaseYear } from "@/lib/movies/images";
import type { LibraryMovie } from "@/lib/movies/types";
import { cn } from "@/lib/utils";

/**
 * A compact, link-only poster tile for overview surfaces such as the
 * dashboard.
 *
 * Deliberately lighter than `LibraryMovieCard`, which carries the full set of
 * mutation controls. On an overview screen those actions add noise and extra
 * client components; here the tile is a single link into the movie.
 */
export function MovieTile({
  item,
  meta,
  priority = false,
  className,
}: {
  item: LibraryMovie;
  /** Short contextual line, e.g. a showtime or rating. */
  meta?: string | null;
  priority?: boolean;
  className?: string;
}) {
  const { movie } = item;
  const year = getMovieReleaseYear(movie.releaseDate);

  return (
    <Link
      href={`/library/${movie.id}`}
      data-tmdb-id={movie.tmdbId}
      className={cn(
        "group block min-w-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        className,
      )}
    >
      <div className="glass-lift overflow-hidden rounded-xl ring-1 ring-[hsl(var(--glass-border))]">
        <MoviePoster
          path={movie.posterPath}
          title={movie.title}
          priority={priority}
          sizes="(max-width: 640px) 40vw, (max-width: 1280px) 20vw, 180px"
        />
        {/* The caption is a frosted bar fused to the poster. It sits over the
            page background rather than the artwork, so contrast is safe. */}
        <div className="glass glass-hairline rounded-none border-x-0 border-b-0 p-3">
          <h3 className="line-clamp-2 break-words text-sm font-semibold leading-tight group-hover:underline">
            {movie.title}
          </h3>
          <p className="mt-1 truncate text-xs text-muted-foreground">
            {meta ?? year ?? "Date unavailable"}
          </p>
        </div>
      </div>
    </Link>
  );
}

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
  sizes = "(max-width: 640px) 40vw, (max-width: 1280px) 20vw, 180px",
  className,
}: {
  item: LibraryMovie;
  /** Short contextual line, e.g. a showtime or rating. */
  meta?: string | null;
  priority?: boolean;
  /**
   * Rendered poster width, passed through to the image. Fixed-width rails
   * should state their real width so the browser stops fetching a poster
   * sized for a full-width grid cell.
   */
  sizes?: string;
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
      <div className="overflow-hidden rounded-xl border border-border">
        <MoviePoster
          path={movie.posterPath}
          title={movie.title}
          priority={priority}
          sizes={sizes}
        />
      </div>
      <h3 className="mt-3 line-clamp-2 break-words text-sm font-semibold leading-tight group-hover:underline">
        {movie.title}
      </h3>
      <p className="mt-1 truncate text-xs text-muted-foreground">
        {meta ?? year ?? "Date unavailable"}
      </p>
    </Link>
  );
}

import "server-only";

import { revalidatePath } from "next/cache";
import { after } from "next/server";

const LIBRARY_DERIVED_PATHS = [
  ["/dashboard"],
  ["/library"],
  ["/library/[movieId]", "page"],
  ["/statistics"],
  ["/watch-next"],
  ["/schedule"],
  ["/lists"],
  ["/lists/[listId]", "page"],
  ["/picker"],
  ["/recommendations"],
] as const;

// These run SYNCHRONOUSLY, and that is the whole point. A Server Action's
// response carries a freshly rendered payload for the page the user is on;
// `after()` runs once that response has already been sent, so the client
// renders the state from BEFORE the mutation and only catches up on the next
// navigation. That is exactly the "I scheduled a film and had to reload to
// see it" fault. Queue reorder was always written this way for the same
// reason; the rest of the mutations now match it. Invalidating ten paths is
// an in-memory cache operation, so the response cost is negligible next to
// showing the user stale data.
export function revalidateLibraryDerivedViews(options: {
  movieDetails?: boolean;
} = {}) {
  for (const [path, type] of LIBRARY_DERIVED_PATHS) {
    if (path === "/library/[movieId]" && options.movieDetails === false) {
      continue;
    }

    if (type) {
      revalidatePath(path, type);
    } else {
      revalidatePath(path);
    }
  }
}

export function revalidateQueueViews() {
  revalidatePath("/dashboard");
  revalidatePath("/watch-next");
}

export function revalidateListViews(options: {
  allMovieDetails?: boolean;
} = {}) {
  revalidatePath("/lists");
  revalidatePath("/lists/[listId]", "page");

  if (options.allMovieDetails) {
    revalidatePath("/library/[movieId]", "page");
  }
}

export function revalidateListOrderViews() {
  revalidatePath("/lists");
}

export function revalidateNotificationViews() {
  after(() => {
    revalidatePath("/notifications");
    revalidatePath("/", "layout");
  });
}

export function revalidateOnboardingPreferenceViews() {
  for (const path of [
    "/onboarding",
    "/dashboard",
    "/search",
    "/library",
    "/schedule",
    "/statistics",
  ]) {
    revalidatePath(path);
  }
}

export function revalidateApplicationPreferenceViews() {
  for (const path of [
    "/dashboard",
    "/search",
    "/library",
    "/schedule",
    "/statistics",
    "/settings/preferences",
  ]) {
    revalidatePath(path);
  }
}

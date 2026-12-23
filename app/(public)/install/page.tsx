import type { Metadata } from "next";
import Link from "next/link";

import { InstallGuide } from "@/components/pwa/install-guide";

export const metadata: Metadata = {
  title: "Install WatchFlow",
  description:
    "Add WatchFlow to your home screen and get reminders before a movie night.",
};

export default function InstallPage() {
  return (
    <div className="min-w-0">
      <h1 className="text-2xl font-semibold sm:text-3xl">Install WatchFlow</h1>
      <p className="mt-3 max-w-prose text-muted-foreground">
        A private place for the movies you mean to watch. Installing adds it to
        your home screen and lets it remind you before a movie night starts.
      </p>

      <div className="mt-8 max-w-xl">
        <InstallGuide />
      </div>

      <div className="mt-8 max-w-prose space-y-3 text-sm text-muted-foreground">
        <p>
          There is nothing to download from an app store — WatchFlow installs
          straight from this page and updates itself whenever you open it.
        </p>
        <p>
          You will need an account to use it.{" "}
          <Link
            href="/auth/sign-up"
            className="font-medium text-foreground underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Create one
          </Link>{" "}
          or{" "}
          <Link
            href="/auth/login"
            className="font-medium text-foreground underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            log in
          </Link>
          .
        </p>
      </div>
    </div>
  );
}

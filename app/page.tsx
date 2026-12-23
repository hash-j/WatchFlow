import Link from "next/link";
import { ArrowRight, CalendarDays, Library, Search } from "lucide-react";
import { Suspense } from "react";

import { AuthButton } from "@/components/auth-button";
import { AccountDeletedNotice } from "@/components/account-deleted-notice";
import { ThemeSwitcher } from "@/components/theme-switcher";
import { Button } from "@/components/ui/button";
import { PublicFooter } from "@/components/public-information";

const features = [
  {
    title: "Keep one library",
    description: "Organize the movies you care about in a private workspace.",
    icon: Library,
  },
  {
    title: "Find what is next",
    description: "Turn an overflowing watchlist into a focused next-up queue.",
    icon: Search,
  },
  {
    title: "Make time to watch",
    description: "Plan movie nights and keep your viewing schedule visible.",
    icon: CalendarDays,
  },
] as const;

export default function Home() {
  const [first, second, third] = features;

  return (
    <div className="flex min-h-svh flex-col bg-background lg:h-svh">
    <main className="flex flex-1 flex-col lg:min-h-0">
      <nav className="depth-chrome border-b">
        <div className="mx-auto flex min-h-16 max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-2 sm:px-6">
          <Link href="/" className="font-semibold tracking-tight">
            WatchFlow
          </Link>
          <div className="flex min-w-0 flex-wrap items-center justify-end gap-2 sm:gap-3">
            <Suspense
              fallback={<div className="h-8 w-36 animate-pulse rounded bg-muted" />}
            >
              <AuthButton />
            </Suspense>
            <ThemeSwitcher />
          </div>
        </div>
      </nav>

      <Suspense fallback={null}>
        <AccountDeletedNotice />
      </Suspense>

      <section className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-4 py-12 sm:px-6 sm:py-16 lg:min-h-0 lg:py-6">
        {/* Neumorphic tiles extrude from a parent of the same tone, so the
            bento needs this mid-tone canvas underneath. */}
        <div className="depth-canvas flex w-full rounded-3xl p-4 sm:p-6 lg:min-h-0 lg:flex-1 lg:flex-col lg:p-5">
          <div className="grid grid-cols-2 gap-4 sm:gap-5 lg:min-h-0 lg:flex-1 lg:grid-cols-6 lg:grid-rows-[minmax(0,1fr)_minmax(0,1fr)_auto]">
            <div className="depth depth-accent col-span-2 rounded-2xl p-6 sm:p-10 lg:col-span-4 lg:row-span-2 lg:flex lg:flex-col lg:items-start lg:justify-center lg:p-10">
              <p className="text-sm font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                Your movies, in flow
              </p>
              <h1 className="mt-4 max-w-2xl break-words text-3xl font-bold tracking-tight sm:text-4xl lg:text-5xl">
                Spend less time choosing. Watch more great movies.
              </h1>
              <p className="mt-4 max-w-xl text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8 lg:mt-5">
                WatchFlow gives you one calm place to build your library,
                decide what to watch next, and plan the perfect movie night.
              </p>
              <Button asChild size="lg" className="mt-6 w-full min-[420px]:w-auto lg:mt-7">
                <Link href="/auth/sign-up">
                  Create your workspace
                  <ArrowRight className="ml-2 size-4" aria-hidden="true" />
                </Link>
              </Button>
            </div>

            {[first, second].map(({ title, description, icon: Icon }) => (
              <div
                key={title}
                className="depth depth-press col-span-1 rounded-2xl p-5 lg:col-span-2"
              >
                <span className="depth-well grid size-10 place-items-center rounded-xl text-primary">
                  <Icon className="size-4" aria-hidden="true" />
                </span>
                <h2 className="mt-4 font-semibold">{title}</h2>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">
                  {description}
                </p>
              </div>
            ))}

            <div className="depth depth-press col-span-2 flex flex-col gap-4 rounded-2xl p-5 sm:flex-row sm:items-center sm:gap-6 lg:col-span-6">
              <span className="depth-well grid size-10 shrink-0 place-items-center rounded-xl text-primary">
                <third.icon className="size-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="font-semibold">{third.title}</h2>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">
                  {third.description}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>
    </main>
      <PublicFooter />
    </div>
  );
}

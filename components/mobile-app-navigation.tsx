"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { Clapperboard, MoreHorizontal, X } from "lucide-react";
import { usePathname } from "next/navigation";

import {
  AppNavigation,
  getNavigationTitle,
  navigation,
} from "@/components/app-navigation";
import { cn } from "@/lib/utils";

// The four destinations the bottom bar carries, with "More" as the fifth
// slot. Labels and icons are looked up in `navigation` rather than retyped,
// so renaming a destination there cannot leave the tab bar out of step.
const TAB_HREFS = ["/dashboard", "/library", "/watch-next", "/schedule"];

const TABS = TAB_HREFS.map((href) => {
  const item = navigation.find((entry) => entry.href === href);
  if (!item) throw new Error(`Unknown tab bar destination: ${href}`);
  return item;
});

function isCurrent(pathname: string, href: string) {
  return (
    pathname === href ||
    (href !== "/dashboard" && pathname.startsWith(`${href}/`))
  );
}
import { LogoutButton } from "@/components/logout-button";
import { ThemeSwitcher } from "@/components/theme-switcher";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/artwork/user-avatar";

export function MobileAppNavigation({
  identity,
  email,
  unreadCount = 0,
  ownerId,
  avatarPath,
}: {
  identity: string;
  email: string | null;
  unreadCount?: number;
  ownerId?: string;
  avatarPath?: string | null;
}) {
  const pathname = usePathname();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const currentTitle = getNavigationTitle(pathname);

  function closeDrawer() {
    dialogRef.current?.close();
  }

  useEffect(() => {
    closeDrawer();
  }, [pathname]);

  return (
    <>
    <header className="depth-chrome pt-safe px-safe sticky top-0 z-40 border-b lg:hidden">
      <div className="flex min-h-16 min-w-0 items-center gap-3 px-4 sm:px-6">
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-medium text-muted-foreground">
            WatchFlow
          </p>
          <p className="truncate text-sm font-semibold">{currentTitle}</p>
        </div>
        <ThemeSwitcher />
      </div>

      <dialog
        ref={dialogRef}
        aria-label="Main navigation"
        onClose={() => triggerRef.current?.focus()}
        onClick={(event) => {
          if (event.target === event.currentTarget) closeDrawer();
        }}
        className="fixed inset-y-0 left-0 m-0 h-svh max-h-none w-[min(21rem,calc(100vw-2rem))] max-w-none overflow-hidden border-0 border-r border-[hsl(var(--glass-border))] bg-sidebar p-0 text-sidebar-foreground shadow-2xl backdrop:bg-black/70 backdrop:backdrop-blur-sm"
      >
        <div className="flex h-full min-w-0 flex-col">
          <div className="pt-safe flex min-h-16 items-center justify-between gap-3 border-b border-[hsl(var(--glass-border))] px-4">
            <Link
              href="/dashboard"
              onClick={closeDrawer}
              className="flex min-w-0 items-center gap-2 rounded-md font-semibold tracking-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-active"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-sidebar-active text-rating-foreground">
                <Clapperboard className="size-4" aria-hidden="true" />
              </span>
              <span className="truncate">WatchFlow</span>
            </Link>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label="Close main navigation"
              onClick={closeDrawer}
            >
              <X aria-hidden="true" />
            </Button>
          </div>

          <AppNavigation
            onNavigate={closeDrawer}
            className="flex-1 overflow-y-auto py-4"
            unreadCount={unreadCount}
            comfortable
          />

          <div className="pb-safe border-t border-white/10 p-4">
            {/* One identity row: photo, who you are, and the theme toggle.
                The avatar used to sit alone above the name, which read as a
                stray circle rather than part of an account block. */}
            <div className="flex min-w-0 items-center gap-3">
              <UserAvatar
                ownerId={ownerId}
                path={avatarPath}
                name={identity}
                email={email}
                className="size-11"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{identity}</p>
                {email && email !== identity ? (
                  <p className="truncate text-xs text-sidebar-muted">
                    {email}
                  </p>
                ) : null}
              </div>
              <ThemeSwitcher className="shrink-0 text-sidebar-foreground hover:bg-white/10 hover:text-sidebar-foreground" />
            </div>
            <LogoutButton className="mt-3 w-full border-white/20 bg-transparent text-sidebar-foreground hover:border-white/30 hover:bg-white/10 hover:text-sidebar-foreground" />
          </div>
        </div>
      </dialog>
    </header>

      {/* The bottom bar is what makes this read as an app rather than a
          site. It is fixed, so the shell renders a spacer of the same
          height to keep content clear of it. */}
      <nav
        aria-label="Primary"
        className="depth-chrome pb-safe px-safe fixed inset-x-0 bottom-0 z-40 border-t lg:hidden"
      >
        <div className="mx-auto flex h-16 max-w-lg items-stretch">
          {TABS.map(({ href, label, icon: Icon }) => {
            const current = isCurrent(pathname, href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1 px-1 text-[0.6875rem] font-medium text-muted-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                  current && "text-sidebar-active",
                )}
              >
                {current ? (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-3 top-0 h-0.5 rounded-b bg-sidebar-active"
                  />
                ) : null}
                <Icon className="size-5 shrink-0" aria-hidden="true" />
                <span className="max-w-full truncate">{label}</span>
              </Link>
            );
          })}

          <button
            ref={triggerRef}
            type="button"
            aria-label="Open main navigation"
            aria-haspopup="dialog"
            onClick={() => dialogRef.current?.showModal()}
            className="relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1 px-1 text-[0.6875rem] font-medium text-muted-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <span className="relative">
              <MoreHorizontal className="size-5 shrink-0" aria-hidden="true" />
              {/* Notifications live behind More, so its badge has to surface
                  here or an unread count is invisible until you open it. */}
              {unreadCount > 0 ? (
                <span
                  className="absolute -right-2 -top-1 min-w-4 rounded-full bg-sidebar-active px-1 text-center text-[0.625rem] font-semibold leading-4 text-rating-foreground"
                  aria-label={`${unreadCount} unread notifications`}
                >
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              ) : null}
            </span>
            <span className="max-w-full truncate">More</span>
          </button>
        </div>
      </nav>
    </>
  );
}

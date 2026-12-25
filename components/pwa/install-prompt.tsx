"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Download, Share, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { resolveInstallPlatform } from "@/lib/pwa/platform";

// `beforeinstallprompt` is not in the DOM lib, so the shape we rely on is
// declared here rather than cast away.
type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const DISMISSED_KEY = "watchflow:install-prompt-dismissed";

/** Nothing to subscribe to: this state cannot change within a page view. */
const subscribe = () => () => {};

/**
 * Whether this visit could install, read straight from the browser. This goes
 * through `useSyncExternalStore` rather than an effect because setting state
 * in an effect body to read a browser API causes a cascading render; the
 * server snapshot keeps the first paint identical on both sides.
 */
function readInstallState():
  | "standalone"
  | "dismissed"
  | "ios"
  | "needs-real-browser"
  | "eligible" {
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    // iOS Safari predates the standard and still reports it only here.
    (window.navigator as Navigator & { standalone?: boolean }).standalone ===
      true;
  if (standalone) return "standalone";

  try {
    if (window.localStorage.getItem(DISMISSED_KEY) === "1") return "dismissed";
  } catch {
    // Private mode can refuse storage; offering the prompt is still fine.
  }

  const platform = resolveInstallPlatform({
    userAgent: window.navigator.userAgent,
    maxTouchPoints: window.navigator.maxTouchPoints,
    standalone: false,
  });

  // An in-app browser — the one a link shared in WhatsApp opens — cannot
  // install anything, so the Share-menu steps are instructions the reader
  // cannot follow. Send them to the page that explains how to get out of it.
  if (platform === "ios-needs-safari" || platform === "android-in-app") {
    return "needs-real-browser";
  }

  // iOS Safari never fires `beforeinstallprompt` and offers no programmatic
  // install, so the only honest thing to show there is the real steps.
  return platform === "ios-safari" ? "ios" : "eligible";
}

export function InstallPrompt() {
  const installState = useSyncExternalStore(
    subscribe,
    readInstallState,
    () => "standalone" as const,
  );
  const [deferred, setDeferred] = useState<InstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (installState !== "eligible") return;

    const onPrompt = (event: Event) => {
      // Chrome shows its own mini-infobar unless this is called.
      event.preventDefault();
      setDeferred(event as InstallPromptEvent);
    };
    const onInstalled = () => setDeferred(null);

    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [installState]);

  function dismiss() {
    setDismissed(true);
    try {
      window.localStorage.setItem(DISMISSED_KEY, "1");
    } catch {
      // Nothing to do: the prompt simply returns next visit.
    }
  }

  async function install() {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice;
    setDeferred(null);
    dismiss();
  }

  if (dismissed) return null;
  const showIosHint = installState === "ios";
  const showBrowserHint = installState === "needs-real-browser";
  if (!showIosHint && !showBrowserHint && !deferred) return null;

  return (
    <div className="px-4 pt-4 sm:px-6 lg:hidden">
      <div className="depth depth-accent flex min-w-0 items-start gap-3 rounded-xl p-4">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-sidebar-active text-rating-foreground">
          <Download className="size-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">Install WatchFlow</p>
          {showBrowserHint ? (
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              This browser cannot install apps.{" "}
              <Link
                href="/install"
                className="font-medium text-foreground underline underline-offset-4"
              >
                See how to install
              </Link>
              .
            </p>
          ) : showIosHint ? (
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              Tap{" "}
              <Share
                className="inline size-4 align-text-bottom"
                aria-label="Share"
              />{" "}
              in Safari, then{" "}
              <span className="font-medium">Add to Home Screen</span>.
            </p>
          ) : (
            <>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">
                Add it to your home screen for full-screen use and reminders.
              </p>
              <Button type="button" size="sm" className="mt-3" onClick={install}>
                Install
              </Button>
            </>
          )}
        </div>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label="Dismiss install prompt"
          onClick={dismiss}
          className="-mr-1 -mt-1 shrink-0"
        >
          <X aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}

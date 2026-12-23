"use client";

import { Check, Download, Share, SquarePlus } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const subscribe = () => () => {};

/**
 * A page cannot start a download the way an app store can: installing a web
 * app is always either the browser's own prompt or a menu item the person
 * taps themselves. So this reads the platform and gives the one instruction
 * that actually applies, rather than listing every possibility and leaving
 * the reader to work out which is theirs.
 */
function readPlatform(): "standalone" | "ios" | "prompt-capable" {
  if (
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as { standalone?: boolean }).standalone === true
  ) {
    return "standalone";
  }

  const ua = window.navigator.userAgent;
  // iPadOS reports a desktop UA, so touch points disambiguate it.
  const isIos =
    /iPhone|iPad|iPod/.test(ua) ||
    (/Macintosh/.test(ua) && window.navigator.maxTouchPoints > 1);

  return isIos ? "ios" : "prompt-capable";
}

export function InstallGuide() {
  const platform = useSyncExternalStore(
    subscribe,
    readPlatform,
    () => "prompt-capable" as const,
  );
  const [deferred, setDeferred] = useState<InstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    if (platform !== "prompt-capable") return;

    const onPrompt = (event: Event) => {
      event.preventDefault();
      setDeferred(event as InstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferred(null);
    };

    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [platform]);

  if (platform === "standalone" || installed) {
    return (
      <div className="depth depth-accent flex items-start gap-3 rounded-xl p-4">
        <Check className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
        <p className="min-w-0 text-sm">
          WatchFlow is installed on this device. Open it from your home screen.
        </p>
      </div>
    );
  }

  if (platform === "ios") {
    return (
      <div className="depth-raised rounded-xl p-5">
        <h2 className="text-base font-semibold">Install on iPhone or iPad</h2>
        <ol className="mt-3 space-y-2 text-sm text-muted-foreground">
          <li className="flex items-start gap-2">
            <Share className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>Tap the Share button in Safari&apos;s toolbar.</span>
          </li>
          <li className="flex items-start gap-2">
            <SquarePlus className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>Choose &ldquo;Add to Home Screen&rdquo;, then tap Add.</span>
          </li>
        </ol>
        <p className="mt-3 text-xs text-muted-foreground">
          Safari is required — on iPhone, other browsers cannot add apps to the
          home screen.
        </p>
      </div>
    );
  }

  return (
    <div className="depth-raised rounded-xl p-5">
      <h2 className="text-base font-semibold">Install on this device</h2>
      {deferred ? (
        <>
          <p className="mt-2 text-sm text-muted-foreground">
            One tap. WatchFlow gets its own icon and opens without browser
            chrome.
          </p>
          <Button
            type="button"
            className="mt-4"
            onClick={async () => {
              const event = deferred;
              setDeferred(null);
              await event.prompt();
              const { outcome } = await event.userChoice;
              if (outcome === "accepted") setInstalled(true);
            }}
          >
            <Download className="size-4" aria-hidden="true" />
            Install WatchFlow
          </Button>
        </>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">
          Open your browser&apos;s menu and choose &ldquo;Install app&rdquo; or
          &ldquo;Add to Home screen&rdquo;. On Chrome for Android the menu is
          the three dots, top right.
        </p>
      )}
    </div>
  );
}

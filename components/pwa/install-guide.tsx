"use client";

import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Share,
  SquarePlus,
} from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import { resolveInstallPlatform } from "@/lib/pwa/platform";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const subscribe = () => () => {};

function CopyLinkButton() {
  const [copied, setCopied] = useState(false);

  return (
    <Button
      type="button"
      variant="outline"
      className="mt-4"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(window.location.href);
          setCopied(true);
          setTimeout(() => setCopied(false), 2500);
        } catch {
          // Clipboard access can be refused; the address bar still has it.
        }
      }}
    >
      {copied ? (
        <Check className="size-4" aria-hidden="true" />
      ) : (
        <Copy className="size-4" aria-hidden="true" />
      )}
      {copied ? "Link copied" : "Copy this link"}
    </Button>
  );
}

export function InstallGuide() {
  // The decision itself lives in `lib/pwa/platform.ts`, where it is checked
  // against real user-agent strings.
  const platform = useSyncExternalStore(
    subscribe,
    () =>
      resolveInstallPlatform({
        userAgent: window.navigator.userAgent,
        maxTouchPoints: window.navigator.maxTouchPoints,
        standalone:
          window.matchMedia("(display-mode: standalone)").matches ||
          (window.navigator as { standalone?: boolean }).standalone === true,
      }),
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

  if (platform === "ios-needs-safari") {
    return (
      <div className="depth-raised rounded-xl p-5">
        <h2 className="text-base font-semibold">Open this page in Safari</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          You are viewing this inside another app&apos;s browser, which cannot
          add apps to the home screen. On iPhone only Safari can.
        </p>
        <ol className="mt-4 space-y-2 text-sm text-muted-foreground">
          <li className="flex items-start gap-2">
            <ExternalLink className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>
              Tap the <strong className="text-foreground">•••</strong> or share
              icon in this browser, then choose{" "}
              <strong className="text-foreground">Open in Safari</strong>.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <Share className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>
              In Safari, tap Share, then{" "}
              <strong className="text-foreground">Add to Home Screen</strong>.
            </span>
          </li>
        </ol>
        <p className="mt-4 text-xs text-muted-foreground">
          No &ldquo;Open in Safari&rdquo; option? Copy the link and paste it
          into Safari yourself.
        </p>
        <CopyLinkButton />
      </div>
    );
  }

  if (platform === "ios-safari") {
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
            <span>
              Scroll down, choose{" "}
              <strong className="text-foreground">Add to Home Screen</strong>,
              then tap Add.
            </span>
          </li>
        </ol>
        <p className="mt-3 text-xs text-muted-foreground">
          Reminders only work once WatchFlow is on your home screen — iPhone
          does not allow notifications from a browser tab.
        </p>
      </div>
    );
  }

  if (platform === "android-in-app") {
    return (
      <div className="depth-raised rounded-xl p-5">
        <h2 className="text-base font-semibold">Open this page in Chrome</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          You are viewing this inside another app&apos;s browser, which cannot
          install apps.
        </p>
        <p className="mt-3 text-sm text-muted-foreground">
          Tap the <strong className="text-foreground">•••</strong> menu in this
          browser and choose{" "}
          <strong className="text-foreground">Open in Chrome</strong> (or
          &ldquo;Open in browser&rdquo;), then install from there.
        </p>
        <CopyLinkButton />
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

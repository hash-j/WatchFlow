"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  BellRing,
  CalendarDays,
  Clapperboard,
  Library,
  ListVideo,
  type LucideIcon,
} from "lucide-react";

import { savePushSubscriptionAction } from "@/app/(app)/actions/push";
import { Button } from "@/components/ui/button";
import {
  DialogBody,
  DialogFooter,
  DialogHeader,
  ResponsiveDialog,
} from "@/components/ui/responsive-dialog";
import { cn } from "@/lib/utils";

/** Bump the suffix to show the tour again after it changes materially. */
const SEEN_KEY = "watchflow:tour-seen-v1";

/** Lets Settings replay the tour without threading state through the tree. */
export const START_TOUR_EVENT = "watchflow:start-tour";

type Step = {
  icon: LucideIcon;
  title: string;
  body: string;
};

const STEPS: readonly Step[] = [
  {
    icon: Clapperboard,
    title: "Welcome to WatchFlow",
    body: "A private place for the movies you mean to watch. Nobody else can see your library, your ratings or your plans. This takes about a minute.",
  },
  {
    icon: Library,
    title: "Build your library",
    body: "Search any film and save it. Rate what you have seen, mark favourites, and filter by director, genre or year once it grows.",
  },
  {
    icon: ListVideo,
    title: "Queue up Watch Next",
    body: "Put the films you actually intend to watch in order. Watch Next is the short list; the library is everything.",
  },
  {
    icon: CalendarDays,
    title: "Plan a movie night",
    body: "Give a film a date and time and it lands on your Schedule, in your own timezone. That is what the reminders are for.",
  },
  {
    icon: BellRing,
    title: "Never miss a movie night",
    body: "Turn on reminders and WatchFlow nudges you before a scheduled film starts, even when the app is closed.",
  },
] as const;

const REMINDER_STEP = STEPS.length - 1;

function urlBase64ToUint8Array(value: string) {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
  const decoded = window.atob(base64);
  return Uint8Array.from(decoded, (character) => character.charCodeAt(0));
}

function pushIsSupported() {
  return (
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

const subscribe = () => () => {};

/** Read once per render rather than copied into state from an effect. */
function readPermission(): NotificationPermission | "unsupported" {
  if (!("Notification" in window)) return "unsupported";
  return Notification.permission;
}

export function WelcomeTour() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [step, setStep] = useState(0);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [granted, setGranted] = useState(false);

  const initialPermission = useSyncExternalStore(
    subscribe,
    readPermission,
    () => "unsupported" as const,
  );

  useEffect(() => {
    const open = () => {
      setStep(0);
      setResult(null);
      if (!dialogRef.current?.open) dialogRef.current?.showModal();
    };

    // First run on this device: show it unprompted, which is the whole point.
    let seen = true;
    try {
      seen = window.localStorage.getItem(SEEN_KEY) === "1";
    } catch {
      // Private mode can refuse storage; showing the tour once is harmless.
      seen = false;
    }
    if (!seen) open();

    window.addEventListener(START_TOUR_EVENT, open);
    return () => window.removeEventListener(START_TOUR_EVENT, open);
  }, []);

  function markSeen() {
    try {
      window.localStorage.setItem(SEEN_KEY, "1");
    } catch {
      // Nothing to do: the tour simply offers itself again next visit.
    }
  }

  function finish() {
    markSeen();
    dialogRef.current?.close();
  }

  /**
   * The real permission request, fired from this tap and no other way. iOS
   * only honours it from a user gesture, and a denial is permanent, so it is
   * never called on load. `lib/push/contracts.test.ts` pins that rule for the
   * settings screen; this screen holds to it too.
   */
  async function enableReminders() {
    const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    if (!pushIsSupported() || !vapidPublicKey) {
      setResult("This browser cannot deliver reminders.");
      return;
    }

    setPending(true);
    setResult(null);
    let created: PushSubscription | null = null;
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setResult(
          "No problem — you can turn reminders on later in Settings → Notifications.",
        );
        return;
      }

      const registration = await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
        });
        created = subscription;
      }

      const serialized = subscription.toJSON();
      const saved = await savePushSubscriptionAction({
        endpoint: subscription.endpoint,
        expirationTime: subscription.expirationTime,
        keys: serialized.keys,
      });
      if (saved.status === "error") {
        if (created) await created.unsubscribe();
        setResult(saved.message);
        return;
      }

      setGranted(true);
      setResult("Reminders are on. You can change this any time in Settings.");
    } catch {
      setResult("Reminders could not be turned on. You can retry in Settings.");
    } finally {
      setPending(false);
    }
  }

  const current = STEPS[step];
  const Icon = current.icon;
  const isLast = step === STEPS.length - 1;
  const alreadyOn = granted || initialPermission === "granted";

  return (
    <ResponsiveDialog
      ref={dialogRef}
      aria-label="Welcome to WatchFlow"
      onClose={markSeen}
    >
      <DialogHeader className="pr-5 sm:pr-6">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-sidebar-active text-rating-foreground">
            <Icon className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Step {step + 1} of {STEPS.length}
            </p>
            <h2 className="mt-1 text-lg font-semibold">{current.title}</h2>
          </div>
        </div>
      </DialogHeader>

      <DialogBody>
        <p className="text-sm leading-6 text-muted-foreground">{current.body}</p>

        {step === REMINDER_STEP ? (
          <div className="mt-4">
            {alreadyOn ? (
              <p className="text-sm font-medium text-success">
                Reminders are already on for this device.
              </p>
            ) : (
              <Button type="button" onClick={enableReminders} disabled={pending}>
                {pending ? "Turning on…" : "Turn on reminders"}
              </Button>
            )}
            <div className="min-h-5" aria-live="polite">
              {result ? (
                <p className="mt-3 text-sm text-muted-foreground">{result}</p>
              ) : null}
            </div>
          </div>
        ) : null}

        <ol className="mt-6 flex items-center gap-2" aria-hidden="true">
          {STEPS.map((entry, index) => (
            <li
              key={entry.title}
              className={cn(
                "h-1.5 flex-1 rounded-full bg-muted",
                index <= step && "bg-sidebar-active",
              )}
            />
          ))}
        </ol>
      </DialogBody>

      <DialogFooter>
        {isLast ? (
          <Button type="button" onClick={finish}>
            Start using WatchFlow
          </Button>
        ) : (
          <Button type="button" onClick={() => setStep(step + 1)}>
            Next
          </Button>
        )}
        {step > 0 ? (
          <Button type="button" variant="outline" onClick={() => setStep(step - 1)}>
            Back
          </Button>
        ) : (
          <Button type="button" variant="ghost" onClick={finish}>
            Skip tour
          </Button>
        )}
      </DialogFooter>
    </ResponsiveDialog>
  );
}

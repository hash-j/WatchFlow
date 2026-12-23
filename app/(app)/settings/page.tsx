import Link from "next/link";

import { StartTourButton } from "@/components/onboarding/start-tour-button";
import { Bell, CalendarDays, Database, SlidersHorizontal, UserRound } from "lucide-react";

const sections = [
  {
    href: "/settings/profile",
    title: "Profile",
    description: "Manage your name, country, and scheduling timezone.",
    icon: UserRound,
  },
  {
    href: "/settings/preferences",
    title: "Preferences",
    description: "Choose movie, library, display, and search defaults.",
    icon: SlidersHorizontal,
  },
  {
    href: "/settings/notifications",
    title: "Notifications",
    description: "Choose notification categories, movie reminders, and browser push.",
    icon: Bell,
  },
  {
    href: "/settings/calendar",
    title: "Calendar",
    description: "Connect Google Calendar and control outbound schedule sync.",
    icon: CalendarDays,
  },
  {
    href: "/settings/data",
    title: "Data & Account",
    description: "Download your data or review clearly separated deletion controls.",
    icon: Database,
  },
] as const;

export default function SettingsPage() {
  return (
    <div>
      <h2 className="text-2xl font-semibold tracking-tight">Choose a settings category</h2>
      <p className="mt-2 max-w-2xl text-muted-foreground">
        Update your profile and defaults, choose how WatchFlow notifies you,
        or manage your private data.
      </p>

      <div className="mt-6">
        <StartTourButton />
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        {sections.map(({ href, title, description, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className="group rounded-xl glass glass-hairline p-5 transition-colors hover:border-foreground/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Icon className="size-5 text-muted-foreground" aria-hidden="true" />
            <h3 className="mt-4 font-semibold group-hover:underline">{title}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{description}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}

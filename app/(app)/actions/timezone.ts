"use server";

import "server-only";

import { revalidatePath } from "next/cache";

import { isValidTimeZone } from "@/lib/library/timezone";
import { logSupabaseError } from "@/lib/supabase/error-logging";
import { authenticateSettings } from "@/lib/settings/supabase-settings";
import { revalidateLibraryDerivedViews } from "@/lib/revalidation/private-data";

/**
 * Adopts the timezone the browser reports, but ONLY for an account that has
 * never had one set.
 *
 * Scheduling is timezone-aware, and `mapProfileSettings` falls back to "UTC"
 * when a profile carries no zone. Nobody thinks to visit Settings and set it,
 * so a user in Karachi was being reminded five hours out — the reminder is
 * correct for the stored zone and useless for the person. Filling it in from
 * the device removes that whole class of silent wrongness.
 *
 * The "UTC or empty only" guard is the important part: a deliberate choice is
 * never overwritten, so someone who keeps their library on a different zone
 * than the laptop they are travelling with keeps it. The trade is that a user
 * who genuinely wants UTC gets their device zone once; they can set it back,
 * and that choice then sticks.
 */
export async function adoptDetectedTimezoneAction(
  timezone: string,
): Promise<{ status: "idle" | "updated" }> {
  if (!timezone || !isValidTimeZone(timezone) || timezone === "UTC") {
    return { status: "idle" };
  }

  const session = await authenticateSettings();
  if (!session) return { status: "idle" };

  const { client, user } = session;

  const { data, error } = await client
    .from("profiles")
    .select("timezone")
    .eq("id", user.id)
    .maybeSingle();

  if (error) {
    logSupabaseError("timezone adoption read failed", error);
    return { status: "idle" };
  }

  const current = typeof data?.timezone === "string" ? data.timezone.trim() : "";
  if (current && current !== "UTC") {
    return { status: "idle" };
  }

  // Scoped to this user's own row, through the authenticated client, so RLS
  // still applies on the write.
  const { error: writeError } = await client
    .from("profiles")
    .update({ timezone })
    .eq("id", user.id);

  if (writeError) {
    logSupabaseError("timezone adoption write failed", writeError);
    return { status: "idle" };
  }

  revalidateLibraryDerivedViews({ movieDetails: false });
  // The profile screen is where the zone is shown and edited, so it has to
  // reflect an adopted zone too — otherwise Settings keeps claiming UTC.
  revalidatePath("/settings/profile");
  return { status: "updated" };
}

# WatchFlow Project Context

Last updated: 2026-12-23
Last updated by: Claude Code / v1.1 UI shipped to Production; UX flaw pass done; mobile verified
Purpose: Canonical project handoff and single source of truth for coding agents  
Current phase: Movies-only WatchFlow v1.0 is LIVE in Production with reminders running. Series/TV and payments remain deferred. Next planned work is the v1.1 UI/UX rebuild, then a mobile app.
Current branch: `design/v1.1-glass` (cut from `production`). Not merged. Carries the full v1.1 redesign: depth material app-wide, bento on the dashboard and landing page.
Current status: WatchFlow v1 is LIVE and fully operational. The Production reminder gate passed owner-observed, and `watchflow-prod-reminders` is now ACTIVE at a one-minute cadence, confirmed ticking with state SUCCESS. `watchflow-prod-calendar` and both dev schedules remain paused. Remaining: the two Google Calendar OAuth values before the calendar schedule is activated, and the planned v1.1 UI/UX rebuild.
This document records repository evidence, not assumptions about an uninspected Supabase project. Verify relevant statements against current code and update only affected sections after each milestone.

## 2026-12-26 — iPhone users could not install, and the page told them the wrong thing

The owner shared the `/install` link in a WhatsApp group. Two iPhone users
reported they could not install the app.

**Cause: the in-app browser, not iOS.** A link tapped in WhatsApp opens in
that app's own WKWebView, which offers no way to add anything to the home
screen. `/install` detected only "is this iOS" and showed "tap the Share
button in Safari" — an instruction those visitors could not act on, because
they were never in Safari. From their side the app simply looked broken on
iPhone. The same hole existed on Android, where an in-app WebView never
fires `beforeinstallprompt`, so the page fell through to generic
"open your browser's menu" wording that also does not work there.

**Fix.** Detection moved into `lib/pwa/platform.ts` as a pure
`resolveInstallPlatform(signals)` returning `standalone`, `ios-safari`,
`ios-needs-safari`, `android-in-app` or `prompt-capable`. Genuine iOS Safari
is identified by carrying **both** a `Version/` and a `Safari/` token and no
third-party token; an in-app WKWebView carries neither, and CriOS / FxiOS /
EdgiOS / OPiOS announce themselves. Android WebViews are caught by the
`; wv)` marker plus the FBAN / FBAV / Instagram / Line tokens.

Visitors who cannot install are now told the only thing that helps — leave
this browser — with a Copy-link button for the cases where the in-app
browser offers no "Open in Safari" item. The in-app banner
(`components/pwa/install-prompt.tsx`) shares the same resolver and links to
`/install` rather than repeating Share-menu steps the reader cannot follow.

`lib/pwa/platform.test.ts` pins the behaviour against **real user-agent
strings**, including the WhatsApp WKWebView string that caused the report,
and the iPadOS case where a desktop user agent is only told apart from a
Mac by `maxTouchPoints`. This logic is exactly the kind that fails silently
and is only discovered when someone says "it doesn't work on my phone".

Also recorded for users: iPhone allows notifications only once a web app is
on the home screen, so reminders do not work from a Safari tab. The
`ios-safari` panel now says so.

Checks: `tsc --noEmit` clean, `eslint .` clean, 151 files / 1,269 tests.

## 2026-12-24 — Sweep for more faults of the same kind

Asked to look for more of what phone testing turned up: state that changes
without the views of it changing, and wrongness that never announces itself.

**Mutations that never revalidated.** Audited every exported Server Action.
Most of the hits were read-only (`parseCsvAction`, `matchCsvRowsAction`,
`getBulkListChoicesAction`, `pickMovieAction`) or already redirect
(onboarding). Three were real:

- `updateNotificationPreferencesAction` invalidated nothing at all, while its
  sibling `updateApplicationPreferencesAction` had always called
  `revalidateApplicationPreferenceViews`. The half was simply missed.
- `savePushSubscriptionAction` and `disablePushNotificationsAction` flip
  `push_notifications_enabled` and invalidated nothing.
- `adoptDetectedTimezoneAction`, added earlier the same day, revalidated the
  library views but not `/settings/profile` — the one page that displays the
  timezone. Self-inflicted, same class, fixed with the rest.

New `revalidateNotificationPreferenceViews()` covers `/settings` and
`/schedule`. It deliberately does **not** cover `/settings/notifications`:
`lib/settings/actions.test.ts` pins that page's absence, because it owns the
form being submitted and its local state is already authoritative after a
save — the same reasoning that lets a movie-detail edit skip its own detail
route. The first attempt included it and the pinned test caught it, which is
the test doing its job.

**A false-failure risk found while fixing that.** Putting the revalidation
inside the push actions' `try` made a cache error report "Push notifications
could not be enabled" for a subscription that had in fact been saved. It now
runs through a small guarded helper outside that path: a stale view beats a
false failure.

**Reminder offset changes are handled properly** — checked rather than
assumed. `watchflow_preferences_sync_scheduled_reminders` fires on updates to
`schedule_reminders_enabled` and `reminder_offset_minutes` and resyncs
existing jobs, so the earlier defaults migration propagated correctly. All
7 jobs in production carry a 15-minute offset.

**A staleness guard was proposed, then withdrawn: one already exists.**
The initial read of `watchflow_claim_scheduled_reminders` stopped at its
`where j.reminder_at <= pg_catalog.now()` clause and concluded that overdue
jobs would be delivered however late. That was wrong. Further down, the
eligibility join carries `and um.scheduled_for > pg_catalog.now()`: once the
film's own start time has passed the join finds nothing, and the job is
marked `skipped` with `schedule_or_owner_ineligible` instead of being sent.
The cutoff is the event time itself, which is the right place for it.

Verified against production rather than argued: the three pending jobs with
0 attempts (due 21:00, 21:05 and 21:15 UTC on 2026-12-23, stranded by the
rate-limited QStash window) sit 30, 25 and 15 minutes past their films'
start times, so all three evaluate to skipped, not delivered. **No change
was made**, and none is needed.

The long-offset case is sound too: a 1440-minute reminder delivered hours
late still has `scheduled_for` in the future, and the body is the generic
"<title> is coming up on your schedule" rather than a claim about minutes
remaining, so a late delivery there is late but not false.

The real cost of that outage was therefore three reminders **missed
entirely**, not three delivered misleadingly. The cadence fix prevents a
recurrence; nothing in the delivery path needs changing.

Note for future queries: the table is `scheduled_notification_jobs`, not
`scheduled_reminders`, despite the migration filename
`202609280001_part_18i_scheduled_reminders.sql`.

Checks: `tsc --noEmit` clean, `eslint .` clean, 1262/1262 tests.

## 2026-12-24 — Five faults from phone testing, and why each was invisible

The owner tested the installed app on his phone and reported a list. Every
item turned out to be a real defect, and three of them had been silently
breaking the product's core promise.

**Mutations needed a page reload.** Scheduling a film did not show on
Schedule; changing a Watch Next priority did not show either.
`revalidateLibraryDerivedViews`, `revalidateListViews` and both preference
helpers deferred their `revalidatePath` calls through Next `after()`, which
runs *after the Server Action response has been sent*. The client therefore
rendered pre-mutation state and only caught up on the next navigation. The
deferral was deliberate — an earlier entry records it as "so the Server
Action result is sent before the broader cache work" — and the same entry
records that queue reorder was pointedly written the other way, "allowing the
same action response to carry the new visible order". Queue reorder was
right; the rest now match it. Invalidating ten paths is an in-memory cache
operation, nowhere near worth showing stale data for.
`revalidateNotificationViews` stays deferred: two separate tests pin that,
and it only drives the unread badge. A new test pins the synchronous set.

**The Android status bar showed a square, not the mark.** `showNotification`
passed the full-colour `watchflow-192.png` as `badge`. Android renders the
badge from its **alpha channel alone**, so any colour icon flattens to a
featureless blob. Added `public/icons/watchflow-badge-96.png`, a white
clapperboard silhouette on transparent, generated with `sharp` from an inline
SVG mask (the stripes and play head are holes, not dark fills). `icon` keeps
the colour version — that one is drawn normally.

**Tapping a reminder did nothing.** `notificationclick` awaited
`WindowClient.navigate()` with no `catch`. That call rejects whenever the
window is not controlled by the worker — the normal state for a tab opened
before the worker took over — and the rejection ended the whole handler, so
the tap had no visible effect at all. It now focuses the window first, then
tries to navigate, then falls back to `openWindow`.

**Reminders were off for every account.** `user_preferences` rows are created
by a trigger on `auth.users` supplying only `user_id`, so every account
inherited `schedule_reminders_enabled false` and a 60-minute offset, and
nothing in the product ever asks the user to change them. The feature was
dormant unless someone went looking in Settings.
`supabase/migrations/202612240001_reminders_on_by_default.sql` moves the
column defaults to on / 15 minutes / weekly summary on, and brings along
existing rows **only where all three still hold the original defaults** —
that combination reads as "never configured" and cannot be told apart from a
deliberate choice of exactly those values, which is the accepted trade.
`push_notifications_enabled` is deliberately untouched: it records a real
browser subscription, and asserting one that does not exist would be false.
**Applied to production on 2026-12-24** on the owner's approval, and
recorded in `supabase_migrations.schema_migrations` as `202612240001`.
Verified afterwards: column defaults now `true` / `15` / `true`, with
`push_notifications_enabled` still `false` as intended; all 3 preference
rows carry reminders on, weekly summary on and a 15-minute offset; 0 rows
remain at the old defaults. 2 of 3 rows have a real push subscription, a
figure the migration did not and must not touch.

**Timezone silently defaulted to UTC.** `mapProfileSettings` falls back to
`"UTC"` when a profile carries no zone, and nothing prompts the user to set
one, so a user in Karachi was reminded five hours out — correct for the
stored zone, useless for the person. `app/(app)/actions/timezone.ts` plus
`components/settings/timezone-sync.tsx` adopt the device zone once per
session, **only when no zone was ever chosen** (empty or `"UTC"`), so a
deliberate choice is never overwritten. The write goes through the
authenticated client scoped to the user's own row, so RLS still applies.

**Also in this pass.** The mobile top bar is gone: it carried a title the
page's own `h1` already states and a theme toggle the drawer also holds, and
cost a permanent strip of phone height. A `pt-safe` spacer took over the
status-bar inset it used to provide — a spacer rather than a padding utility
on `main`, because a custom utility would race `py-6` within the same layer,
the collision already recorded for the tab bar. The preference defaults were
spelled inline in two different idioms (`=== true` and `!== false`) and so
could drift from `DEFAULT_USER_PREFERENCES` without any test failing; they
now go through one `booleanValue(value, fallback)` helper, which is what made
`mapUserPreferences(null)` genuinely equal the documented defaults.

**`/install`** (`app/(public)/install/page.tsx` +
`components/pwa/install-guide.tsx`) is the link to send people. A link
cannot start a download the way a store can, so the page reads the platform
and gives the one instruction that applies: the real `beforeinstallprompt`
on Chromium, the Safari-only Share flow on iOS, menu wording otherwise.
Verified live at 375px, no overflow.

Checks: `tsc --noEmit` clean, `eslint .` clean, 1261/1261 tests. Routes after
deploy: `/` 200, `/install` 200, `/auth/sign-up` 200, `/auth/login` 200.
**Not verified:** the signed-in mobile shell (header removal, tab bar,
timezone adoption) could not be checked in the browser pane — its production
session has expired and it now redirects to `/auth/login`.

## 2026-12-24 — Reminders were silently dying every day; cron moved to 5 minutes

With a fresh QStash token the suspicion from the previous entry was confirmed
as a **live production fault**, not a theoretical cost risk.

`watchflow-prod-reminders` carried:

```
error: "not firing schedule, daily ratelimit 1000 exceeded"
```

The schedule was unpaused, but it had **stopped firing**. Its last run was
~41 minutes before the check. At `* * * * *` the schedule attempts 1,440
messages a day against a 1,000/day free tier, so **the cap was reached about
16.7 hours into every day and reminders stopped for the remaining ~7 hours**.
This had been happening daily since activation, and nothing surfaced it: the
schedule reports `isPaused: false`, so every previous check looked healthy.
Only the `error` field on the single-schedule endpoint revealed it — the list
endpoint does not show it.

**Fix applied.** The schedule was replaced in place (`POST /v2/schedules/{destination}`
with `Upstash-Schedule-Id` reusing the same id) at `*/5 * * * *` = 288
messages a day, well inside the free tier. Verified afterwards: cron
`*/5 * * * *`, `isPaused: false`, destination and method unchanged, and the
forwarded `Authorization` header preserved — that last part is the one that
matters, since losing it would turn every run into a 401 and kill reminders
just as thoroughly, but silently.

**Two API details worth keeping.** The destination goes on the path **raw**,
not percent-encoded, and the POST needs an explicit empty body; encoding the
destination returns a bare `400`. Also, the create endpoint **does** return
the existing forwarded header values on a GET, so the schedule can be rebuilt
without the owner having to re-enter the scheduler secret.

**Still blocked until the quota window resets.** The daily counter was
already spent when the change was made, so the schedule stays rate limited
until UTC midnight (checked at 2026-12-23 20:42 UTC, ~3h17m away). From the
next window it needs only 288 of the 1,000, so it should not recur. **This
needs confirming on the next session**: re-read the single-schedule endpoint
and check that `error` is clear and `lastScheduleTime` is recent.

The application side is healthy and was never at fault: the endpoint returns
401 unauthenticated, so it is reachable and still enforcing scheduler auth.

**This also raises the value of `.github/workflows/keep-supabase-awake.yml`.**
Production staying awake was assumed to be a side effect of this schedule —
but the schedule was dead for ~7 hours a day, so that assumption was already
false. The workflow is the only unconditional keep-alive. Its four repository
secrets are still not set.

## 2026-12-24 — Supabase pausing, and a QStash cadence that is over the free tier

The owner cannot spend money on the project at present and asked for the
Supabase inactivity pause to be solved for free.

**The pause is largely already solved for Production, as a side effect.**
Supabase's own guide says a Free project is paused when it receives too
little *database* activity over a rolling week, and that "a few user requests
to the database each day over the previous week" is enough to stay awake.
The QStash schedule `watchflow-prod-reminders` calls
`/api/internal/notifications/scheduled-reminders`, which runs
`executeScheduledReminders()` → `client.rpc("watchflow_claim_scheduled_reminders", ...)`
on **every tick**. That is real database work every time it fires, so while
that schedule runs, Production cannot go inactive. `watchflow-dev` has no
schedule, which is why the project that kept pausing was always the dev one.

**A real cost problem was found while checking this.** The schedule runs at
`* * * * *` — every minute, which is **1,440 QStash messages a day**. The
QStash free tier is **1,000 messages a day** (raised from 500 at GA), and
each retry counts as another message. So the current cadence runs over the
free allowance every single day. Upstash describes the daily cap as a soft
limit now, but sustained overuse can bring 429s, and on pay-as-you-go it is
billable at $1 per 100K.

**Recommended:** move the schedule to `*/5 * * * *` — 288 messages a day,
comfortably inside the free tier, and still ~288 database touches a day,
which is far above the "few requests a day" bar. The reminder lead time is 15
minutes, so a five-minute cadence delivers a reminder 10–15 minutes ahead
instead of exactly 15, which is immaterial for a movie night. **Not yet
done:** the saved QStash token in `E:\watchflow-backups\qstash-token.txt` now
returns "unable to authenticate: invalid token", so the schedule could not be
inspected or edited from here. It needs either a new token or a change in the
Upstash console. **The schedule's current live state is therefore unverified**
— it may already have been rate limited.

**`.github/workflows/keep-supabase-awake.yml` (new).** A free backstop on
GitHub's runners: one real PostgREST query per project per day. It exists
because the keep-awake property above is a *side effect* of the reminder
schedule, not a guarantee — if that schedule is ever paused, rate limited or
deleted, nothing else touches the database. Needs four repository secrets
(`SUPABASE_PROD_URL`, `SUPABASE_PROD_ANON_KEY`, and the dev pair); a project
whose secrets are missing is skipped, so it can be set up one at a time. The
anon key is safe in a secret and is already public in browser code, protected
by RLS. Caveat recorded in the file: GitHub disables scheduled workflows
after 60 days of repository inactivity.

**Cost correction given to the owner.** The previous turn said real users
would mean about $25/month for Supabase Pro. That overstated it: the Free
tier's capacity (500MB database, 50k monthly active users) is far beyond a
handful of friends. The pause is the real constraint, and it is free to fix.
Pro is a scale decision, not an entry fee.

## 2026-12-23 — First-run walkthrough and the reminders offer

The owner installed the PWA, liked it, and asked for two things: the
notification permission to be requested automatically on first open, and an
in-app walkthrough for both web and mobile.

**Why the permission is still not requested on load.** The repository
already encodes this rule: `lib/push/contracts.test.ts` has a test named
"requests permission only from an explicit user action". Three reasons it
must stay that way, and they all serve the owner's actual goal:

1. A denial is permanent. Once `Notification.permission` is `denied` the app
   can never ask again; the user has to fix it in browser settings, which is
   precisely the digging the owner wanted to spare them. An unexplained
   prompt on first load gets denied often.
2. **iOS only honours `requestPermission()` from a user gesture.** An
   automatic call on load does nothing at all on an iPhone, which is the
   device the owner is using.
3. Chrome suppresses the prompt for origins with low acceptance rates.

What was automated instead is **discovery**, which was the real problem: the
offer now finds the user rather than sitting in a settings menu. The tour
opens by itself on a first visit and its last step turns reminders on in one
tap.

**`components/onboarding/welcome-tour.tsx`.** Five steps — welcome, library,
Watch Next, scheduling, reminders — in one `ResponsiveDialog`. Deliberately
**not** an element-anchored spotlight tour: the desktop has a sidebar and the
phone has a bottom tab bar, so anchored coach marks would need two separate
scripts and would break whenever either layout moved. A step dialog reads the
same on both.

Opened once per device via `localStorage` (`watchflow:tour-seen-v1`; bump the
suffix to re-show after a material change). Replayable from Settings through
a `watchflow:start-tour` window event, the same pattern `AppNavigation`
already uses for the unread count, which avoids threading state through the
tree.

**Known duplication, deliberate:** the subscribe flow is written out again in
the tour rather than shared with `components/settings/push-notification-settings.tsx`,
because the push contract test requires `Notification.requestPermission()`,
`registration.pushManager.subscribe`, `userVisibleOnly: true` and
`applicationServerKey:` to remain inline in that settings file. Extracting a
shared helper would break that guard. If the guard is ever revised, extract
then.

**Verified live at 375px:** the tour opens unprompted on a first visit,
steps 1 and 5 render inside the viewport as a true modal, finishing closes it
and writes the seen flag, a reload does not reopen it, and the Settings
button reopens it at step 1. The "Turn on reminders" button was deliberately
**not** tapped during verification: the browser pane is signed in to the
owner's real production account and tapping it would have registered a push
subscription for this pane against that account.

**Play Store advice given (not acted on).** Recommended waiting. A Google
Play **personal** developer account created after 13 November 2023 must run a
closed test with **12 testers for 14 consecutive days** before it can apply
for production access, on top of the $25 fee, a privacy policy URL, a Data
Safety declaration and a content rating. With no user base yet that is weeks
of blocking work for no reach. The sequence suggested was: custom domain
first, then real users, then a Trusted Web Activity wrapper — for which this
PWA (manifest, icons, offline, service worker) is already the prerequisite,
so none of the work done is wasted. Play Console is authoritative for any
specific account.

## 2026-12-23 — Mobile app: the PWA made to feel like one

The owner asked to "start the mobile app". Investigation first: WatchFlow was
**already a complete, installable PWA** — `app/manifest.ts` (standalone,
maskable + Apple icons, theme colours), `public/sw.js` (offline fallback plus
cache-first assets), `public/offline.html`, `appleWebApp` metadata, and web
push already delivering reminders. Nothing about the interface acknowledged
it. Approach chosen with the owner: polish the PWA, not Capacitor and not a
React Native rewrite. The deciding constraint is that **building for the iOS
App Store requires a Mac** and this is a Windows machine; a PWA installs on
both platforms from the browser with no store fee.

**Safe areas.** The app declares `black-translucent`, so once installed the
page runs the full device height and the status bar, notch and home indicator
sit on top of it. `viewportFit: "cover"` in `app/layout.tsx` opts into that
deliberately, and new `@layer utilities` classes in `app/globals.css`
(`.pt-safe`, `.pb-safe`, `.px-safe`, `.pb-tabbar`) pad the chrome back out.
All use an `env(..., 0px)` fallback, so they are inert in a normal tab.

**Bottom tab bar** (`components/mobile-app-navigation.tsx`): Dashboard,
Library, Watch Next, Schedule, More. The hamburger moved out of the header
into the More slot, so there is one way into the drawer rather than two.
Tab labels and icons are looked up in `navigation` rather than retyped, and
an unknown href throws at module load, so the bar cannot silently drift from
the nav. Notifications sit behind More, so the unread badge surfaces on it.

A trap worth keeping: the bar is `fixed`, so content needs to clear it.
Reaching for `pb-tabbar` on `<main>` would have put a custom utility in a
specificity race with the page's own `py-6` / `lg:pb-10`, where source order
in the generated CSS decides and class order does not. A `h-16 pb-safe
lg:hidden` spacer element after `<main>` in `components/app-shell.tsx` sides
steps the race entirely.

**Install prompt** (`components/pwa/install-prompt.tsx`): Android gets the
real `beforeinstallprompt` button; iOS never fires that event and offers no
programmatic install, so it gets the actual Share → Add to Home Screen steps
rather than a button that could not work. Dismissal persists in
`localStorage` and the prompt never appears once `display-mode: standalone`.

Browser state is read through `useSyncExternalStore` with a server snapshot,
**not** set from an effect body — ESLint's React compiler rule correctly
rejected the first version as a cascading render.

**Verified live at 375px:** tab bar fixed at the bottom (65px), content
clears it, Library correctly `aria-current`, no horizontal overflow, the
hamburger gone from the header, More opens the drawer as a true modal with
the scroll lock holding. At 1440px the bar is absent and the sidebar is
unchanged.

**Not verified, and why:** the browser pane never fires
`beforeinstallprompt`, so the Android banner was confirmed by dispatching a
synthetic event (it renders the card, Install button and dismiss control, and
correctly renders nothing beforehand) rather than by a real install. The iOS
Share-sheet branch has not been seen on a real iPhone — there is no iOS
device in this environment. Both need a check on real hardware.

## 2026-12-23 — Auth pages brought into the app's material

All eight auth routes share `components/auth/auth-shell.tsx` and the `Card`
primitive, so this was two files plus one drifted form, not eight rewrites.

**The real inconsistency.** `Card` already renders the depth material
(`glass glass-hairline`), but every auth card passed
`className="border-border/80 shadow-sm"`, which overrode the material's edge
and shadow. Auth was flat while the whole app sat on layered panels. Seven
cards now use `depth-raised` (login, sign-up, forgot-password x2,
update-password, auth error, verify-email): the sign-in card is the point of
its screen and should read a tier above the page.

**Shell.** The brand panel and the page are both dark and met with no seam,
so the split read as one flat expanse. It now draws the same
`border-r border-[hsl(var(--depth-edge))]` the real sidebar draws
(`components/app-shell.tsx:31`) rather than inventing its own edge. On a
phone the brand panel is `hidden`, leaving the form floating on an empty
page, so the trust line it was hiding now sits beneath the card.

**The drifted form.** `forgot-password-form.tsx` was the only auth form still
on the old conventions, and it is the one the owner named. Four fixes:
`text-red-500` was a raw Tailwind colour that ignores the theme (now
`text-destructive`, and it was the only hard-coded red left in the entire
codebase); the error had no reserved space or `aria-live`, so the submit
button jumped down when one appeared and screen readers were never told (now
the `min-h-5` + `aria-live="polite"` wrapper the other three forms use);
`"Sending..."` used three dots where every other pending label uses an
ellipsis; and the footer link was styled and worded differently from the
identical link on login and sign-up.

**Routes.** Nothing moved, renamed or deleted, per `AGENTS.md`. Verified
live after deploy: `/auth/login`, `/auth/sign-up`, `/auth/forgot-password`,
`/auth/reset-password`, `/auth/update-password`, `/auth/verify-email` and
`/auth/error` all return 200; `/auth/sign-up-success` returns 307, which is
its intentional redirect to `/auth/verify-email`. `/auth/reset-password`
re-exports the update-password page and `/auth/sign-up-success` is a
redirect, so neither needed its own styling.

**Reviewing auth pages.** `/auth/login`, `/auth/sign-up` and
`/auth/verify-email` wrap their content in `PublicAuthGate`, which redirects
a signed-in visitor to `/dashboard`. The built-in browser pane is signed in
to production, so those three cannot be reviewed there. A signed-out Chrome
profile renders them; the other five pages are ungated and review fine in the
pane.

## 2026-12-23 — Schedule opens on plans; mobile drawer tidied

**Schedule.** The page is `grid xl:grid-cols-[22rem_minmax(0,1fr)]` with the
form in the first column. Below `xl` those columns stack, so the form landed
on top and you opened Schedule to a form instead of what you had scheduled.
The form wrapper is now `order-last xl:order-none`. Verified live: at 375px
and at 1024px the plans come first (Today at 241px / 208px, form at 770px /
741px); at 1440px nothing moved, the form is still the left side panel at
x=325 with the plans at x=688.

**Mobile drawer.** The account block put the avatar alone on its own line
above the name, which read as a stray circle. Photo, name and email now share
one row with the theme toggle, and Sign out spans the width beneath.

`AppNavigation` gained a `comfortable` flag used only by the drawer: 48px
rows and `size-5` icons, because these are thumb targets rather than pointer
targets. **The desktop sidebar is untouched** and keeps its denser default.

A self-correction worth keeping: `comfortable` first also grew the group
headings and the gaps between groups, and with twelve destinations that pushed
more of the Account group out of view. The padding was reverted and the 48px
rows kept. **9 of 12 destinations now fit without scrolling**, ending cleanly
at Statistics.

**Known and accepted:** Notifications, Import Movies and Settings sit below
the fold in the drawer and need a scroll. Twelve destinations at a 48px touch
target cannot all fit in 812px alongside a header and an account footer.
Shrinking the rows to fit would trade a real touch target for one more
visible row.

## 2026-12-23 — Library sorting and filters move into a sheet on phones

Third attempt at the same problem, and the owner was right to reject the
second. Above the grid, the controls pushed the first poster past the fold.
Below the grid, they were buried under 24 posters: "nobody gonna scroll to the
till end." Both placements were wrong because the controls do not belong in
the scroll flow on a phone at all.

**Now:** a single "Sort & filter" button sits under the search box at 357px,
carrying the active-filter count, and opens the controls in a sheet. The first
poster is at 518px, so the Library still opens on movies.

- The sheet is the app's existing `ResponsiveDialog`, a native `<dialog>`
  opened with `showModal()`. Backdrop-click-to-close, Escape, focus trapping
  and the page scroll lock all come from the platform. Verified live:
  `:modal` true, `html` overflow `hidden` while open.
- Only the trigger is a Client Component
  (`components/library/library-controls-sheet.tsx`). The controls are passed
  in as `children`, so they stay server-rendered and the page remains a
  Server Component.
- **Desktop is untouched**, verified at 1440px: controls inline above the
  grid, first poster at 565px, sheet button not rendered.
- The controls appear twice in the markup, once per breakpoint, and exactly
  one is ever displayed. Because the other is `hidden` (`display: none`) it is
  out of the accessibility tree, so nothing is announced twice.
- `idPrefix` was added to `LibraryControls` because it owns two `<datalist>`
  ids. Without it the second copy's inputs would bind to the first copy's
  suggestions.

Round trip verified end to end on a phone viewport: open the sheet, change
Sort to Title A–Z, press Apply → URL becomes
`?view=grid&sort=title_asc&perPage=24`, the grid re-sorts ("2 Fast 2
Furious", "6 Underground"), the sheet closes with the navigation and the
scroll lock releases.

**Measurement caution:** querying `select[name=sort]` or a form by selector
now finds the hidden copy first, which reports a zero rect. Scope such queries
to the open dialog, or to the visible copy, before drawing conclusions.

## 2026-12-23 — the Library opens on movies, not on adjustments (mobile)

Owner's call, and the right one: a Library should show the Library. On a phone
the first poster sat 842px down, behind search, sort, page size, the view
toggle, the result count, Filters and the status legend.

**Now: first poster at 450px — inside the first screen.** The search box stays
at the top (237px), because searching is how you find a movie, not an
adjustment. Sorting, filters and the legend moved below the grid under `lg`
(toolbar now at 6364px, after the movies). Desktop is untouched and verified
at 1440px: controls at 265px, first poster at 565px, still above the grid.

How, and why this way:

- `LibrarySearch` was split out of `LibraryControls`, both still in
  `components/library/library-controls.tsx` so the source-text guard tests in
  `lib/library/library-ui.test.ts`, `lib/ux/discoverability.test.ts` and
  `lib/ux/select.test.ts` keep matching.
- The two are siblings reordered with `order-last lg:order-none`, **not**
  rendered twice. The DOM stays in reading order, so assistive technology
  still meets search, then controls, then movies, and there is one form per
  control rather than duplicate ids and names.
- The page container moved from `space-y-6` to `flex flex-col gap-6`.
  `space-y-*` applies margins with `> * + *` in **DOM** order, so once
  children are visually reordered those margins attach to the wrong elements.
  This is the trap to remember when reordering anything else.

This supersedes the previous entry's "deliberately NOT done": that note was
about collapsing the toolbar behind a disclosure, which needs client state.
Reordering needed none, and solves the same complaint better — the controls
stay one tap away instead of behind a toggle.

## 2026-12-23 — mobile UI/UX review at 375px (design, not just overflow)

The earlier mobile sweep proved nothing *overflows*. This pass judged how the
screens actually read on a phone, which is a different question, and found two
density problems that overflow checks cannot see.

**Statistics — fixed, the big one.** The page ran to 7.3 screens, and the first
two and a half were nine summary cards stacked one per row before any chart
appeared. The grid was `sm:grid-cols-2`, so phones got a single column. It is
now two across below `sm`, with `p-4` and a `text-xl` value so "171h 58m"
still fits half a 375px screen. Result: **7.3 → 6.5 screens, and the first
chart moved from ~2030px to 1211px.** No text was dropped, so nothing is lost
to screen readers. Verified live: cards 166px wide, right column ends at 359
of 375, nothing clipped.

**Library — improved, not solved.** The first poster sat 898px down: more than
a full screen of controls before a single movie. "Per page" sat in a half row
with an empty cell beside it while "Apply" took a whole row; they now share
one. **898 → 842px.** Honest about the limit: the toolbar panel itself is
~270px and that is what still dominates.

**Deliberately NOT done, with the reason.** Collapsing the sort/view toolbar
behind a disclosure on phones while leaving it open on desktop cannot be done
with `<details>` and CSS alone — a probe in the live browser showed a closed
`<details>` did not reliably hide the forced-visible child, so the usual
media-query hack is not dependable. Doing it properly needs a client-side
toggle, which this page does not currently need (`AGENTS.md`: Server
Components by default). That is a deliberate design change to decide on, not
something to slip in.

**Reviewed and found sound on mobile:** Schedule (native date/time pickers,
1.7 screens), Lists, Picker, Watch Next, Settings, movie detail, and the nav
drawer. Dashboard is 3.0 screens with the hero first; the apparent void under
"Planned today" was lazy images mid-load, not a layout gap.

**Screenshot caution for next time:** the Browser pane captures a frame wider
than the emulated viewport, so content can *look* clipped at the right edge
when it is not. Confirm with `getBoundingClientRect()` against `clientWidth`
before calling it a bug.

## 2026-12-23 — mobile verified on signed-in pages; the gap is closed

The outstanding "mobile unverified" gap from the v1.1 UX pass is now closed.
Claude's built-in browser is signed in to **both** environments, so the sweep
ran against Production itself at 375x812 with a Pixel 8 user agent and 5 touch
points — a real device profile, not a narrow desktop window.

Ten signed-in routes checked for horizontal overflow, each by measuring
`scrollWidth > clientWidth` and listing any element whose right edge passed the
viewport: `/dashboard`, `/library`, `/watch-next`, `/schedule`, `/statistics`,
`/lists`, `/notifications`, `/settings`, `/search`, `/picker`, plus a movie
detail page. **Every one measured 375px with an empty offender list.** The
dashboard also reported zero footers, confirming the footer-leak fix on mobile.

The mobile drawer was exercised, not just rendered: it opens, groups the nav,
marks the active route, and carries the account block. It is a native
`<dialog>` opened with `showModal()`, so focus trapping, Escape and the
backdrop come from the platform rather than hand-rolled JavaScript.

**Two false alarms worth recording, so they are not re-investigated:**

1. "The page scrolls behind the open drawer." It does not. The scroll lock is
   `html:has(dialog[open]) { overflow: hidden; }` (`app/globals.css:135`) and
   it applies correctly. The test was wrong: `window.scrollBy()` is
   programmatic and bypasses `overflow: hidden` by design, which blocks user
   scrolling only. **Verify a scroll lock by checking the computed overflow,
   never by scripting a scroll.**
2. "The drawer avatar is an empty circle." It is a loaded image
   (`naturalWidth` 768) that was still lazy-loading when the screenshot was
   taken. A first `querySelector` had also matched the hidden desktop sidebar's
   avatar, which reports a zero rect. **Scope the query to the open dialog.**

No code changed: nothing needed fixing.

## 2026-12-23 — landing page fitted to one screen, mobile testing route found

Owner asked for the landing page to be a single screen with no scrolling, and
reported a tall gap above the footer.

- On `lg` and up the page is exactly one viewport: the bento canvas fills the
  space between nav and footer, the grid gives its two rows equal height, and
  the hero content centres in the taller tile. Verified live:
  `scrollHeight === clientHeight`, 911px, no scrollbar.
- The footer is one row above `lg` instead of three stacked ones. Its links
  keep 44px touch targets below `lg` and drop to pointer height above it,
  which was most of its height.
- **Deliberately no `overflow-hidden`,** and small screens keep normal flow.
  Forcing one viewport on a phone, or clipping a short window, would put the
  call to action out of reach. "No scroll" holds where the screen can hold it.
- Self-inflicted regression worth remembering: centring the hero made the tile
  a flex column, and a flex column stretches its children, so the call to
  action spanned the full tile width. Fixed with `lg:items-start`.

**Mobile testing is solved for public pages and still blocked for signed-in
ones.** Claude's built-in browser emulates a real device — verified at 375x812
with a Pixel 8 user agent and 5 touch points, and the landing page has no
horizontal overflow there. The user's Chrome cannot be used for this: it runs
maximized and refuses to resize below its minimum. The built-in browser is not
signed in to either environment, so signed-in mobile QA needs either a sign-in
in that pane or a dev test account.

## 2026-12-23 — v1.1 shipped, then a UX flaw pass against real data

v1.1 (depth material, bento dashboard, chrome) was merged to `production` and
deployed, then reviewed signed-in against the owner's real 164-movie library.
Reviewing the running app rather than the code found four flaws the route
audit had missed:

- **Watch Next read as a form, not a queue.** Each row carried a visible
  "Priority for <title>" label, a select, a "Save priority" button and two
  labelled move buttons. Priority now saves itself and the move buttons are
  icon-only; both keep their accessible names. The save is debounced and
  commits on blur, because arrowing a native select fires `change` per
  keystroke in some browsers and a bare change-submit would send one request
  per keypress for keyboard users.
- **Single-item grids looked broken.** "Planned today" put one scheduled movie
  in a four-column grid, leaving three empty cells. Overview sections are now
  horizontal rails, which read correctly at one poster or fifty, are focusable
  so they scroll from the keyboard, and carry a right-edge fade only when
  there are enough tiles to overflow.
- **"Up next" showed a title and a year in a tile sized for much more**,
  because the dashboard query never selected `overview` or `runtime_minutes` —
  the two fields that panel renders. Added to that one query only.
- **The library stacked five full-width bands above the poster grid**, so no
  movie was visible without scrolling. Sort, page size and the view toggle now
  share one toolbar row with the count beneath, and the filters disclosure
  pairs with the status legend.

`DASHBOARD_LIST_LIMIT` went from 4 to 12: four posters left most of a desktop
rail empty, and in-region these indexed reads are close to free.

**The lesson worth keeping: the route audit passed while four real flaws were
live.** Reading components tells you a surface carries the material. It does
not tell you a queue is drowning in form chrome or that a grid is mostly empty
at this user's data volume. Review the running app with real data.

**NOT verified: mobile on signed-in pages.** Chrome runs maximized on this
machine and refuses to resize below its minimum, and the built-in browser is
not signed in to either environment. Desktop shows no horizontal overflow. The
changed layouts use ordinary responsive classes and the Watch Next control row
wraps, but none of that was seen at 375px. Verify before calling v1.1 done.

## 2026-12-23 — navigation latency fixed (65% faster) and the footer leak closed

Owner handed the project over with full autonomy and reported two defects:
pages taking "10 to 15 seconds" to respond to a click, and a double footer.
Both were measured against Production, not guessed at.

**Measured before (RSC fetch per route, warm, signed in, from Pakistan):**
dashboard 3285ms, library 4316ms, watch-next 3048ms, schedule 3132ms,
statistics 3068ms, lists 4198ms, notifications 2238ms, settings 3191ms.

**Three root causes.**

1. **Region mismatch — the dominant cost.** Vercel functions ran in `iad1`
   (Washington DC) while the Production Supabase project is in AWS
   **ap-south-1 (Mumbai)** — confirmed from the IPv6 prefix `2406:da18::/32`
   on `db.<ref>.supabase.co`, and ~60ms round trip from Pakistan. Every query
   crossed the Pacific at ~230ms, ten-plus times per page. `vercel.json` now
   pins `regions: ["bom1"]`. The DEV Supabase is in a DIFFERENT region,
   ap-southeast-1 Singapore (`2406:da12::/32`), so `vercel.watchflow-dev.json`
   pins `sin1`. **Keep these two in step with their own database, not with
   each other.**
2. **`partialPrefetching: false`.** This is NOT "prefetching off" — it is the
   legacy path that puts dynamic data INTO the prefetch. Under
   `cacheComponents: true` that makes every prefetch a full server render, so
   prefetching bought nothing. Set to `true`: a click now paints the route's
   static shell immediately and streams user data in behind it.
3. **Footer leak.** `PublicFooter` rendered from the ROOT layout, so a public
   marketing footer sat underneath every signed-in screen, spanning the full
   width below the sidebar. It now renders from the public surfaces only: the
   `(public)` layout and the landing page.

**Measured after (same method, same routes):** dashboard 1341ms, library
1935ms, watch-next 801ms, schedule 1412ms, statistics 1040ms, lists 703ms,
notifications 968ms, settings 1097ms. Average ~3.3s to ~1.16s, **about 65%
faster.** More importantly, a real sidebar click now paints in **31ms** —
measured with a MutationObserver — because the static shell is prefetched.
Footer count verified: dashboard 0, privacy 1, landing 1.

**Test decisions, recorded deliberately.** Three tests failed because they
pinned the defects in place, and all three were corrected rather than worked
around:
- `lib/release/part18-operations-unit1.test.ts` and `-unit2a.test.ts` asserted
  `vercel.json` deep-equals `{$schema}` exactly. Their stated contract is that
  no Vercel cron exists, so they now assert `$schema` and the absence of
  `crons`, leaving other keys free.
- `lib/ux/ui-sweep.test.ts` asserted the footer renders "from the root layout
  only" — which WAS the bug. It now asserts the footer renders exactly once on
  each public surface and never in the root, app or settings layouts.

**Shipped to Production** as `095466f`, cherry-picked onto `production` so the
unreviewed v1.1 design work stayed on its branch. Production deploy Ready and
verified live. `design/v1.1-glass` was then merged with `production` to keep
the histories aligned.

**Still open:** the remaining ~1s is server compute and query time, not
network. The redundant `supabase.auth.getUser()` calls in the data layer
(lists, settings, notifications, mutations) each cost a round trip; in-region
that is now ~3ms rather than ~230ms, so they were deliberately NOT changed —
several are pinned by security guard tests and the gain no longer justifies
touching them. Revisit only with a measurement showing otherwise.

## 2026-12-23 — chrome brought into the material (sidebar, login, footer, nav)

- Owner reported the login page, sidebar, footer and nav still looking
  untouched. They were. The earlier glass cutback deliberately reverted chrome
  to solid and it was never brought back when the depth material landed.
- **Most of it was one token.** Dark `--sidebar` was pure black (`0 0% 0%`),
  which is DARKER than the page background and completely flat, so it read as
  a hole rather than a surface. That token backs the desktop sidebar, the
  mobile drawer AND the login page's left panel — three "unfinished" screens
  with one cause.
- Chrome is now the lowest tier of the ramp instead of an absence of one. Full
  dark ramp: **chrome 5.5% < page 7.1% < panel 10.5% < raised 14.5%.** Framing
  recedes, content comes forward. Keep this ordering when adding surfaces.
- Added `.depth-chrome`, applied to the mobile header, public footer, public
  header and landing nav, all previously bare `bg-background`.
- **Test decision, recorded deliberately:** `lib/ux/theme.test.ts` pinned
  `--sidebar: 0 0% 0%` as a Part 16F-A cinema-theme decision. That assertion
  was UPDATED, not worked around, because the owner-approved v1.1 redesign
  supersedes it. The class usage it also pins (`bg-sidebar`,
  `text-sidebar-foreground`) is unchanged — only the tone behind it moved.
  Light mode is untouched; its `--sidebar` assertion still passes as written.
- Scope, unchanged and worth repeating: the MATERIAL and now the CHROME are
  app-wide. The BENTO LAYOUT is still only `/dashboard` and the landing page;
  the other 33 routes keep their original layouts.
- Verification: ESLint clean, `tsc --noEmit` clean, 150 files / 1260 tests
  pass, dev build Ready, login page confirmed visually.

## 2026-12-23 — depth material: edge clipping fix and final panel conversions

- **Implementation fix worth remembering.** The lit top edge was drawn as a
  `::before` strip. A pseudo-element is NOT clipped by its parent's
  `border-radius` (only `overflow: hidden` does that), so on every rounded
  panel the 1px line ran straight past the corner curve as small ticks. It is
  now an `inset 0 1px 0 0` box-shadow, which IS clipped by the radius. Keep
  the edge in the box-shadow; do not reintroduce a pseudo-element. This also
  removed one pseudo-element per panel, which matters on the 165-item library.
- Full route audit done: all 35 routes carry the material, directly or through
  a shared primitive (`Card`, `EmptyState`, `InformationPage`). Auth pages
  look bare at page level but carry it via their form components.
- Two panels the earlier sweep had missed, both converted:
  `lists/list-load-error.tsx` (old `bg-card` + `shadow-sm`; its destructive
  border is a utility so it still wins over the material's edge colour) and
  the inactive step chip in `import-wizard.tsx`.
- Also fixed a pre-existing dark-theme gap found in that file: the completed
  step chip had no `dark:` variant and rendered near-white green on dark.
- **Deliberately NOT panels** — do not "fix" these in a future sweep: form
  controls (input, select, checkbox, button), dialogs, the sticky mobile
  toolbar, `DataScrollRegion` (holds a scrolling table, must stay opaque),
  sidebar and mobile nav chrome, and the danger-zone blocks on
  `/settings/data` (red outline, no fill, intentionally unlike everything
  else).
- Scope reminder: the MATERIAL is app-wide; the BENTO LAYOUT is only on
  `/dashboard` and the landing page. The other 33 routes keep their original
  layouts.
- `/protected` is dead Supabase starter-kit scaffolding, never linked, but
  `lib/auth/routes.test.ts:406` pins its redirect. Left in place.
- Verification: ESLint clean, `tsc --noEmit` clean, 150 files / 1260 tests
  pass, dev build Ready, corner clipping confirmed visually.

## 2026-12-23 — depth material APPROVED and rolled across the app

- Owner approved the dark-native depth material on the dashboard and landing
  page. It now serves every panel in the app.
- The rollout was ONE CSS change, not a file sweep. The app already routes all
  of its surfaces through a single class, so `.glass`, `.glass-solid` and
  `.depth` are simply kept in step inside the components layer. Nothing in
  `app/` or `components/` needed editing. This is the payoff for treating the
  surface as a material in one place.
- One trap found during the rollout: `.glass-hairline::before { content: none }`
  existed as a no-op from the earlier cutback, and 81 panels still carry that
  class. Left in place it would have silently suppressed the lit top edge on
  every one of them. The rule was removed; the class is now undefined and
  inert, as is `.app-ambient`. Neither needed removing from markup.
- `--glass-border` and `--glass-scrim` stay defined: `app-shell.tsx`,
  `mobile-app-navigation.tsx` and the over-artwork scrim still reference them.
- Current design state of v1.1, for anyone picking this up:
  - Material: depth (lightness tiers + lit top edge + contact shadow). One
    system, both themes, tuned from the `--depth-*` token block.
  - Layout: bento grid on `/dashboard` and the landing page. Other screens
    keep their existing layouts and simply inherit the material.
  - `.depth-accent` marks one focal tile per screen. Do not use it twice.
- Verification: ESLint clean, `tsc --noEmit` clean, 150 files / 1260 tests
  pass, dev build Ready. Dev smoke: all ten public routes 200,
  `/dashboard`, `/settings`, `/library`, `/schedule`, `/statistics` redirect
  to `/auth/login`, `/auth/sign-up` does not 404. The depth classes were
  confirmed present in the served stylesheet.
- Still on `design/v1.1-glass`, not merged. Production remains at `ddeb815`
  with the reminder scheduler running throughout.

## 2026-12-23 — bento kept, neumorphism replaced by a dark-native depth material

- Owner reviewed the neumorphic bento and rejected the material (not the
  layout): it does not work on the dark theme they actually use. This is the
  limitation flagged when it was built, now confirmed in practice.
- Root constraint, worth keeping in mind for every future design pass on this
  app: **on a dark UI a drop shadow is invisible** — black on near-black. Any
  style whose depth comes from shadows (neumorphism, glassmorphism, Material
  elevation) fights this theme. Dark interfaces express elevation as
  LIGHTNESS: a raised surface is lighter than what it sits on.
- The `.neu-*` material was removed, not left beside the new one. Replaced by
  `--depth-*` tokens and `.depth`, `.depth-canvas`, `.depth-raised`,
  `.depth-well`, `.depth-press`, `.depth-accent`.
- How depth works: three lightness tiers (page → canvas → tile), a 1px lit
  hairline along each tile's top edge standing in for light from above, a
  contact shadow only, and hover that moves a tile UP a tier rather than
  casting a shadow. On the light theme the same classes shift the work back to
  a real shadow purely through the token values, so one system serves both.
- `.depth-accent` is reserved for the single tile that is the point of the
  screen (Up Next on the dashboard, the hero on the landing page). Artwork
  sits in a `.depth-well`, pressed in rather than raised.
- The bento grid itself was kept unchanged. Only the material moved.
- Still TWO screens only: `/dashboard` and the landing page. The rest of the
  app remains on the flat `.glass` panel pending approval.
- Practical note for future sessions: `/dashboard` cannot be screenshotted by
  an agent, since it requires the owner's sign-in. The landing page is kept on
  the same material deliberately, so it can serve as the visual proof.
- Verification: ESLint clean, `tsc --noEmit` clean, 150 files / 1260 tests
  pass, dev build Ready.

## 2026-12-23 — v1.1 direction changed to bento grid + neumorphism

- Owner chose a new direction after the glass cutback: bento grid layout with a
  neumorphic material. Applied to TWO screens only — `/dashboard` and the
  landing page — deliberately, so the direction is judged before any sweep.
  This follows the lesson recorded in the entry below.
- New tokens `--neu-*` and classes `.neu`, `.neu-inset`, `.neu-press`,
  `.neu-base`. The rest of the app still uses the flat `.glass` panel, so the
  two materials coexist and either one can win.
- Constraint worth knowing: neumorphism needs a mid-tone parent to extrude
  from. On the app's near-black background the highlight has nowhere to go, so
  `.neu-base` supplies a mid tone as a bento canvas rather than changing
  `--background`. That keeps `lib/ux/theme.test.ts` untouched. The effect is
  strong in light mode and deliberately subtle in dark.
- Accessibility: a hairline edge is kept under the soft shadows. Neumorphism
  normally relies on a low-contrast shadow silhouette as the only boundary,
  which is not reliable; the edge and the existing focus rings stay.
- `GlassPanel` gained a `material` variant (flat | neu) with compound
  variants, so each material carries its own hover behaviour.
- Dashboard bento: Up Next spans 4 columns and 2 rows, the two stat tiles fill
  the right column, the actions take a full row and sub-grid inside a labelled
  section. That section matters: `lib/ux/discoverability.test.ts` requires a
  "Next actions" heading and caught its loss during the rebuild. The heading
  was restored rather than the test changed.
- Verification: ESLint clean, `tsc --noEmit` clean, 150 files / 1260 tests
  pass, dev build Ready.

## 2026-12-23 — v1.1 design cut back to minimal (supersedes the glass entry below)

- The owner reviewed the full glass rollout and rejected it: too much, looked
  weird. The material was cut back to a flat, quiet panel — a hairline border
  and a soft shadow, nothing else.
- Removed: backdrop blur and saturation, the diagonal sheen, the lit inner
  edge, the hover glow, the ambient background wash, the blurred poster behind
  Up Next, the frosted caption bars on movie tiles, the frosted section rails,
  and the frosted sidebar, mobile header, public header, landing nav and footer.
- Restored to pre-redesign values: dark `--background` (0 0% 7.058824%) and the
  sidebar classes. Both `lib/ux/theme.test.ts` assertions were restored with
  them, so that file pins the original Part 16F-A decisions again. There are no
  longer any design-contract test edits from this work.
- Kept, because they were not the problem: the `poster_path, release_date`
  fields added to `readDashboardData` (the dashboard had no artwork before
  that), the dashboard layout, the single `GlassPanel` primitive, and the
  removal of the unreferenced starter scaffolding.
- `.glass-hairline` and `.app-ambient` remain as no-op classes so that no
  layout needed editing to calm the design. `GlassPanel` lost its unused
  `backdrop` prop.
- Lesson for the next design pass: the owner approved the material on ONE page,
  but approving a prototype is not approving it applied to 49 files. Roll out a
  visual direction to a couple of screens and re-check before sweeping.
- Verification after the cutback: ESLint clean, `tsc --noEmit` clean, 150 files
  / 1260 tests pass, dev build Ready.

## 2026-12-23 — v1.1 glass design rolled across the app

- Branch `design/v1.1-glass`, cut from `production`. Production is untouched
  throughout: no merge, no Production env or schema change, reminder scheduler
  still ticking. Review surface is the dev Vercel project `watchflow-dev-ops`.
- Root cause of the flat dashboard found and fixed: all five selects in
  `readDashboardData` (`lib/library/supabase-overview.ts`) requested
  `movies(id, tmdb_id, title)`, so poster paths were never fetched. The home
  screen had no artwork to render. Added `poster_path, release_date`.
- Glass is implemented as a material, not a theme. Everything lives in the
  `--glass-*` token block in `app/globals.css` plus one `GlassPanel`
  primitive, so the whole app retunes or reverts from one place.
- Materials available:
  - `.glass` — the real thing, with `backdrop-filter`. Structural surfaces only.
  - `.glass-solid` — identical rim, sheen and lit edge, no backdrop-filter. Use
    for surfaces that repeat per item (library cards, list rows, notification
    feed), where blur would composite once per item for no visible gain.
  - `.glass-lift` — the interactive hover: pane thickens, catches the accent.
  - `.glass-scrim` / `backdrop` prop — artwork behind glass, with a scrim so
    text keeps contrast.
- Rollout went through the shared primitives rather than page by page: `Card`
  and `EmptyState` carry glass into every auth form, settings panel and empty
  screen. A sweep then converted the repeated
  `rounded-xl border bg-card ... shadow-sm` idiom across 49 files, dropping the
  utility shadow so the material's own shadow applies.
- Deliberately left solid: data tables (`DataScrollRegion`) and the sticky
  mobile toolbar. Glass behind dense tabular text costs readability for no gain.
- Phones drop `--glass-blur` from 30px to 16px under 768px. `backdrop-filter`
  is the expensive part and compounds per layer.
- Motion is `gsap.from()` inside `gsap.matchMedia()` (`components/ui/motion.tsx`):
  the finished state is the natural DOM state, so nothing is stuck invisible if
  JS fails, and reduced-motion users get the final layout immediately.
- Removed unreferenced Supabase starter scaffolding: `hero.tsx`,
  `placeholder-page.tsx`, `next-logo.tsx`, `supabase-logo.tsx` and
  `components/tutorial/`. `/protected`, `deploy-button.tsx` and
  `env-var-warning.tsx` were KEPT: `lib/auth/routes.test.ts` pins the
  `/protected` redirect, so removing that route is a product decision.
- Two tests in `lib/ux/theme.test.ts` were updated, not deleted: that file reads
  component source as text to pin Part 16F-A design decisions, so the dark
  `--background` value and the sidebar class string moved with the design. It
  still pins the palette and the sidebar token usage.
- Verification: ESLint clean, `tsc --noEmit` clean, 150 files / 1260 tests pass,
  Vercel dev build Ready. Dev smoke: `/`, `/auth/login`, `/auth/sign-up`,
  `/auth/forgot-password`, `/auth/reset-password`, `/privacy`, `/terms`,
  `/about`, `/support` all 200; `/dashboard`, `/settings`, `/library` redirect
  to `/auth/login`. `/auth/sign-up` does not 404.
- A local production build still cannot run on this host (Windows Application
  Control blocks Next's SWC binary), so the Vercel dev build remains the real
  build check. See the note at the Part 18 entry.
- Public pages are now done too. `InformationPage` wraps its body in a glass
  panel, which covers Privacy, Terms, Support, Account deletion and About from
  one component; the public layout header and landing nav are frosted sticky
  bars; both public surfaces carry the ambient wash. `PublicFooter` lives in
  the ROOT layout, so its glass treatment reaches every screen.
- Gotcha worth remembering: `GlassPanel` renders its children inside its own
  wrapper div. Layout classes that act on direct children (`space-y-*`, `flex`)
  must go on an inner element, not on the panel. This bit twice.
- Outstanding: the mobile app follows the UI work. `/protected` and its two
  starter components are still present by choice.

## 2026-12-23 — Production reminder scheduler ACTIVATED

- `watchflow-prod-reminders` resumed permanently at 21:50:08Z after the
  owner-observed gate passed. Verified live from the schedule object:
  `isPaused: false`, `cron: * * * * *`, `lastScheduleTime` 21:54:00.007Z,
  `lastScheduleStates: SUCCESS`, `nextScheduleTime` 21:55:00Z.
- Scheduled reminders now fire in Production without further intervention.
- `watchflow-prod-calendar` stays PAUSED deliberately: the Google Calendar OAuth
  values are absent, so it has nothing to sync and would only log empty runs.
  Activate it only after those values are configured and a calendar gate passes.
- Both dev schedules remain paused.
- Note on verification: the QStash `/v2/events` endpoint returned zero entries for
  the production URL even while ticks were demonstrably firing, so it is not a
  reliable liveness check here. Read `lastScheduleTime` and `lastScheduleStates`
  from `/v2/schedules/{id}` instead.
- Side benefit: a one-minute scheduler keeps watchflow-production warm, which
  addresses the Supabase inactivity-pause problem that prompted the Neon question.
  The dev project paused because its scheduler was deliberately paused.

## 2026-12-23 — Production reminder acceptance run PASSED (owner-observed)

- Fixture created by the owner through the normal app UI on the live site, not by
  a direct database write: movie scheduled for 2026-12-22 22:00Z, timezone
  Asia/Karachi, reminder offset 15 minutes, reminder_at 21:45:00Z.
- Preconditions verified read-only first: schedule_reminders_enabled true,
  push_notifications_enabled true, reminder_offset_minutes 15, and exactly one
  push subscription registered at 21:27:50Z.
- `watchflow-prod-reminders` was resumed at 21:38:19Z and the job was polled every
  30s. It stayed `pending` through thirteen ticks, then at the 21:45 tick moved to
  `state=delivered`, `attempts=1`, `result_code=push_delivered`,
  `completed_at=21:45:02.997Z` — under three seconds after the reminder instant.
- Exactly one delivery row: `state=delivered`, `attempts=1`,
  `result_code=delivered`, `delivered_at=21:45:02.997Z`, bound to the single
  subscription and to that job. Exactly one notification. No retries, no failures.
- The push subscription still exists afterwards, so the push service did not
  reject it as expired.
- The schedule was paused again immediately after the terminal state. All four EU
  schedules read `isPaused: true`; active count 0.
- Owner-observed: Hashim confirmed the browser push appeared on screen as a Chrome
  notification titled "Scheduled movie reminder", body "Wolfs is coming up on your
  schedule", attributed to watchflow-movies.vercel.app and carrying the movie
  artwork. The full chain is therefore proven in Production: schedule trigger,
  scheduler auth, job claim and lease, push send, OS display.
- This is the v1 reminder gate for Production, and it passes. The equivalent dev
  gate passed on 2026-11-10.

## 2026-12-23 — QStash Production schedules created (paused)

- Created two QStash EU schedules against the live deployment, matching the dev
  contract: `GET`, retries 0, timeout 55000, Authorization forwarded as a header,
  no credential in the URL.
  - `watchflow-prod-reminders` -> `/api/internal/notifications/scheduled-reminders`
  - `watchflow-prod-calendar`  -> `/api/internal/calendar/sync`
  Both use `* * * * *`, the one-minute cadence this document specifies, rather than
  the five-minute dev pattern that only existed because of a GitHub Actions floor.
- The `Upstash-Paused: true` creation header was NOT honoured by the API: both were
  created active and paused immediately afterwards by an explicit pause call. The
  QStash events log shows zero entries for the production URL, so neither schedule
  ever fired. Future schedule creation should assume create-then-pause, not
  create-paused.
- All four EU schedules now read `isPaused: true` (2 dev, 2 Production). Active
  schedule count is 0.
- Before wiring, the Production scheduler secret was verified live: authenticated
  GET to both endpoints returned HTTP 200 with all-zero aggregates
  (claimedJobs 0 / attemptedDeliveries 0; claimed 0 / succeeded 0), confirming the
  Vercel value matches and both executors run correctly against the v1 schema.
- Not done: no Production reminder acceptance run has been performed, and no
  schedule has been activated. Google Calendar OAuth values remain absent.
- Next: schedule a real Production reminder fixture, resume
  `watchflow-prod-reminders` for an owner-observed run, then decide activation.

## 2026-12-23 — WatchFlow v1 deployed to Production

- Merged `codex/part-18-production-operations` into `production` (49 commits, no
  conflicts) and pushed; merge commit 9409771. Pre-merge checks: ESLint clean,
  `tsc --noEmit` clean, 150 test files / 1260 tests passed. The local production
  build still cannot run, because Windows Application Control blocks the Next SWC
  binary; Vercel built it server-side in 2m and the deployment reports Ready.
- `vercel.json` on `production` carries no cron declarations; QStash remains the
  only scheduler trigger.
- Live smoke tests on https://watchflow-movies.vercel.app: `/`, `/auth/login`,
  `/auth/sign-up`, `/auth/forgot-password` and `/privacy` all returned 200;
  `/auth/sign-up` does not 404; `/dashboard` and `/settings` redirect to
  `/auth/login` when signed out.
- Scheduler auth verified live: POST to both
  `/api/internal/notifications/scheduled-reminders` and `/api/internal/calendar/sync`
  returns 401 with no bearer and with a wrong bearer.
- Client secret exposure check against the deployed bundles: 11 bundles, 703,812
  bytes scanned, zero hits for SUPABASE_SECRET_KEY, TMDB_READ_ACCESS_TOKEN,
  VAPID_PRIVATE_KEY, GOOGLE_CALENDAR_CLIENT_SECRET, CALENDAR_TOKEN_ENCRYPTION_KEY,
  WATCHFLOW_SCHEDULER_SECRET, service_role, sbp_ or sb_secret.
- Not done: the two QStash Production schedules are not created, so no scheduler is
  active and scheduled reminders do not yet fire in Production. The two Google
  Calendar OAuth values are still absent, so Calendar reports itself unconfigured.
- Next: create the reminder and calendar QStash Production schedules paused, then
  activate only after an owner-observed acceptance run.

## 2026-12-23 — Production database migrated to the v1 schema

- Applied: all 18 pending migrations to watchflow-production (pupzjbtjxtswslagxrbk)
  through the Supabase Management API, in version order, each checked before the
  next was sent. Ledger moved from 12/30 to 30/30, latest `202611020002`.
- Verified after: public tables 7 to 16; RLS enabled on all 16; zero tables without
  RLS; 31 RLS policies; storage bucket `watchflow-artwork` present and private; the
  new notification, push, scheduler and calendar tables all empty.
- Data intact: 2 auth users, 2 profiles, 10 lists, 165 user_movies, 165 movies,
  2 preferences. The one user_movies row newer than the Part 18 audit was created
  2026-11-26 through ordinary use and predates the backup; migrations insert none.
- Backup first: full logical pg_dump of schema and data taken 2026-11-27 and held
  outside the repository; 485,595 bytes, 44 tables, 44 COPY sections, terminator
  present. Supabase Free has no PITR, so this is the only restore point.
- Vercel Production variables: 6 added this session (the three VAPID values, the
  scheduler secret, and the calendar encryption key and version), generated fresh
  and never printed. GOOGLE_CALENDAR_CLIENT_ID and GOOGLE_CALENDAR_CLIENT_SECRET
  remain absent; both are validated lazily at runtime, so they do not block release.
- Preview isolation holds: the `watchflow` project has no Preview-scope variables.
- Not done: merge to `production`, Production deployment, Production smoke test, and
  the QStash Production schedules. Both QStash schedules are still paused.
- Next: owner approval to merge `codex/part-18-production-operations` into
  `production` and deploy, then smoke test before any scheduler is activated.

## 2026-11-14 — v1 UI/UX sweep fixes (uncommitted, not deployed)

- Duplicate footer on Settings: the root layout already renders `PublicFooter`.
  `app/(app)/settings/layout.tsx` also rendered `PublicInformationLinks`
  ("Help and policies"), so the same five links appeared twice. That block was removed.
- Settings overview showed the section nav and identical section cards. The nav now
  returns null on `/settings`, and the layout uses the two-column grid only when a nav
  is present (`lg:has-[>nav]`). The settings nav is 3 columns below `lg`, because
  5 columns split "Notifications" mid-word at 768 px.
- Recommendations empty state repeated its notice in a separate box; the box now
  only shows when recommendation sections exist. Settings overview copy no
  longer calls notifications "future delivery". The avatar/list artwork file
  picker button gets the same visible `file:bg-muted` pill as the CSV import picker.
- Public header action was always "Log in", even with a live session. Added
  `hasAuthenticatedSession()` beside `redirectAuthenticatedUser` in
  `lib/auth/server.ts` (no redirect; an auth outage reports signed out) and
  `components/public-header-auth-action.tsx`, streamed from the public layout
  inside `<Suspense>` with the signed-out link as the fallback. Cache Components
  requires that boundary, so the public pages stay prerendered and only the header
  action is dynamic. Both states share one class string, so the swap cannot shift
  the header. No client auth provider and no client-side session fetch.
- Live sweep of dev (public, 18 authenticated routes, 375/390/768/1440) found
  no other duplicate landmarks, unnamed controls or horizontal overflow. Tests:
  `lib/ux/ui-sweep.test.ts` and `lib/auth/server.test.ts`; full suite 150 files /
  1,260 tests, TypeScript, ESLint and diff check pass. All seven fixes verified
  live on watchflow-dev-ops, signed out and signed in, at 375/768/desktop.

## 2026-11-11 — A-to-Z QA audit P1/P2 fix: React 19 form auto-reset (uncommitted)

- Root cause: `<form action={useActionState action}>` makes React 19 call
  `form.reset()` after every action, success or error. The affected pages are
  not re-rendered with fresh props because revalidation is skipped
  (`movieDetails: false`) or deferred via `after()`. Selects and checkboxes
  therefore revert to their mount-time defaults while React state keeps the new
  values. A second unchanged save on the movie form then submitted the stale
  status with the hidden fields omitted, wiping the rating and rewatch (P1). Preferences
  displayed stale values after a successful save (P2).
- Fix: `lib/forms/non-resetting-submit.ts` dispatches the same `useActionState`
  action from `onSubmit` inside `startTransition`. Server actions, validation,
  pending states and markup are unchanged. Applied to the movie management,
  preferences, notification settings, profile and movie list-membership
  forms. Library selection workspace forms contain only hidden inputs and are
  unchanged. Trade-off: these five forms now require JavaScript to submit.
- Tests: `lib/forms/non-resetting-submit.test.ts` (13). Full suite 149 files /
  1,249 tests, TypeScript and ESLint passed. The production build could not run
  on this host because a Windows Application Control policy blocks Next's
  native SWC binary. There is no DOM test environment (no jsdom/testing-library),
  so the UI is verified live on dev after an approved deploy. Not committed.
- 2026-11-12 approved live verification: scratch copy = `git archive ec96ba7` +
  the 5 forms + `lib/forms/non-resetting-submit.ts`, without `vercel.json`, deployed
  to watchflow-dev-ops only by org/project ID (Vercel build READY, so the remote
  build passes). Live on dev, every form held its values 9 s after save, after
  a second unchanged save and after reload: movie Watched->Watch Next (rating
  9.5/rewatch/date preserved), Scheduled 21:00 Karachi = 16:00Z, invalid
  timezone error kept status and typed values, preferences, notification
  categories/lead, profile success and error paths, and list membership
  add/remove. All QA values restored, and the temporary list was deleted. Nothing was committed or
  pushed, and QStash, Production, Google and the `watchflow` project were untouched.

## 2026-11-10 — Read-only reminder preflight (halted)

- Hashim approved the read-only preflight only. GitHub gates false; dev reminder
  route 401/no-store, signup 200. QStash EU reminder schedule confirmed paused
  with unchanged config (GET, 2-57/5, retries 0, timeout 55000, redacted auth),
  last run Oct 5, zero reminder-URL messages in 15 days. Calendar still paused.
- New blocker: the watchflow-dev Supabase project is paused for inactivity
  (resumable until 15 Dec 2027); its host does not resolve. Reminders cannot be
  delivered until it is resumed with owner approval, regardless of QStash.
- Hashim then resumed the Supabase project. Aggregate read-only inventory: one
  skipped job, zero actionable jobs/deliveries, zero push subscriptions, zero
  users with push enabled, one user with reminders (lead 15) who has a Google
  connection; six users have no Google connection. The 11-04 example job and
  subscription are gone. The controlled test now needs an approved unconnected
  QA account with reminders/push enabled and a fresh subscription via the UI.
- Bearer/VAPID match not performed (owner check). No live state, schedule,
  Google or Production change by the agent; docs-only update.
- Vercel read-only inspection: real Production is project `watchflow`
  (watchflow-movies.vercel.app, branch `production`, Production backend; its
  vars also apply to Preview). Dev is `watchflow-dev-ops` (tracks this branch,
  watchflow-dev backend, deployed 4e66cf7, lacks v1 public pages). Dev vars are
  Production-scope only and lack all three VAPID variables; previews are SSO-
  protected. Prepared, unapproved path: add VAPID vars, then redeploy the
  watchflow-dev-ops production target at the same URL. See the reminder
  acceptance document.
- Owner confirmed watchflow-dev-ops is development. Local link targets only that
  project. watchflow-dev ledger includes all local migrations through 202611020002,
  and the reauth guard is live; nothing was reapplied. VAPID keys are generated by the owner with the
  installed web-push CLI. Pinned CLI deploy command is prepared but not run. The
  `watchflow` project is untouched.
- Owner saved the three VAPID variables. All nine reminder-path variables are present in
  watchflow-dev-ops Production scope (names checked, values not read). Dev
  deployment awaits explicit approval.
- Approved CLI deploy (vercel@65.4.0) was rejected before build because Hobby plan
  forbids the per-minute crons in vercel.json; nothing deployed. Proposed:
  deploy with a cron-free `--local-config` file; committed vercel.json unchanged.
- 2026-11-11: `--local-config` alone still failed with CLI 65.4.0 (root
  vercel.json is uploaded). Deployed an exact `git archive` of HEAD 80754b3 with
  vercel.json removed, pinned to watchflow-dev-ops by org/project ID. It is live at
  watchflow-dev-ops.vercel.app. Public checks pass (v1 pages 200, reminder
  route 401 no-store, CSP watchflow-dev). Two failed Error deployments remain.
  Real Production, QStash, Git and Google are untouched.
- QA verification (read-only, 19:14Z): exactly 1 eligible user, 1 subscription
  (theirs), no Google connection, Karachi profile, 1 pending job (reminder 19:10Z, movie
  19:25Z), 0 unrelated actionable jobs, 0 deliveries, QStash backlog 0, schedules
  Paused 2. The fixture's due time had already passed, so it must be rescheduled via
  the UI to a cron-aligned future time before the controlled run.
- Controlled run (owner-approved): resumed only the reminder schedule at ~19:22Z. At the 19:32Z
  tick QStash delivered automatically: job delivered/push_delivered, 1 delivery, 1
  notification. Bearer and VAPID are proven. A UI reschedule at 19:36:56Z created a new
  version before the 19:37 tick, so same-version second-tick idempotency is unproven.
  The schedule was re-paused (Active 0 / Paused 2). Calendar, Google and Production untouched.
- **Reminder release gate: PASS** (Hashim approved; the reschedule was his). Duplicate
  protection rests on the automated tests (focused suites 29/29). No further live run.
  BACKGROUND_EXECUTORS.md now documents the working git-archive dev deploy. QA
  cleanup is listed in the acceptance doc and awaits approval. Remaining before final
  web acceptance: cleanup approval, a commit/push decision for docs and the 4
  unpushed commits, and Hashim's final review. Production unchanged.
- QA cleanup was done by Hashim in the app and verified read-only. The test movie is
  unscheduled (job skipped/schedule_changed). The notification is kept and marked read
  (no delete path exists). Reminders are restored to off; push stays on to keep the 1
  subscription; lead and timezone are kept because their originals were uncertain. 0
  actionable jobs. Remaining: a commit/push decision and the final web review.

## 2026-11-04 — Read-only reminder release diagnosis and acceptance plan

- Hashim explicitly authorized inspection and plan preparation only and forbids
  resuming the reminder schedule or running acceptance before human approval.
  Do not reuse old calendar/operator scripts as reminder activation helpers.
- Live QStash EU console confirmed the exact reminder schedule remains paused,
  GET destination is the dedicated development reminder endpoint, cron is
  2-57/5 every hour in default UTC, provider retries are zero, timeout is 55,000
  ms and forwarded Authorization is redacted. Calendar also remains paused;
  the region has no active schedules. No secret value was revealed or copied.
- Read-only GitHub API confirmed the reminder workflow gate is false. It gates
  only GitHub's trigger, not QStash. No workflow or executor was dispatched.
  Unauthenticated development reminder GET returned 401/no-store; signup 200
  and its CSP confirm the known development backend. No privileged request ran.
- The live example matches Hashim's timestamps: scheduled 2026-11-04T01:53Z,
  timezone UTC, lead 15, due 01:38Z, pending and zero attempts. Matched owner
  preferences are reminders/push enabled and lead 15; one owner subscription
  exists and is unexpired by stored expiry. No endpoint/key/user ID was saved.
  Complete reminder grid has that pending job and one old skipped job; repeat
  fresh isolation checks before any future activation because the scan is global.
- Profile reads confirm UTC. At the clock observation 2026-11-03 20:51:34 UTC,
  the example was not yet due; its due time is 06:38 Karachi on 4 November.
  Existing source conversion and live stored subtraction agree. Valid profile
  timezone defaults new forms; changing it does not rewrite old movie instants
  or zones. No profile/preference/schedule was changed. Offline example proof
  and 75 tests across 10 relevant timezone/settings/reminder files passed.
- Existing deterministic notification identity, per-subscription ledger, row
  locks/leases, owner/schedule/future checks, bounded retries and no ambiguous
  resend are retained. Five-minute cadence can pick up a due reminder up to
  almost five minutes later. Push-service acceptance is not proof of OS display.
  No separate worker or calendar executor is required by this reminder path.
- docs/V1_REMINDER_RELEASE_ACCEPTANCE.md prepares one QA/movie fixture, future
  cron-aligned 15-minute reminder, two automatic ticks and exact idempotency /
  owner-isolation evidence, followed by approved re-pause and fixture-only
  cleanup. Deployed bearer/VAPID matching, effective live contracts and fresh
  backlog/in-flight/alternate-trigger isolation remain hard preconditions.
  SAFE TO RUN NOW is NO: human approval is pending and the test was not run.
- Only diagnosis/plan/checklist/handoff documents changed. No live application
  data, preferences, schedule state, Production, Google events, calendar executor,
  Android/device tests, commit, push or deployment changed. Prior public release
  checks are preserved; a fresh app build is unnecessary for docs-only work.

## 2026-11-04 — Approved public support contact

- Published Hashim's exact supplied public contact, hashim.ghub@gmail.com, as
  a shared Server Component mailto link in /privacy, /terms, /data-deletion,
  /about, /support and the global public footer. Settings already links to the
  Help & contact page. Information pages now show the 4 November update date.
- Changed only support-contact clauses and the necessary public/release content;
  approved policy substance, operator name and TMDB branding are unchanged.
  No SMTP/Brevo configuration, Auth sender behavior, environment file or provider
  setting was edited. No email was sent by the mailto browser assertions.
- Updated the release checklist/audit and future listing contact in the existing
  Android runbook, without starting Android work. Former pending-contact notices
  are resolved, including stale handoff status; historical checkpoints remain
  explicitly historical. No contact/company/address/domain was invented.
- Fresh production build passes 49/49 page generations, along with ESLint,
  direct TypeScript and the 487-artifact secret scan. The public-content test
  verifies the exact email/href in each page and footer and rejects unresolved
  notices. All 15 public-content/PWA/responsive cases passed with one worker and
  zero retries. Source/docs search and all five generated public pages confirm
  no unresolved support-contact notices remain. Diff hygiene passed.
- No repeat RLS/QA authentication, application data write, calendar/QStash action,
  Android/device test, commit, push, deployment or provider-console change.

## 2026-11-03 — Final web acceptance checkpoint (before contact publication)

- Accepted Hashim's successful read-only RLS rerun as owner-reported evidence:
  five passed, one intentionally excluded/skipped push-subscription write test,
  no authentication failure, calendar/QStash tests or destructive/write suite.
  This supersedes the earlier credential-setup blocker; no new authentication
  attempt or credential read is needed. No secret/environment values recorded.
- Re-reviewed /privacy, /terms, /data-deletion and /about. Public access,
  source-aligned data disclosures, deletion limitations and required TMDB
  wording/unmodified official logo are ready for final web acceptance. The
  support contact was still pending by explicit owner instruction at that time;
  its later publication on 2026-11-04 resolves that public-content blocker.
- Updated release checklist and audit evidence. Source/dependencies are unchanged
  since the successful final build, TypeScript, ESLint, secret scan and 15-case
  public browser sweep, so those passing results are retained without repeating
  completed checks. Docs-only diff hygiene is rechecked. Candidate is ready for
  Hashim's final web acceptance; Android stays deferred until separately approved.
- No application data mutation, QStash/calendar action, Android/device testing,
  commit, push, Production deployment or provider-console change was performed.

## 2026-11-03 — Web release cleanup and public information (earlier checkpoint)

- Exact CRLF cause: six raw SQL inputs in three migration-contract test files
  retained Windows CRLF while seven exact multiline assertions used LF.
  normalizeSourceNewlines changes only CRLF pairs to LF before existing
  lowercasing; all SQL signature/role/ownership/forbidden-operation assertions
  remain unchanged. Added LF/CRLF regression checks preserve indentation and
  reject altered grant operations, arguments and role lists. Focused 21/21 and
  full 1,236/1,236 checks across 148 files pass. No migration bytes changed.
- Reviewed all 16 npm moderate records: one minimatch root advisory propagated
  through ESLint/Next ESLint/TypeScript-ESLint, with two installed versions. All
  reported nodes are development-only; production audit has zero findings.
  Applied compatible eslintrc 3.3.7 and matching TypeScript-ESLint 8.72.1 updates.
  Upstream still uses the affected minimatch major ranges; no forced override,
  major upgrade or downgrade. Exact package/version/chain/exposure/fix matrix
  and residual build-tool DoS risk are in docs/WEB_RELEASE_AUDIT.md.
- Added public static Server Component routes /privacy, /terms, /support,
  /data-deletion and /about, shared public footer and Settings policy/help links.
  Disclosures reflect actual account/movie/review/schedule/artwork data, Google
  grants/event transport, push/browser metadata, cookies/theme, existing delivery
  providers, external trailer links and absence of an analytics/ad integration.
  No invented company/address/contact/domain, guaranteed delivery, fixed backup
  retention or Google event deletion as an account-deletion side effect.
- Operator name WatchFlow is supplied by Hashim. Public support was deliberately
  left pending rather than inventing an email or request form; Hashim supplied
  the approved contact on 2026-11-04. Deletion guidance
  explains browser self-service, recent login, exact confirmation and separate
  Google disconnect cleanup. No application data action was run for the content.
- /about includes TMDB's exact required notice and unmodified official logo,
  original colors/aspect ratio, subordinate to WatchFlow branding. Download hash
  matches its official asset filename; provenance is recorded in public/brand.
  No new external browser image host or tracking request was added.
- Expanded public production browser coverage: 15/15 passes, one worker/zero
  retries. All five new routes are public HTTP 200 and join the 13-viewport web
  matrix; existing PWA cache/offline/font/signup checks still pass. One initial
  Chrome teardown timeout passed on focused and subsequent full reruns with
  unchanged assertions/timeouts. Production build generates 49/49 pages; lint,
  direct TypeScript and the 487-artifact secret scan pass.
- The existing read-only RLS selection is blocked before assertions by Auth
  invalid_credentials. No push write case, calendar suite or scheduler/operator
  ran. Hashim will refresh ignored local QA credentials, not share them in chat;
  wait for explicit readiness before another login. Both users must already
  exist and be distinct confirmed development accounts. Key names/precedence
  and exact five-case read-only command are in docs/WEB_RELEASE_AUDIT.md; no
  actual credential/environment values are recorded. Duplicate QA declarations
  in the ignored test file must be refreshed/consolidated; last declaration wins.
- Release checklist now classifies remaining gates as READY, MANUAL ACTION,
  ANDROID PHASE or POST-V1. Series stays POST-V1. No Android/device testing,
  schema, live application data mutation, QStash/calendar operation, commit,
  push, Production deployment or provider-console setting changed.

## 2026-11-03 — Movies-only v1 release finalization (earlier pass)

- Working tree was clean on the requested branch before this pass. No Series,
  new product feature, schema/migration, live database, scheduler, Google,
  Production, GitHub push, commit or deployment action was performed. Owner
  confirms the recent features and development artwork migrations complete.
  Historical pending operator notes are not instructions to repeat them.
- Replaced next/font/google with next/font/local and checked in the unmodified
  Geist Latin variable WOFF2 (28,356 bytes), provenance/hash and public OFL
  license. Browser/build font delivery is same-origin and needs no Google fetch.
- Current npm audit exposed critical/high production dependency advisories.
  Updated Next and matching ESLint config to 16.4.4, direct/Next-overridden
  Sharp to 0.35.5 and Zod to 4.6.6. Compatible transitive updates include
  Vitest 4.1.12 and patched tooling; corrected brace-expansion/js-yaml overrides.
  Production audit now has zero findings. Full audit has 16 moderate development
  findings inherited from minimatch; no high/critical remain. No forced major
  override/downgrade was used. Explicit partialPrefetching false preserves the
  existing navigation behavior through the framework security update.
- Fixed auth proxy redirects dropping Supabase cookie updates: every cookie and
  option now reaches the redirect response. Two runtime unit tests cover it.
  Updated one stale source assertion to match approved list displayPosition;
  no list implementation, calendar test or migration was changed.
- Added npm run test:release with a dedicated public-only production profile,
  fresh loopback port 3101 server, one worker, zero retries and video off.
  Real Chrome verifies manifest/icons/headers, local font/no Google requests,
  worker control, static-only Cache Storage, protected logged-out redirects,
  generic offline fallback/recovery and signup HTTP 200. Thirteen existing
  responsive viewport cases cover 320–1920px. Release Quality CI now invokes
  this profile; no remote CI run is claimed. Initial browser setup lacked ffmpeg;
  disabling unnecessary video allowed all 14 cases to pass without installation.
- Final production build on Next 16.4.4 passed all 44 page generations, along
  with ESLint, direct TypeScript and the 435-artifact client-secret scan. The
  Windows sandbox denied Turbopack CSS-worker creation; the standard build
  passed outside the sandbox. Full unit/source suite: 1,225 passed, seven failed
  across 147 files (144 passed/three failed). Remaining failures are existing
  calendar SQL CRLF/LF string assertions; the suite is not claimed green.
- PWA source/runtime audit preserves network-only private documents and
  existing cache identity. Icons have correct dimensions; maskable artwork was
  visually inspected. Final static JS/CSS inventory: 59 assets / 1,619,606 raw
  bytes / 507,237 individually gzipped bytes; largest chunk 71,702 gzip bytes.
  These are whole-build sizes, not route transfers or production Core Web Vitals.
- Created the release checklist and official-source Android TWA/Bubblewrap
  runbook, including API 36, AAB/Play App Signing, real certificate asset links,
  account-dependent testing, privacy/deletion/Data safety and device review.
  No Android package ID, keystore, assetlinks endpoint, wrapper or store release
  was fabricated. Missing public privacy/deletion guidance/TMDB attribution,
  final deployed/mobile performance and production parity remain explicit gates.

## 2026-11-03 — Custom-list cover UX

- Removed the list-detail cover block and separate Edit thumbnail dialog/button.
  Covers remain on list cards; list detail focuses on list information/movies.
  Create/edit now share ListDetailsForm and ListCoverField. The cover section
  shows an optional state/current cover, local selected-image preview, prominent
  dark-theme upload/replace button and clear remove/undo. Controls wrap on small
  screens, with a visible sticky save/cancel footer and scrollable native dialog.
- Create saves an owned list first, then optionally uploads through mutateArtwork.
  A cover failure redirects to the created list with a safe retry notice; it does
  not invite duplicate creation or delete the list. Edit saves details then its
  optional cover change, reporting partial failure explicitly while staying open.
  Basic MIME/size checks happen before list writes; full decode/normalization,
  fresh artwork authentication, owner/list predicates, generated paths, CAS and
  Storage RLS remain in the existing secure flow. No new schema/policy change.
- Create/edit form saves revalidate list views and library membership labels
  immediately in the server action, so a saved cover appears in the response
  rather than waiting on deferred invalidation. No root-layout refresh is added.
- Name/description and the selected File are retained in client memory across
  validation responses so native form resets cannot lose retry bytes. Closing
  resets form state and revokes local preview URLs; no files are persisted client-side.
  Cover removal applies on Save; Cancel/Undo leave existing artwork intact.
- No migration, operator, live upload, QStash/calendar/Google/Production action,
  commit or push was performed. Existing corrective migration deployment remains
  a separate prerequisite; its application has not been reported in this chat.
  Acceptance notes and this task's file inventory are in docs/PRIVATE_ARTWORK_ACCEPTANCE.md.
- Validation: 652 tests across 80 relevant files and the isolated desktop/mobile
  browser fixture passed. TypeScript and ESLint passed. The build failed only
  fetching Geist from Google Fonts. Read-only checks against the existing dev
  server returned sign-up 200 and unauthenticated artwork 401; the human server
  was not stopped/restarted. No live upload, migration, commit or push occurred.

## 2026-11-03 — Artwork migration committed; read-only recovery prepared

- Latest checkpoint: --recover reported ARTWORK_POLICY_EXPRESSION_INVALID with
  recovery_read_only=true. No failed policy name or live expression was included.
  The Codex process still lacks the human terminal's database credentials.
  --inspect-policies is now a separate read-only metadata path using the same
  development identity/TLS/ledger guards, with no QStash token dependency. It
  prints only the six policy names/schema/table/commands/roles/permissive flags
  and USING/WITH CHECK definitions. Hashim supplied the resulting diagnosis:
  both INSERT policies bind the path extraction to l.name. This is a real
  authorization defect, not a harmless PostgreSQL deparser difference.
- Prepared 202611020002_fix_private_list_artwork_policies.sql, without editing
  the original migration. The new SECURITY INVOKER helper takes the object path
  explicitly and uses $1 even inside its EXISTS query, preventing column capture.
  It requires the existing strict namespace/UUID/WebP/owner helper, list-thumbnail
  namespace, an existing parsed list ID and auth.uid() ownership. Only two INSERT
  WITH CHECK expressions are altered; the private bucket, restrictive boundary,
  no-overwrite and owner SELECT/DELETE remain unchanged. A crafted list title
  cannot authorize arbitrary list IDs within the caller's namespace anymore.
- The validator requires the corrected helper/policies and verifies helper source
  against the pinned forward migration. It rejects the reported l.name binding.
  Recovery requires all repository migrations installed, including the correction;
  metadata-only inspection can read the known pending-correction state. Local-only runtime authorization cases
  are prepared in scripts/fixtures/private-artwork-correction.test.mjs; they do not
  install migrations and are disabled during Codex's offline checks.
- Correction validation: 29 offline operator/correction checks and 54 artwork
  unit tests passed, along with syntax, TypeScript, ESLint and git diff --check.
  The nine actual PostgreSQL authorization cases are prepared but not executed;
  their local-only suite was explicitly disabled. The original migration SHA
  remains unchanged. No migration, live policy, Production or scheduler mutation
  was performed. Applying the correction remains a separate human-approved step.
- Prepared scripts/apply-dev-list-artwork-policy-fix.mjs for the existing human
  credentialed PowerShell session. It reuses the original direct PG/TLS/development
  identity guards and verifies both migration hashes. The original must already
  be applied, the correction must be absent and the sole pending migration, and
  the known legacy policy defect/three original helpers must match exactly.
  Requires the separate exact typed policy-fix approval. Target/hash/ledger/state
  and paused stable schedule checks repeat after approval. Only the corrective
  SQL body and its one ledger row execute atomically; schema/policy/source, avatar
  read checks, existing data and stable paused schedules are checked before and
  after commit. The four unrelated policies and original helpers must remain
  identical. It never executes the original migration or any other pending file.
  --precheck-only is read-only and has no prompt. Operator not executed by Codex;
  see the artwork acceptance doc for the exact manual command.
- Corrective operator preparation validation: 41 offline operator/correction
  checks, syntax, TypeScript, ESLint and git diff --check passed. The local-only
  PostgreSQL runtime suite remained disabled. The production build again failed
  only fetching Geist from Google Fonts. Both migration SHA pins are unchanged;
  no live application, QStash/Google/Production mutation, commit or push occurred.

- Hashim reports the artwork migration committed successfully on development.
  The reported final failure is reached only after the original committed ledger,
  artwork metadata and existing-data fingerprint checks passed. No reapplication,
  repair, rollback or schedule modification is authorized.
- The old operator hashed complete QStash schedule objects. It retained no raw
  before/after snapshots or per-property differences, so the exact historical
  changed property and whether it was volatile cannot be reconstructed. Do not
  claim a specific timestamp/header/internal field caused the mismatch.
- scripts/apply-dev-private-artwork-migration.mjs --recover dispatches to a
  separate read-only path before approval or mutation code. It checks the exact
  development target/TLS/live fixture identity, ledger version/name exactly once
  and recorded pinned SQL body, both artwork fields, private bucket, six policy
  contracts, helper source/signatures/grants and ownership/reference guards.
  Read-only owner/anonymous helper checks and profile/list/member integrity are
  required. Two fresh read-only database snapshots must agree; no historical
  pre-migration fingerprint was persisted, so it is not fabricated from new data.
- Schedule comparisons now select only fixed ID/destination/GET/cron/retries/
  timeout/paused/labels. Calendar labels remain pinned. Hashim explicitly approved
  adopting the current reminder labels from a GET only after all other fixed
  reminder fields pass; the second read must retain that label baseline. Label
  order and opaque metadata are ignored. A stable mismatch reports only the
  schedule and field name, never values or headers. QStash access is GET-only.
- Recovery is prepared, not executed by Codex. No live database, Storage, QStash,
  Google, GitHub, Production, commit or push action occurred during this task.
  Its 25 offline operator tests and 20 artwork migration/path tests passed;
  syntax, TypeScript and ESLint passed. See docs/PRIVATE_ARTWORK_ACCEPTANCE.md
  for the exact recovery command.

## 2026-11-02 — Private profile pictures and list thumbnails (implementation history)

- Uses the new private watchflow-artwork bucket with separate avatar/list owner
  namespaces, generated immutable UUID filenames and normal authenticated SSR
  clients. Fresh getUser and owner/list predicates precede every mutation.
  Uploads are JPEG/PNG/WebP up to 2 MiB/20 MP, decoded/re-encoded as bounded,
  oriented metadata-free WebP by existing Sharp (now a direct pinned dependency).
- Shared avatar/image components cover profile, desktop sidebar and mobile
  drawer. List cards/detail use custom artwork or the existing collage fallback.
  The compact thumbnail editor is a detail dialog; no list-card form redesign.
  Gallery paths use one batch query; detail extends its existing owned query.
  Pre-migration list reads fall back safely so approved list features remain usable.
- One forward migration, 202611020001_private_profile_and_list_artwork.sql,
  adds only the list reference, avatar-reference trigger and scoped Storage
  bucket/functions/policies. RLS is required; restrictive guards prevent broader
  policies allowing cross-owner access or immutable-object overwrite. Normal
  image reads use authenticated same-origin GET, never public bucket URLs or
  repeated signed-URL generation. Cookie/private/no-store response boundaries
  and versioned names prevent stale/cross-session image reuse.
- Reference CAS updates handle concurrent tabs. Old-file cleanup occurs only
  after confirmed writes; uncertain responses keep possibly referenced objects
  intact. Stored-file cleanup warnings are explicit. Account deletion first
  cleans owned artwork in bounded batches, preserving the existing confirmation,
  recent-login and current-user checks; otherwise Storage ownership would block
  Supabase Auth deletion. No raw bytes/tokens/provider errors are logged.
- Migration is not applied and live Storage policy behavior is not claimed
  verified. Manual deployment/checklist: docs/PRIVATE_ARTWORK_ACCEPTANCE.md.
  Prior custom-list sort/bulk/password and completed Unit 2D work are preserved.
- Development deployment request: local branch, linked project name/ref and
  migration scope were checked; 20 migration/path tests passed. Deployment
  stopped before any remote database connection because this Codex shell lacks
  SUPABASE_DB_PASSWORD and SUPABASE_DB_CA_CERT_PATH. The required typed artwork
  migration approval has not been entered. Live ledger/conflict checks, apply
  and postchecks remain pending; no migration or artwork upload was attempted.
  The localhost smoke endpoint was unavailable during this deployment attempt.
- Prepared scripts/apply-dev-private-artwork-migration.mjs for the human's
  existing credentialed PowerShell session. Uses the existing pg/TLS development
  pooler pattern; credentials remain inherited and in memory. Requires exact
  typed artwork approval, the pinned migration as sole pending, no conflicts,
  known live development identity and unchanged paused schedule GET snapshots.
  Applies only that pinned SQL body plus its ledger entry in one transaction;
  schema/bucket/six-policy/RLS and existing-data/function fingerprints are checked
  before commit and re-read after commit. No CLI broad migration application,
  uploads, OAuth, executor, QStash writes or GitHub calls. Operator not executed;
  deployment and live acceptance remain pending. Its 16 offline tests, syntax,
  ESLint and TypeScript checks passed; the build again failed only fetching Geist
  from Google Fonts. See the artwork acceptance doc for the exact manual command.
- Relevant unit/static validation passed: 642 tests across 79 files (artwork, lists, auth, settings, library,
  notifications and Supabase request contracts). TypeScript and ESLint passed;
  the production build failed only fetching Geist from Google Fonts. Read-only
  localhost smoke checks returned 200 for /auth/sign-up and 401 for an unauthenticated
  private artwork request. The existing development server was left running and
  unchanged. No live Storage writes, migration application, commit or push occurred.

## 2026-11-02 — Custom-list sorting, bulk membership and password change (approved)

- Reused the existing private-list RPC, ownership/RLS, transaction/lock order,
  duplicate constraint and selection bounds. A single bounded owner-scoped
  metadata read orders the append batch by year/title/stable ID; existing list
  members keep their saved positions. No schema change or direct relationship
  mutation was added. Deleted/cross-user/missing selections remain fail-closed.
- Sort is local/display-only with five requested options; unknown years sort
  last and manual controls are disabled outside Manual. Returning to Manual
  restores saved ordering. Library's existing bulk selection opens an on-demand
  owned-list picker, uses the same batch action and reports added/skipped counts.
- Batch notification creation reads preferences once and inserts fixed trusted
  membership notifications together. Existing idempotency and best-effort push
  semantics remain. Added-list revalidation avoids the root-layout invalidation;
  manual movement refreshes the affected list. No general performance rewrite.
- Password change uses fresh auth.getUser, then Supabase email/password sign-in
  with that verified email in a memory-only verifier. It updates through the
  original SSR session, also supplying current_password. No session substitution,
  admin Auth API, password logging/persistence or editable browser identity is
  used. External-provider-only accounts show guidance. Minimum/match validation,
  pending/success/error states and safe reauthentication guidance are included.
- Manual acceptance/check inventory: docs/LISTS_AND_PASSWORD_ACCEPTANCE.md.
  No calendar/QStash/Google code, schedule, workflow, fixture or live setting was
  touched. No live password/list mutation was run from this task.
- Validation: 571 tests passed across 68 relevant list/auth/library/settings/
  notification files; TypeScript, ESLint and git diff --check passed. The guarded
  existing Supabase RLS integration invocation skipped (development prerequisites
  not enabled); no live fixtures were altered. Vitest used a workspace-local
  ignored temporary directory to avoid the Windows sandbox cache-rename error.
  Standard build failed fetching Geist from Google Fonts. A local Webpack dev
  smoke test returned HTTP 200 for /auth/sign-up after Turbopack's Windows CSS
  worker failed; no source/config workaround was introduced. Test servers were
  stopped. All six user-facing acceptance checks remain for Hashim to perform.

## 2026-10-30 Unit 2D — FIRST AUTOMATIC EXECUTION RECOVERY (PREPARED ONLY)

- The actual job execution already occurred; do not resume, invoke, requeue or
  reset anything. CLI --first-run now fails before environment/network access.
  --recover returns via a separate read-only function before mutation capabilities,
  prompts, timers or finally-pause logic are reached, even on errors.
- Exact per-state key-count equality caused the schema rejection mechanism. The
  decoder now requires known security/provenance fields and typed values while
  discarding extra opaque metadata. No actual additional real-calendar key names
  were supplied; the new metadata fixture is explicitly synthetic/representative.
  Known optional fields remain checked when present; headers/body values never
  leave normalized rows or establish trust. Canary-only guards remain intact.
- Recovery verifies exact successful job/connection/source, one synced owner-bound
  mapping and expected event, reviewed live function/security/claim predicates,
  current full inventories, paused calendar/reminder and false GitHub gates.
  Google uses memory-only refresh (no replacement token allowed) then only the
  exact primary-calendar event GET with repository-derived fixture validation.
- Retained logs GET is fixed to 2026-10-29T21:58:30Z through 22:00:30Z for the
  exact calendar schedule. Require one correlated CREATED -> ACTIVE -> DELIVERED
  message with exact destination/GET/labels and actual 2xx. First creation and
  attempt cutoffs are enforced; second occurrence at 22:04Z is excluded.
- No pre-run inventory file exists. Do not manufacture a baseline or claim an
  exhaustive deleted-history audit. Require current inventories, no unrelated
  activity timestamps since incident start and unchanged full snapshots across
  reads; report the explicit isolation scope and unavailable historical baseline.
  Missing/incomplete timestamps or retained logs fail closed without mutation.
- All 117 offline operator/decoder tests passed. Coverage includes successful
  recovery with every mutation/approval/timer hook forbidden, failure without a
  compensating pause, strict core fields with opaque optional metadata discarded,
  exact historical query bounds, second-trigger rejection, scoped inventory
  isolation and final snapshot races. Mocked Google transport verifies memory-only
  refresh followed by only the exact primary-event GET and token/buffer cleanup.
  Syntax, ESLint, TypeScript and whitespace checks passed; build failed fetching
  Geist from Google Fonts. Original canary evidence remains byte-identical. The
  new recovery command was not run live, and no fixture/provider state changed.

## 2026-10-30 Unit 2D — RETAINED-HISTORY STATUS SUPPLEMENT (HISTORICAL)

- The human recovered three retained canary rows read-only: CREATED, ACTIVE,
  DELIVERED; the DELIVERED row has responseStatus=200. Store only that reviewed
  safe fact and provenance in the separate canary-reviewed-status JSON fixture.
  Pin its exact schema/values, original evidence byte hash and correlation hash
  of the captured anonymous message alias, timeline, schedule and destination.
  The raw live message ID was anonymized in the original; retained-history
  correlation is the human's explicit review, not a reconstructed raw identity.
- The production evidence reader computes the actual original byte SHA-256,
  reads only the fixed supplement path, validates all pins and overlays only
  the sole normalized DELIVERED row in memory. No CLI/env success override,
  original-file edit or live-decoder relaxation is permitted. Missing/altered
  bindings fail closed. The original zero-placeholder fixture remains unchanged.
- The first automatic operator uses that same strict review gate, then the shared
  live decoder: exact calendar schedule/destination/GET/labels, one nonempty
  message ID, CREATED -> ACTIVE -> DELIVERED and actual 2xx. Unknown state/shape,
  wrong correlation or non-2xx fail closed. Existing fresh live fixture/gate
  prechecks, typed approval, bounded observation and safety pause remain required.
- All 107 offline operator/decoder tests passed, including supplementary status,
  byte/correlation binding, immutable parsed object and zero-I/O PASS review.
  No live canary/first execution/precheck, executor or provider call was run.
- The local --review-evidence command returned CANARY_EVIDENCE_REVIEW_PASS:
  three events, one message, automatic provenance/attempt/success true and decoder
  readiness true. Original evidence byte hash matched before and after. Syntax,
  ESLint, TypeScript and whitespace checks passed; production build failed only
  fetching Geist from Google Fonts. No real first execution or schedule action
  was performed. A fresh guarded precheck and typed human approval still apply.

## 2026-10-30 Unit 2D — INITIAL OFFLINE CANARY EVIDENCE REVIEW (HISTORICAL)

- Preserved the existing ignored canary evidence file byte-for-byte. Three rows
  correlate to one anonymous message: CREATED, ACTIVE, DELIVERED. The old parser
  rejected callerIp/host/path/duration before counting IDs, causing its zero
  count. Shared exact-field decoding now derives one message, pinned schedule,
  destination, GET, labels and timeline; ACTIVE proves an observed attempt.
- The old sanitizer replaced unhandled numeric fields, including responseStatus,
  with zero. The DELIVERED state survives, but an actual 2xx response does not.
  Strict review must fail EVIDENCE_RESPONSE_STATUS_REDACTED, missing
  sanitized_pages[1].events[0].responseStatus. Never substitute a synthetic 200
  or the unrelated public-asset GET status. No canary rerun is authorized.
- Added a shared decoder and captured-schema fixture, used by local evidence
  review, first-run reads and A2's events branch. Unknown fields/states,
  ambiguous correlation and unverified nonempty pagination fail closed; A2's
  legacy logs handling and mutation preconditions remain. Headers are never
  provenance or printed. Future sanitization preserves safe HTTP status values
  without changing the existing evidence.
- --review-evidence returns before environment/context, network, approval,
  timers, cleanup and writes. --first-run checks strict evidence readiness
  before context/network/approval and remains blocked by the lost status.
  Offline regressions include the captured historical failure, synthetic 2xx
  success, message deduplication, provenance, malformed rows and zero-I/O review.
  All 102 operator/decoder tests passed. Do not run the first real execution.
- Ran only the approved local --review-evidence command: it exited 1 with
  CANARY_EVIDENCE_REVIEW_FAIL / EVIDENCE_RESPONSE_STATUS_REDACTED, three captured
  events, one message, provenance/attempt true, successful delivery/readiness
  false and the exact missing status field above. Original evidence SHA-256 was
  unchanged before and after. Syntax, repository ESLint, TypeScript and whitespace
  checks passed. Production build failed fetching Geist from Google Fonts.

## 2026-10-29 Unit 2D — ISOLATED LOG CANARY (HISTORICAL PREPARATION)

- The human reported CANARY_STOP code=UNEXPECTED_FAILURE at precheck despite
  proven infrastructure. The old catch discarded native failure stages; that
  output cannot identify the original live exception. Only the canary's precheck
  and error handling were patched, with offline regressions. No live precheck,
  diagnostic request, canary, or real schedule action was run for this repair.
  The new context/capture/asset/lookup boundaries preserve safe codes across
  owner/reauth/A2-style classes and emit fixed sanitized fallback stages.
- The working reauthorization no-login target guard and environment loader
  replace the sync-enable guard's unnecessary QA-password/public-key dependency.
  Existing repository/source/scheduler-strength pins remain. The same direct
  PG snapshot, pooler/strict TLS/CA configuration and read-only transaction are
  reused; errors are classified before the shared generic catch loses them.
  QStash/GitHub GET failures retain their service/auth codes through allSettled.
  Missing credentials/CA files, TLS/auth failures, asset and lookup failures are
  explicit; no raw message/body/credential/path is logged. Custom CA remains
  optional when system trust works. No new credential or package was introduced.
- The exact --precheck-only success line remains required and returns before
  approval, timers, evidence writes, or mutations. Twenty-nine canary tests and
  90 total operator tests passed. Syntax, ESLint, TypeScript and whitespace checks
  passed; the build failed fetching Geist from Google Fonts. No live precheck or
  provider request was run for this repair. The real first execution remains blocked until
  nonempty canary evidence is captured and reviewed in a separately approved run.

- Added `scripts/part18-ops-unit2d-log-canary.mjs`, focused offline tests, and
  `docs/PART18_OPS_UNIT2D_LOG_CANARY.md`. The existing passive public icon path
  is excluded by the session proxy. Its dev deployment was verified with one
  requested unauthenticated GET (200, SVG MIME, matching content, no cookie).
  Asset/routing source pins and an unauthenticated runtime body check guard it.
- Only the dedicated canary ID may be created/paused/resumed/deleted. Its GET
  destination is the static icon; retries zero, 10-second timeout, three isolated
  labels, and no body/forwarded authentication/callback/credentials. The existing
  real schedules and gates have GET-only access. There are no application writes,
  Auth sign-ins, direct publishes, executor/claim calls, or Google Calendar writes.
- After exact typed approval, require canary absence, unchanged controlled
  fixture/global calendar inventories, no mapping/exact event, both real pauses,
  and false gates. Select a five-minute-ahead UTC annual occurrence, create and
  immediately pause, recheck, resume only the canary with adequate activation
  lead, and pause on its first event. A bounded watchdog/finally deletes the
  canary and verifies 404. Cleanup waits for in-flight activation requests and
  blocks later ones; no existing canary or prior evidence is overwritten.
- Actual runtime structures are reported without values, and redacted fixtures
  are saved exclusively in ignored local storage after cleanup. Message IDs are
  anonymized, timestamps shifted, and all header/body/response values removed.
  Unknown schema or pagination causes cleanup and failure, not guessed proof.
  Candidate provenance requires one exact scheduled message/destination/GET/
  time window and DELIVERED evidence. No real nonempty capture was fabricated.
  A2/first-run decoders remain unchanged and blocked pending actual live review.
- Twenty-one canary tests passed; 82 tests passed including the prior operator
  suites. Syntax, repository ESLint, TypeScript, and tracked/new-file whitespace
  checks passed. The build failed fetching Geist from Google Fonts. No live
  canary/precheck or application fixture mutation was performed. The actual live
  nonempty fixture and real decoder patch await the approved canary's capture;
  no fabricated live row or readiness claim was added.

## 2026-10-29 Unit 2D — FIRST AUTOMATIC EXECUTION (PREPARED, NOT READY)

- Added `scripts/part18-ops-unit2d-first-automatic.mjs`, its focused tests, and
  `docs/PART18_OPS_UNIT2D_FIRST_AUTOMATIC.md`. Only explicit --precheck-only and
  --first-run modes exist. The exact first-automatic typed approval is required
  before any external write. The script never signs in, invokes an executor,
  claims/finalizes a job, writes application data, changes a gate, resumes the
  reminder, or mutates Google Calendar. Existing target/TLS/credential guards
  are reused; no dependency, migration, or environment change was made.
- Every mutable precheck repeats after approval and at the resume boundary.
  UTC cron planning selects one occurrence with sufficient lead time, resumes
  only 75..10 seconds before it, and arms an independent pause cutoff 75 seconds
  after it (225 seconds before the next occurrence). Relevant DB/log activity,
  errors, interruption, and clock drift enter one shared pause path, also awaited
  in finally. Once approved, even a failed pre-resume boundary check triggers
  the safety pause. Wrong approval or pre-approval failure makes zero writes.
  Pause GET is checked even after a lost POST response; writes are never retried.
  A local timer cannot guarantee safety after machine/process/network loss.
- Repository-defined success is job `succeeded`, one legitimate attempt, cleared
  lease, and exact mapping `synced`. Full unrelated/cross-user/cleanup job rows
  and unrelated mappings must equal the complete baseline. Source, stable
  connection fields, and function/security contracts remain pinned. The source
  event payload comes from the pure repository builder; post-verification uses
  only exact primary event GET and checks title/times/timezone/private source
  identifiers/description/etag. No direct executor or provider write occurs.
- Readiness blocker: the actual nonempty QStash events row schema is unverified.
  The production reader accepts only the known empty envelope/cursor contract;
  nonempty rows cause immediate pause and sanitized allowlisted field-type
  reporting, then failure. Correct terminal DB/event state alone cannot prove
  automatic provenance. The internal normalized proof/success validators are
  tested using explicitly synthetic decoder injection; the production reader
  cannot currently emit that proof. Do not run live until this gap is reviewed
  and resolved. No raw values, secrets, headers, or message IDs are printed.
- Local evidence: 24 first-run tests passed; with prior sync/recovery regressions,
  61 tests passed. No live precheck, schedule action, execution, or provider call
  was performed in this task. The latest starting-state assertions are human-
  supplied evidence, not fresh reads by this preparation task. Syntax, repository
  ESLint, TypeScript, and tracked/new-file whitespace checks passed. The build
  failed fetching Geist from Google Fonts. Live readiness remains NO until the
  nonempty event decoder and automatic-delivery correlation are verified.

## 2026-10-29 Unit 2D — QA USER A SYNC RE-ENABLE (PREPARED ONLY)

- Added `scripts/part18-ops-unit2d-sync-reenable.mjs` and
  `docs/PART18_OPS_UNIT2D_SYNC_REENABLE.md`. Explicit `--precheck-only` checks
  application data read-only; `--reenable` requires the exact typed approval
  phrase. Both authenticate as QA User A; ordinary Auth session/sign-in metadata
  effects are distinct from the single application-data mutation. No command
  was run live during preparation.
- The only application-data write is the authenticated owner's
  `watchflow_set_calendar_sync_enabled({p_enabled:true})`. Its transport rejects
  direct table writes, any other RPC/payload, and a second armed request. The
  reviewed RPC updates only sync_enabled and ordinary updated_at; all other
  connection fields, subject, credential row, full controlled job, and global
  job-ID inventory are fingerprinted in memory and required unchanged.
- Fresh target/identity/fixture checks, strict successful Google refresh/exact
  event 404, acceptance-cron calendar pause, reminder pause, and both false
  GitHub gates repeat after the human prompt and before the RPC. There is no
  stale-grant exception for this checkpoint. The read-only PostgreSQL path is
  pinned to the existing development pooler with strict TLS and in-memory
  password. Live owner-RPC/claim/helper definitions, security/grants, and the
  sole connection timestamp trigger are checked against reviewed contracts.
- SELECT-only claimability verifies due time, attempt limit, connection state,
  owner, credential presence, scheduled source/version, and deterministic event
  identity. The actual claim RPC is never invoked, and no row locks/leases or
  job attempts are used. Sync=true makes the controlled job eligible; both
  scheduler holds and disabled GitHub gates must remain in force.
- Every RPC attempt, including lost responses, is followed by independent
  database, Google, and hold checks, then repeated database/hold reads. Errors
  report sanitized observations and fixed codes, never raw exceptions or
  secrets. No automatic retry, sync rollback, scheduler repair/resume, executor,
  workflow, OAuth, Google Calendar mutation, or Production operation is added.
- Local evidence: the new checkpoint suite passed 17 offline tests; with the
  unchanged A2 recovery suite, 37 tests passed. Live re-enable and live precheck
  remain unexecuted and require separate approval. Syntax, repository ESLint,
  TypeScript, and tracked/new-file whitespace checks passed. The production
  build failed fetching Geist from Google Fonts.

## 2026-10-29 Unit 2D — A2 READ-ONLY RECOVERY (OPERATOR-CONFIRMED COMPLETE)

- Subsequent human-reported live completion: SCRIPT_A2_RECOVERED_PASS,
  application_safe=true, both mutation-attempt flags false, and retained-query
  counters zero with paginationComplete=true. No incident bounds were retained;
  incident-window transport count remains UNKNOWN. This preparation task did
  not repeat that live recovery. The earlier preparation evidence below is
  historical; do not rerun normal A2 or resume either schedule.

- Added explicit `--postcheck-only` dispatch and offline recovery/parser tests.
  Normal A2 still requires holding cron before any replacement. Recovery uses
  owner-verified GET/HEAD-only admin reads without creating an Auth session;
  the existing read-only credential RPC and in-memory refresh path remain.
  It checks the already-applied acceptance schedule, paused holds, false gates,
  controlled fixture, credential stability, and exact primary event 404 twice.
- The operator confirmed the live response is an object with only `events: []`,
  without a body cursor or pagination header. This alternate array name caused
  the original failure. The parser accepts the exact empty envelope, retaining
  existing strict `logs`/cursor support. Unknown nonempty event rows, ambiguous
  envelopes, unknown alternate-envelope properties, invalid arrays/cursors,
  loops, and page limits fail closed. No event-row schema was invented.
  Empty pages without cursors terminate only the current query; retention
  cannot prove incident-window history. Recovery explicitly prints UNKNOWN
  incident transport count, independently of its retained-query counters.
  Pagination failures prevent recovered success while independent safety
  rechecks still run. Transport rows alone are not application-safety failures.
- See `docs/PART18_OPS_UNIT2D_A2_RECOVERY.md`. The prepared mode has not run live;
  its execution and resulting live acceptance remain for the human operator.
  The standalone live reads verified connected/sync=false, pending/zero-attempt/
  unleased upsert, no mapping/unrelated actionable work/actionable cleanup,
  successful approved refresh, and exact event 404. No secrets were printed.
  Reminder/gates/logs could not be independently read without operator tokens.
- Twenty offline recovery/parser tests passed, including the exact confirmed
  empty-events fixture through the production parser/query/recovery path and
  independent safety rechecks. No live recovery or normal A2 was executed.
  Operator-side live checks remain necessary before recovered acceptance.
  Syntax, repository ESLint, TypeScript, and whitespace checks passed. The build
  was attempted and failed fetching Geist from Google Fonts. The completed
  empty-events parser patch ran local/static tests only and changed no live state.

## 2026-10-29 Part 18J — SAME-SUBJECT GOOGLE REAUTHORIZATION CHECKPOINT (PREPARED ONLY)

- Added `scripts/part18j-google-reauth-checkpoint.mjs` and
  `docs/PART18J_GOOGLE_REAUTH_CHECKPOINT.md`. Modes are `--pre`,
  `--approve-manual-reauth`, and `--post`. No mode automates OAuth or changes
  remote data, scheduler configuration, sync state, or calendar events. Pre
  and approval modes create exclusively signed records in ignored local
  storage; postcheck has no file writes. Raw Google subject and encrypted
  credential material are never stored in those records or printed.
- Live assertions pin the development project and pooler, applied migration,
  exact deployed function body/security, reviewed OAuth source, and timestamp-
  only connection/credential triggers. The exact controlled connection/job,
  no mappings or additional connection jobs, no unrelated actionable work,
  paused holding schedules, and false GitHub gates are required. Subject
  equality uses a keyed exact-byte fingerprint. Full credential and envelope
  hashes must change after OAuth; stable connection fields, credential
  identity, the entire controlled job, global job inventory, and holds must
  remain unchanged.
- Manual approval requires the exact typed phrase specified in the runbook
  before printing the localhost URL. The human must use QA User A's verified
  browser session, choose Reconnect account and the same Google account, and
  leave sync disabled. Normal OAuth creates/consumes its owner-bound state and
  may replace only the credential and legitimate reconnection metadata.
- The human approved removal of the expired-grant circular gate. Only `--pre`
  accepts the exact safe refresh classification `invalid_grant`, recording
  `EXPECTED_STALE_GOOGLE_GRANT` in the signed baseline and PRE_REAUTH_PASS
  output without making an event GET. Successful pre-refresh still requires
  the exact event 404, and every other failure is rejected. All non-provider
  guards and final state comparisons remain mandatory. Approval mode records
  the exact typed boundary and rechecks baseline/state/holds without Google
  requests. Postcheck still requires a changed credential, identical subject
  and controlled state, successful fresh refresh, and the exact event 404;
  `invalid_grant` is never accepted post-reauth. Tokens remain in memory and
  replacement refresh tokens remain rejected. A stale baseline does not
  claim pre-event absence. GET-only evidence cannot audit transient actions
  by other actors and remains scoped to the pinned flow and fixture.
- The updated focused checkpoint suite passed 49 offline tests, along with
  ESLint, TypeScript, syntax, and diff checks. The
  production build failed fetching Geist from Google Fonts. No live precheck,
  reauthorization, token refresh, migration, fixture mutation, QStash/GitHub
  change, executor invocation, A1/A2 run, or Production access occurred here.

## 2026-10-29 Part 18J — LINKED MIGRATION APPLICATION (HISTORICAL PREPARATION)

- The operator reported a pending remote migration and a fresh passing precheck
  after the failed apply attempt. The reported old function fingerprint is now
  pinned by the script. These are operator-provided live observations; this
  update did not repeat the live precheck or apply a migration.
- Application now uses `migration up --linked`. The existing branch, dev URL,
  project link, migration hash, controlled fixture, paused schedules, and
  disabled scheduler gates remain required. Target/hash/link guards and the
  sole-pending ledger check repeat immediately before application. No
  `--include-all`, password argument, link operation, or ledger-parser change
  was introduced. Installed CLI 2.121.0 help lists both `--linked` and
  `--project-ref`, so an unsupported flag is not a confirmed prior root cause.
- Failed application or postchecks trigger independent ledger and function
  fingerprint observations. Only pending-plus-old-fingerprint is classified
  unchanged; applied-plus-changed-fingerprint is classified applied with failed
  postchecks. Other states remain ambiguous. Output contains fixed safe CLI
  classifications, exit status, and command-started evidence, without stderr.
  Recovery inspection cannot authorize application and retains identity and
  function security checks. Normal postchecks still require the new contract,
  unchanged controlled fixture, scheduler holds, and then the guarded suite.
- The surviving local rollback snapshot matches the reported old fingerprint.
  A retry reuses it only if it matches the pre-apply definition exactly; it
  cannot overwrite a mismatched snapshot. This update preserved the snapshot.
- Local operator tests, syntax, ESLint, TypeScript, diff checks, and the ledger
  fixture passed. The build failed fetching Geist from Google Fonts. No live
  migration, OAuth, A1/A2, QStash, GitHub, or Production change was performed.

## 2026-10-28 Part 18J — LINKED FUNCTION METADATA PRECHECK

- The credentialed operator reported another generic metadata-read failure.
  The pinned session-pooler host, port 5432, database, and project-qualified
  username match the existing link and Supabase's documented format. Repository
  review found an invalid `pg_catalog.coalesce` call in the metadata SELECT and
  a base64 parser incompatible with PostgreSQL's wrapped output. The query now
  uses SQL `coalesce` and returns a typed JSON result directly through `pg`.
  Transport/query failures emit only fixed safe classifications and allowlisted
  SQLSTATE codes. TLS certificate/hostname verification remains mandatory;
  `SUPABASE_DB_CA_CERT_PATH` optionally supplies a trusted CA file. Password
  bytes are preserved in memory, and both exact empty search-path encodings
  are accepted while nonempty paths remain rejected. The read-only transaction,
  target/fixture/function gates, and migration ledger code remain intact.
  Twenty-one offline tests of the actual operator helpers, syntax, ESLint,
  TypeScript, diff checks, and the ledger fixture passed. The build failed at
  the existing Google Fonts fetch. No live precheck or live mutation ran;
  the actual live failure stage remains unconfirmed until the operator retries.
- The operator environment has no `psql`. Neither `package.json`, the lockfile,
  nor installed modules contained a direct PostgreSQL client, so `pg@8.23.1`
  was added as the necessary direct client. The metadata path now connects to
  the pinned watchflow-dev session pooler with explicit connection fields and
  TLS certificate verification, using `SUPABASE_DB_PASSWORD` only in memory.
  It runs the fixed metadata SELECT inside `BEGIN READ ONLY` and rolls back.
  Link, pooler, live QA fixture, function signature, security, and fingerprint
  checks remain. The migration ledger parser is unchanged. Local syntax,
  ESLint, TypeScript, diff, ledger fixture, and ten metadata helper checks
  passed. The build again failed fetching Geist from Google Fonts. No live
  precheck or mutation was performed during this update.
- An earlier metadata query used local PostgreSQL `psql` over the existing
  passwordless, pinned watchflow-dev session-pooler address. Its password is
  supplied only as `PGPASSWORD` in the child environment. The script checks
  the two linked-project markers, pooler host/port/user/database, and live QA
  connection/job identity before accepting function metadata. The migration
  ledger parser is unchanged. Local syntax, ESLint, TypeScript, diff, ledger
  fixture, and direct metadata parser checks passed. This transport change was
  not exercised against the live database in the Codex shell; no migration or
  other live mutation occurred. The production build was attempted and failed
  while fetching Geist from Google Fonts.
- The earlier Part 18J operator queried function metadata through Supabase CLI
  2.121.0 `db query --linked --output-format json`, after checking both local
  linked-project markers against the exact watchflow-dev ref. It supplies the
  database password only through the child-process environment and retains
  live QA connection/job identity and function security assertions. CLI help
  describes `--linked` as a Management API path; the previously observed scoped
  token 401 may still block the metadata query in an operator environment.
- Local syntax, ESLint, TypeScript, diff checks, and five metadata parser cases
  passed. The production build failed while fetching Geist from Google Fonts.
  The approved read-only `--precheck-only` command was run in this Codex shell
  and stopped with `MISSING_SUPABASE_DB_PASSWORD`; that variable is absent from
  this shell's process, user, and machine environments. No migration, OAuth,
  QStash, GitHub, Google Calendar, or Production mutation was performed. A
  precheck in the separately configured operator environment remains necessary.

## 2026-10-16 Part 18J — DEVELOPMENT MIGRATION OPERATOR (PREPARED ONLY)

- Added `scripts/part18j-apply-dev-reauth-migration.mjs` and
  `docs/PART18J_DEV_MIGRATION_CHECKPOINT.md`. The operator pins watchflow-dev,
  the exact migration hash, the required old function security metadata, QA
  fixture, paused QStash schedules, and disabled GitHub gates. It requires a
  typed approval and repeats mutable checks before applying the sole pending
  local migration. It prepares an ignored local snapshot of the old function
  definition for a separately approved forward rollback migration.
- The operator and migration were **not run**. No live database, Google, QStash,
  GitHub, or Production state was changed during this preparation. The guarded
  integration tests remain unrun against the live development project.
- The operator now supports an explicit `SUPABASE_CLI_PATH` for the separately
  installed Windows CLI 2.121.0 and a `--precheck-only` mode. CLI help confirmed
  `migration up --project-ref`; the application path pins that flag to the dev
  project. Precheck mode exits before snapshot creation, approval, migration,
  and tests. The live precheck was not run during this update.
- The CLI migration-list parser now accepts exact single-backtick wrappers on
  migration cells, including an empty backtick pair for the pending Part 18J
  Remote cell. The corrected sanitized CLI 2.121.0 table fixture and local
  malformed-output cases passed. This parser repair did not rerun the live
  precheck or apply the migration.
- A later operator-run live `--precheck-only` still stopped at the migration
  ledger with a generic invalid-output code. The ledger parser and validation
  now emit sanitized assertion-specific reason codes, and the offline
  `--ledger-fixture-test` mode uses the same validation path without loading
  credentials or making network calls. This diagnostic update did not run a
  live precheck or apply the migration.
- A subsequent operator-run live precheck stopped at
  `LEDGER_REMOTE_VERSION_INVALID row_index=27`. The Remote cell is nonblank and
  does not match the numeric version pattern after normalization, but its exact
  character/layout cause has not yet been observed. A targeted sanitized
  diagnostic for rows 26–28 now reports only presence, wrapper type, lengths,
  numeric-match flags, and unexpected Remote Unicode code point numbers. It
  does not print migration values. This update did not run a live precheck.
- The next read-only diagnostic identified the exact row-27 cause: CLI 2.121.0
  rendered the pending Remote value as a single ASCII space inside backticks.
  The ledger parser now trims only ordinary ASCII spaces inside an exact
  backtick pair before validating the cell. The fixture uses that observed
  shape, and six offline regression cases pass. No live precheck or migration
  application occurred during this repair.

## 2026-10-16 Part 18J — SAME-SUBJECT GOOGLE REAUTHORIZATION REPAIR (UNAPPLIED)

- Prepared forward migration
  `202610160001_part_18j_same_subject_reauth.sql` for the service-role-only
  `watchflow_upsert_google_calendar_connection` function. For an existing
  `connected` Google connection, a null, empty, or different returned subject
  now raises before any connection or credential write; the same subject keeps
  the connection ID, status, and exact `sync_enabled` value while refreshing OAuth metadata and
  the encrypted credential. A null or empty subject also fails at first connect
  or reconnect; valid-subject behavior is preserved. `disconnect_pending` now
  uses a null-safe same-subject comparison while retaining its cleanup reset.
  The connected path contains no calendar-job or mapping mutation.
- Added a guarded disposable-user integration suite covering first connection,
  both connected sync states, different-subject rejection, reconnect recovery,
  disconnect-pending cleanup, null-subject rejection with credential/work
  preservation, and exact pending-upsert preservation. The suite is skipped
  without an explicit development-only integration gate. No live
  migration, OAuth reauthorization, or QA fixture change was performed.
- A read-only watchflow-dev `pg_catalog` query found one deployed function with
  the expected eight argument types/order, `uuid` return, `SECURITY DEFINER`,
  empty `search_path`, execute allowed only to `service_role`, and no overload.
  No remote function body was replaced or applied.
- Local TypeScript and ESLint checks passed. The new integration suite loaded
  with its gate disabled and all nine tests skipped. Existing OAuth route tests
  passed; one unrelated old migration text test failed on its LF assertion
  against a CRLF file. Production build could not fetch Geist from Google Fonts
  in this environment. Apply/review the forward migration in development and
  run the guarded integration suite before considering QA User A reauthorization.

## 2026-10-06 Part 18 Production Operations Unit 2D — CALENDAR FIXTURE CHECKPOINT

- The explicit fixture/read approval was received after the read-only preflight.
  The target remained pinned to watchflow-dev ref
  `ckwadpmvxieekjlsfcks`; both GitHub scheduler variables remained exactly
  `false`; no scheduler endpoint was invoked.
- QA User A connection `e652e5c8-f08c-4736-88d8-073bce772ccc` remained the
  sole Google connection: provider calendar `primary`, status `connected`, sync
  enabled, one matching encrypted credential, and no stored authorization
  error. Its captured pre-execution state has null last-success/error fields
  and `updated_at=2026-10-03T22:36:17.509838Z`. QA User A reminder preferences
  were not changed: reminders disabled, 60-minute offset, push disabled.
- Before fixture creation, actionable reminder and calendar queues both equaled
  zero. QA A/B isolation and authenticated credential denial remained intact.
- Controlled fixture manifest:
  - title `Part 18 Ops Unit 2D Calendar 50ecacb3`
  - shared movie ID `372`; TMDB ID `1957895521`
  - user-movie ID `9152882e-291a-47a2-b964-c1a4a6dd9630`
  - connection ID `e652e5c8-f08c-4736-88d8-073bce772ccc`
  - scheduled instant `2026-10-13T19:32:00.000Z`
  - timezone `Asia/Karachi`; runtime `113` minutes
  - source key `589038a338f409210b819e6a7e0e871c`
  - source version `8ca7b4e9cabaac13bdda45d0089f3169`
  - calendar job ID `b9eb8a77-0723-675b-3f2b-8503a0781ab8`
  - deterministic Google event ID `a2ab6758f9fedbb0344d416ac00f2ca7d`
  - generated reminder notification boundary
    `c988dc8e-5503-94dd-7532-de28055ca1bc`
- Scheduling generated one reminder job, which was removed immediately by the
  exact user-movie boundary before any scheduler activation. Post-fixture state
  is zero actionable reminder jobs, exactly one pending/unleased calendar
  upsert with zero attempts, and zero exact mapping rows. QA User B cannot read
  the exact job or mapping.
- A credential-preserving token exchange returned no replacement refresh token.
  One exact-ID `GET` to `primary` returned HTTP `404`, proving the deterministic
  provider event does not exist. No Calendar collection listing, event create,
  update, delete, executor invocation, or other Google mutation occurred.
- QStash EU still shows `Active 0` / `Paused 1`; its sole paused row is the
  reminder executor. US remains empty. No calendar schedule was created.
- Proposed calendar schedule remains ID
  `watchflow-dev-part18-ops-unit2d-calendar`, destination
  `https://watchflow-dev-ops.vercel.app/api/internal/calendar/sync`, `GET`, UTC
  cron `4-59/5 * * * *`, retries `0`, timeout `55s`, the existing development
  bearer in `Authorization`, redaction `header[Authorization]`, and labels
  `watchflow-dev,part18-ops-unit2d,calendar`.
- At `2026-10-05T19:33:05Z`, the next eligible UTC windows were `19:34`,
  `19:39`, `19:44`, `19:49`, and `19:54`. Recalculate immediately before
  activation because no calendar schedule exists yet.
- Cleanup must pause the calendar schedule first, remove only provider event
  `a2ab6758f9fedbb0344d416ac00f2ca7d`, its exact source mapping and job, exact
  reminder job/delivery/notification boundary, user-movie
  `9152882e-291a-47a2-b964-c1a4a6dd9630`, and movie `372`; then restore the
  captured connection metadata/preferences if execution changed them. Verify
  both actionable queues return to zero and unrelated QA A/B data is unchanged.
- Do not create or activate the calendar schedule without the exact phrase
  `APPROVED FOR PART 18 OPS UNIT 2D CONTROLLED QSTASH CALENDAR EXECUTION`.

## 2026-10-06 Part 18 Production Operations Unit 2D — CALENDAR READ-ONLY PREFLIGHT

- Repository preflight remained on `codex/part-18-production-operations` at
  `cb008ba`; the only existing worktree change was this context file carrying
  the prior reminder acceptance evidence. Both GitHub scheduler repository
  variables remain exactly `false`.
- The Supabase URL, linked project, and E2E guard all resolved exclusively to
  watchflow-dev ref `ckwadpmvxieekjlsfcks`.
- QA User A owns exactly one Google connection,
  `e652e5c8-f08c-4736-88d8-073bce772ccc`: provider calendar `primary`, status
  `connected`, sync enabled, no stored authorization error, and exactly one
  matching encrypted credential. Authenticated QA clients remain unable to
  read credential storage.
- QA User A and QA User B are distinct. Each sees only owner-scoped connection
  metadata, and QA User B cannot read QA User A's exact connection.
- Before any fixture mutation, actionable reminder jobs and actionable
  calendar jobs both equal zero.
- Direct QStash console inspection found EU `Active 0` / `Paused 1`, with the
  sole paused row targeting the reminder executor. US contains `Active 0` /
  `Paused 0`. Therefore no calendar QStash schedule exists in either region
  and the reminder schedule remains paused.
- The guarded fixture command was rejected before launch by the execution
  safety gate, which requires fresh explicit approval for the watchflow-dev
  fixture mutation and the read-only exact-provider-event check. No fixture,
  mapping, job, notification, schedule, endpoint invocation, access-token
  exchange, Calendar API request, or Google mutation occurred. Resume from
  this zero-work baseline only after that explicit approval; then record the
  deterministic manifest and stop again before creating the QStash calendar
  schedule.

## 2026-10-05 Part 18 Production Operations Unit 2D — REMINDER ACCEPTANCE PASS

- The exact QStash schedule was resumed at `2026-10-05T18:41:40Z` after the
  pinned watchflow-dev fixture was reconfirmed pending, future-scheduled, and
  isolated from calendar work. No manual endpoint request or workflow dispatch
  was used as execution evidence.
- First cron delivery message
  `msg_26hZCxZCuWyyTWPmSVBrNB882AMhRs83L41bpkoivJ2StfZa7hGXoW1HifdFGXK`
  was created at `2026-10-05T18:42:00Z` and delivered at `18:42:03Z` in three
  seconds. QStash recorded `GET`, schedule ID
  `watchflow-dev-part18-ops-unit2d-reminders`, timeout `55000`, redacted
  `Authorization`, expected labels, and HTTP `200`.
- The exact job finalized at `2026-10-05T18:42:03.481745Z` as `delivered` with
  `in_app_only_push_disabled`; notification
  `c3012a12-6c27-0cd9-48d3-65722f769c5d` was created once at the same instant.
  Push was intentionally disabled, so no per-subscription delivery-ledger row
  existed.
- Second cron delivery message
  `msg_26hZCxZCuWyyTWPmSVBrNCtiJEafd9tea25LQbbj8id9JJ1aKWAoAGJb1TiRChw`
  was created at `2026-10-05T18:47:00Z` and delivered at `18:47:02Z` in one
  second with the same schedule/method/timeout/redaction evidence and HTTP
  `200`.
- Dedicated Vercel runtime logs for both automatic GETs returned the exact
  aggregate response `{claimedJobs:0, attemptedDeliveries:0, delivered:0,
  retryable:0, failed:0}`. This is expected for the push-disabled in-app path:
  the claim RPC creates/finalizes the durable notification internally and
  returns no push-delivery claim rows to the TypeScript aggregation layer.
  Database proof showed one notification, zero ledger rows, unchanged original
  completion/creation timestamps, zero duplicate job mutation, and zero
  calendar work after the second run.
- The QStash reminder schedule was paused immediately after the second run and
  showed `Active 0` / `Paused 1`. No calendar QStash schedule exists.
- Exact cleanup removed relationship/reminder job
  `215857f9-8534-4aab-954e-de07c9ce2fb4`, notification
  `c3012a12-6c27-0cd9-48d3-65722f769c5d`, movie `371`, and any exact delivery
  or calendar scope. Every controlled count returned zero; no deletion-triggered
  calendar row appeared. QA User B preferences were restored to reminders
  disabled, 60-minute offset, and push disabled. Both actionable queues are
  zero, no Google API call occurred, and Production was untouched.

## 2026-10-05 Part 18 Production Operations Unit 2D — REMINDER FIXTURE CHECKPOINT

- QStash remained paused throughout preparation. Direct console inspection
  confirmed the exact destination, `GET`, UTC cron `2-57/5 * * * *`, zero
  retries, deterministic schedule ID, redacted forwarded `Authorization`, and
  `Active 0` / `Paused 1`. The operator's stored-configuration audit confirmed
  the timeout as `55000 ms`; the dashboard editor does not render that stored
  timeout field. EU contains only this paused reminder schedule and US contains
  no schedules, so no calendar schedule exists.
- The guarded database target remained exact watchflow-dev ref
  `ckwadpmvxieekjlsfcks`. Both actionable queues were empty before fixture
  creation. QA User B was selected to keep QA User A's connected Google account
  outside the reminder-only acceptance.
- Fixture title `Part 18 Ops Unit 2D Reminder 5b71d961`, TMDB ID `1977918931`,
  shared movie ID `371`, relationship/reminder job ID
  `215857f9-8534-4aab-954e-de07c9ce2fb4`, schedule key
  `215857f9-8534-4aab-954e-de07c9ce2fb4:1791297211197000:UTC:1440`, and
  deterministic notification ID `c3012a12-6c27-0cd9-48d3-65722f769c5d`
  are exact cleanup boundaries.
- The movie is scheduled for `2026-10-06T14:33:31.197Z` in UTC with a
  1,440-minute reminder offset; the pending job is already due, available, and
  has zero attempts. QA User B's original reminder settings were disabled with
  a 60-minute offset and push disabled; controlled settings are enabled with a
  1,440-minute offset and push remains disabled.
- Scheduling generated calendar job
  `d580a35a-d15c-5f5f-c41c-c9edbcd2e85b`; it was removed by exact owner/movie
  scope before any executor activation. There are zero actionable calendar
  jobs, zero pre-delivery notifications, and zero reminder delivery-ledger rows.
- Do not resume the reminder schedule without an explicit execution approval.
  Cleanup must delete only the exact notification/delivery/job/relationship/
  movie scope above and restore QA User B's captured reminder settings.

## 2026-10-05 Part 18 Production Operations Unit 2D — REMINDER ACCEPTANCE CONFIGURATION BLOCKED

- Repository preflight passed on `codex/part-18-production-operations` at
  `cb008ba`; the working tree was clean before this documentation update.
- Read-only guarded database inspection verified the exact development project
  ref `ckwadpmvxieekjlsfcks` and found zero due/actionable scheduled reminder
  jobs and zero due/actionable calendar sync jobs.
- Repository variables remained fail-closed:
  `WATCHFLOW_DEV_REMINDER_SCHEDULER_ENABLED=false` and
  `WATCHFLOW_DEV_CALENDAR_SCHEDULER_ENABLED=false`.
- After operator sign-in, QStash EU contained exactly one active schedule and
  QStash US contained none. The exact schedule ID was
  `watchflow-dev-part18-ops-unit2d-reminders`; destination, `GET`, default UTC
  cron `2-57/5 * * * *`, zero retries, and the redacted forwarded
  `Authorization` value matched the design. No calendar schedule existed.
- The schedule editor did not contain `Upstash-Timeout`; therefore the required
  `55s` timeout was not configured. The schedule was paused immediately and
  QStash then showed `Active 0` and `Paused 1`. Editing was not attempted
  because redacted schedules require the original bearer value to be supplied
  again, and re-saving the displayed hash would corrupt delivery auth.
- Acceptance failed closed before changing preferences or creating any movie,
  relationship, reminder job, notification, delivery ledger, calendar job, or
  Google event. No endpoint was invoked manually and Production was untouched.
- Resume only after the operator safely replaces or updates the paused schedule
  with `Upstash-Timeout: 55s`, re-supplies the original development-only
  scheduler bearer, preserves header redaction, and confirms the corrected
  schedule remains paused for a fresh configuration audit.

## 2026-10-05 Part 18 Production Operations Unit 2D — QSTASH DESIGN CHECKPOINT

- Current QStash contracts support two independent URL schedules, UTC cron by
  default, destination method `GET`, forwarded custom headers, explicit zero
  retries, bounded per-request timeout, deterministic schedule IDs, labels,
  pause/resume/delete operations, and delivery logs filtered by schedule ID or
  label. New schedules can take up to 60 seconds to load on an active node.
- The QStash management token authenticates only QStash control-plane calls.
  The existing development-only `WATCHFLOW_SCHEDULER_SECRET` is separately
  stored in each schedule as the forwarded destination `Authorization` bearer;
  the QStash token is never delivered to WatchFlow.
- Request headers must use QStash one-way redaction so the forwarded bearer is
  unavailable in the console, schedule get/list responses, logs, and DLQ while
  its original value remains deliverable. Schedules carry no body, callback,
  Supabase, Google, VAPID, encryption, or QA credential.
- Proposed acceptance schedules preserve the existing staggered UTC crons:
  reminder `2-57/5 * * * *`, calendar `4-59/5 * * * *`; method `GET`, retries
  `0`, timeout `55s`, and fixed watchflow-dev destinations. Existing database
  leases and deterministic identities remain the authoritative concurrency and
  duplicate defenses.
- Pause both schedules first at the end or on any anomaly, wait for already
  created messages to reach a terminal state, then delete each exact schedule.
  Deleting a schedule stops future message creation but does not cancel messages
  already produced by it.
- No application code, authentication, migration, deployment, fixture, Google
  request, scheduler, QStash credential, or Production configuration was
  created or changed. Human setup and a new exact-fixture checkpoint remain
  required before controlled execution.

## 2026-10-05 Part 18 Production Operations Unit 2C — SCHEDULE DELIVERY AUDIT

- Both workflow files are byte-equivalent after line-ending normalization to
  the current `master` blobs at commit
  `49a3778d1f288f993084821f6e53814227ee676a`. GitHub registers both workflows
  as `active`; actual `schedule` runs prove their YAML and cron blocks parse.
- Repository Actions are enabled with all actions allowed. The repository is
  active, private, and uses `master` as its default branch. Neither workflow is
  manually or policy-disabled.
- The reminder cron remains `2-57/5 * * * *`; calendar remains
  `4-59/5 * * * *`. Both current repository gates remain exactly `false`.
- GitHub eventually emitted eight `schedule` runs for each workflow. Every one
  completed as `skipped` with a zero-step skipped job because the corresponding
  gate was false when the delayed run evaluated its job-level condition. This
  is distinct from an executor or endpoint failure.
- The first reminder schedule run was `37165926090` at
  `2026-10-04T00:45:34Z`, about 91 minutes after the controlled gate was
  disabled at `2026-10-03T23:14:08Z`. The first calendar schedule run was
  `37165975772` at `2026-10-04T00:46:33Z`. Later events arrived only at sparse,
  multi-hour intervals rather than the declared five-minute cadence.
- Environment selection, empty workflow permissions, non-cancelling
  concurrency, and the job-level gate cannot prevent GitHub from creating a
  workflow run. The run/job evidence proves the gate only skips the job after
  event creation. Manual dispatch success separately proves that the
  environment and endpoint path work when the job runs.
- Root-cause classification: external GitHub Actions scheduled-event delivery
  is too delayed and lossy for deterministic Unit 2C automatic acceptance; no
  workflow syntax, registration, repository-policy, application, or endpoint
  defect was found. A dedicated non-Production Vercel Pro cron deployment is
  the smallest reliable alternative because it reuses the existing GET,
  bearer-authentication, target-pin, secret-separation, and aggregate-response
  contracts without application or database changes.

## 2026-10-04 Part 18 Production Operations Unit 2C — AUTOMATIC TRIGGER BLOCKED

- QA A was reconnected with exactly one valid, enabled Google Calendar
  connection and one matching encrypted credential. QA A/B owner isolation
  passed and both actionable queues were empty before fixture setup.
- Exact disposable reminder and calendar fixtures were created against pinned
  watchflow-dev. The remote `movies.id` identity rejected the initially planned
  explicit values before any row was inserted; database-generated IDs `369`
  and `370` were then recorded while every deterministic user-movie, job,
  notification, source, source-version, and provider-event identifier remained
  unchanged. Only the intended reminder and calendar jobs became actionable.
- The reminder schedule gate was enabled at `2026-10-03T22:48:46Z`. The active
  default-branch workflow crossed the eligible `22:52`, `22:57`, `23:02`,
  `23:07`, and `23:12` UTC cron windows, but GitHub created no `schedule` run.
  This was not an HTTP, executor, claim, lease, database, or Google failure:
  the scheduled event never existed and the reminder job remained unleased.
- The test failed closed. Both repository gates were reset to `false`; the two
  exact relationships, movies, jobs, cross-trigger rows, notifications,
  deliveries, and mappings were removed; QA B reminder preferences were
  restored; QA A's pre-existing skipped reminder row and enabled Google
  connection remained intact; and both actionable queues returned to zero.
- No calendar scheduler was enabled, no Google API request or event mutation
  occurred, and Production remained untouched. Unit 2C must be rerun only
  after GitHub scheduled-event delivery is observed or sufficient activation
  time has elapsed; `workflow_dispatch` cannot substitute for the required
  automatic-event evidence.

## 2026-10-04 Part 18 Production Operations Unit 2B — MANUAL ZERO-WORK PREFLIGHT PASS

- Both default-branch workflows are registered and active. Manual
  `workflow_dispatch` runs used `confirm_watchflow_dev=true` and the fixed
  `https://watchflow-dev-ops.vercel.app` routes; scheduled execution remained
  disabled throughout.
- Reminder run `37158282809` completed successfully with exact counters
  `claimedJobs=0`, `attemptedDeliveries=0`, `delivered=0`, `retryable=0`, and
  `failed=0`.
- Calendar run `37158352824` completed successfully with exact counters
  `claimed=0`, `succeeded=0`, `retryable=0`, `failed=0`, `authRequired=0`, and
  `staleFinalizations=0`.
- Each workflow validated HTTP 200, no redirect, `Cache-Control: no-store`, the
  exact aggregate-only response schema, and nonnegative integer counters.
  Both runs used the same default-branch head and produced no artifacts.
- The linked and queried Supabase target remained the exact watchflow-dev ref
  `ckwadpmvxieekjlsfcks`. A post-run read-only audit found no notification,
  reminder job/delivery, calendar job/mapping, or `user_movies` row created or
  updated during the dispatch window. With zero calendar claims, no Google API
  mutation occurred.
- A sanitized audit found no locally configured sensitive value in either run
  log and no Production hostname. The workflows have no step-summary or
  artifact-writing path and receive only the scoped watchflow-dev scheduler
  secret.
- Repository variables remained exactly
  `WATCHFLOW_DEV_REMINDER_SCHEDULER_ENABLED=false` and
  `WATCHFLOW_DEV_CALENDAR_SCHEDULER_ENABLED=false`. Controlled automatic
  fixture acceptance still requires a separate human approval checkpoint.

## 2026-10-04 Part 18 Production Operations Unit 2A — LOCAL IMPLEMENTATION

- Vercel Hobby rejects the intended one-minute cron cadence. The existing
  `vercel.json` remains unchanged for eventual Pro/Production use.
  `vercel.watchflow-dev.json` is a separate cron-free local configuration for
  explicit CLI deployment to the dedicated `watchflow-dev-ops` Hobby project;
  it adds no build/runtime override and must never replace the Production
  configuration.
- Separate reminder and calendar GitHub Actions workflows support guarded
  `workflow_dispatch` plus staggered five-minute schedules. Both use only the
  fixed development origin, their exact GET route, bearer authentication from
  `WATCHFLOW_DEV_SCHEDULER_SECRET`, no redirect following, bounded timeouts,
  HTTP 200 plus `Cache-Control: no-store`, and an exact nonnegative aggregate
  response schema. Invalid responses are not printed.
- The workflows use the exact `watchflow-dev-scheduler` GitHub Environment,
  empty permissions, distinct non-cancelling concurrency groups, and no
  Supabase, service-role, Google, VAPID, or encryption credential. Scheduled
  execution remains disabled unless the respective repository variable is
  exactly `true`: `WATCHFLOW_DEV_REMINDER_SCHEDULER_ENABLED` or
  `WATCHFLOW_DEV_CALENDAR_SCHEDULER_ENABLED`. Manual invocation separately
  requires `confirm_watchflow_dev=true`.
- GitHub schedules run only from the default branch, have a five-minute minimum,
  and may be delayed or dropped. This path is limited to non-Production
  acceptance and does not weaken the intended one-minute Vercel Cron Production
  cadence. Any controlled calendar fixture and real Google mutation still
  require a later human checkpoint.
- The client-secret scanner recognizes the new GitHub scheduler secret name.
  Source contracts preserve the two original one-minute Vercel entries and
  verify fixed origins/routes, GET-only bearer transport, no query credential,
  secret-safe logging, empty permissions, exact environment/gates,
  confirmation, staggered cadence, independent concurrency, aggregate schemas,
  and the cron-free development config.
- No schedule was enabled; no Vercel or GitHub environment was configured; no
  deployment, executor invocation, fixture, database mutation, Google request,
  Production access, commit, or push occurred during implementation.
- Validation passes: focused Operations/Part 18I/J coverage 37 files/208 tests;
  the full native-loader single-worker fallback 137 files/1,137 tests; ESLint;
  direct TypeScript; `git diff --check`; the Next 16.2.12 production build with
  44 generated route shells; and the post-build client-secret scan across 560
  browser artifacts. The ordinary Windows Vitest launcher reproduced the known
  host-level config-loader `spawn EPERM`; no test executed or failed in that
  attempt, and the documented full fallback is green. The first sandboxed build
  attempt could not reach Google Fonts; the approved network-enabled rerun
  completed successfully.

## 2026-10-03 Part 18 Production Operations Unit 1 — LOCAL IMPLEMENTATION

- Both protected executor routes now export `GET` and `POST` aliases for one
  shared implementation. Both methods use the unchanged constant-time
  `WATCHFLOW_SCHEDULER_SECRET` bearer verifier before target validation or
  privileged client construction; manual POST acceptance remains supported.
- Scheduled execution fails closed unless the server-only
  `WATCHFLOW_EXPECTED_SUPABASE_PROJECT_REF` is present, valid, and equals the
  project ref extracted from the configured HTTPS Supabase URL. Fixed 401/503/
  500 responses reveal no configured target or secret.
- `vercel.json` declares independent one-minute GET schedules for reminders
  and calendar sync. Vercel must be configured with environment-isolated,
  matching `CRON_SECRET` and `WATCHFLOW_SCHEDULER_SECRET` values. Repository
  configuration is not evidence that any Vercel scheduler is deployed or
  active.
- Successful executor logs contain a fixed route label plus only their
  aggregate result counters. Response/log shaping excludes users, emails,
  movies, event payloads, provider responses, subscriptions, tokens, secrets,
  and raw errors. The client-secret scan now includes both new server-only
  configuration names.
- No schema, migration, RLS, service-role, OAuth scope, lease, retry,
  idempotency, executor, queue, or product-feature behavior changes. Rollback
  begins by disabling cron and preserving durable queue state.
- Validation passes: focused Operations/Part 18I/J coverage 38 files/216
  tests; full native-loader Vitest 136 files/1,131 tests; ESLint; direct
  TypeScript; `git diff --check`; the post-build client-secret scan across 560
  browser artifacts; and the Next 16.2.12 production build with 44 generated
  route shells. The ordinary Windows Vitest config loader reproduced the known
  host-level `spawn EPERM`; the documented native-loader fallback is green.

## 2026-10-03 Part 18J-D Implementation and Guarded Acceptance — PASS

- Existing reminder and calendar endpoints remain separate, bounded, and
  protected by `WATCHFLOW_SCHEDULER_SECRET`. External scheduler configuration
  is documented in `docs/BACKGROUND_EXECUTORS.md`; no provider or Production
  schedule is configured from the repository.
- Forward-only migration `202609300005_part_18j_d_disconnect_reconciliation.sql`
  turns disconnect into owner-bound `disconnect_pending` desired state,
  coalesces exact `connection_cleanup` jobs for mappings and in-flight sources,
  preserves credentials until convergence, serializes cleanup per connection,
  and rejects non-deterministic provider IDs without contacting Google.
- The new service-role-only
  `watchflow_is_final_calendar_cleanup(uuid,uuid,text)` predicate is exact-job,
  lease, version, owner, and disconnect-state bound. It lets the executor revoke
  the Google refresh grant only after the last exact event deletion; an
  unconfirmed revocation is retryable. Final success removes mappings and then
  cascades the local connection/credential. Browser roles receive no new
  execution or table privilege.
- Revoked authorization remains visibly `disconnect_pending` and does not
  silently succeed. Reauthorization is accepted only for the same Google
  subject, keeps sync disabled, and resumes unfinished cleanup. A different
  account fails closed, preventing stale cleanup from crossing accounts.
- Focused source/unit coverage and the guarded integration harness are added.
  The live integration remains skipped until migration application and explicit
  watchflow-dev opt-in. Real Google cleanup requires the specified human
  checkpoint before any provider mutation.
- Local validation passes: focused Part 18I/J-A/B/C/D coverage 14 files/94
  tests; full native-loader Vitest 132 files/1,105 tests; ESLint; direct
  TypeScript; `git diff --check`; production build with 44 generated route
  shells; and the post-build client-secret scan across 560 browser artifacts.
  The ordinary Windows Vitest launcher encountered the known config-loader
  `spawn EPERM`; the documented native-loader fallback is the recorded full
  result. Environment readiness was checked without printing values: combined
  local/test configuration is pinned to watchflow-dev, targets development,
  and has the required strong scheduler, server, Google, encryption, and QA
  variable names populated.
- Live provider-free acceptance passes against the pinned watchflow-dev project
  `ckwadpmvxieekjlsfcks`: the four required Part 18J-D RPCs are present; one
  guarded integration file/three cases proves cleanup coalescing, durable
  credential retention, same-account reauthorization, different-account
  rejection, exact final-state convergence, privileged-role denial, and
  two-user isolation. The disposable integration owner and rows were removed.
- After the explicit human checkpoint approval, three separately identifiable
  QA A schedules created exactly three deterministic Google events. Exact-ID
  reads verified them, one exact event was removed to establish already-missing
  convergence, and no calendar listing endpoint was used.
- Repeated disconnect coalesced three cleanup jobs without duplication.
  Serial batch-one executions removed mappings one at a time while retaining
  the credential until the final cleanup. The already-missing event converged,
  the final cleanup revoked the Google refresh grant, and connection/credential/
  mapping/job rows then cascaded deterministically.
- Final watchflow-dev audit reports zero controlled connection, credential,
  mapping, job, relationship, movie, or actionable calendar-job rows. QA A is
  intentionally disconnected and requires a manual OAuth reconnect if the QA
  account should remain connected. QA B's existing connection and all unrelated
  connection state matched the pre-run snapshot. Production remained untouched.

## 2026-09-30 Part 18J-C Live Failure Repair and Acceptance — PASS

- Google Calendar preserves the requested absolute start/end instants only to
  whole-second precision and omits fractional seconds in returned RFC3339
  values. The guarded QA contract now compares parsed epoch seconds while
  continuing to require the exact IANA timezone and exact runtime-derived
  start-to-end duration. Regression coverage accepts `.742Z` versus `Z` only
  within the same provider second and rejects adjacent seconds or invalid
  timestamps. Product scheduling and stored `timestamptz` behavior did not
  change.
- The delete failure was a product transport defect isolated to Google's
  already-deleted event response. The controlled first DELETE returned success;
  the executor's second exact DELETE returned HTTP 410, but transport treated
  only 404 as success-equivalent and finalized the job as
  `failed/google_provider_rejected`. Delete transport now treats exact-event
  404 and 410 as successful absence while preserving the actual status code for
  observability. Other 4xx/5xx, retry, auth, lease, and source-version behavior
  is unchanged.
- An exact post-delete GET can return HTTP 200 with the same deterministic ID
  and `status=cancelled` instead of 404. Acceptance recognizes only 404, 410,
  or that exact-ID cancelled tombstone as deleted; confirmed events and other
  responses fail. No calendar enumeration was introduced.
- Final guarded watchflow-dev real-provider acceptance passed 3/3 serial cases:
  deterministic create and no-duplicate rerun; same-event reschedule with exact
  timezone/runtime plus pause/resume; and two-user-isolated already-missing
  delete with terminal success, mapping removal, deleted provider state, and
  zero repeat work. Exact fixtures and deterministic provider event state were
  cleaned without touching unrelated events or Production.
- Regression validation passes: focused Part 18J/Part 18I security, OAuth,
  credential, scheduler, timestamp, transport, and executor coverage 21 files/
  125 tests; full native-loader Vitest 130 files/1,090 tests. ESLint,
  TypeScript, `git diff --check`, and the client-secret scan are recorded after
  the final repair. No migration, RLS, privilege, OAuth configuration,
  credential, commit, push, deployment, or Part 18J-D work was added.

## 2026-09-30 Part 18J-C Calendar Settings Auth-Guard Repair

- Root cause: the authenticated app and settings layouts established identity
  through cached request-scoped `getAuthContext()`/claims, but the calendar
  page added a second `authenticateSettings()`/`getUser()` check. A transient
  disagreement redirected the page to `/auth/login`, whose public auth gate
  still saw valid claims and redirected again to `/dashboard`.
- The calendar page now consumes `getAuthContext()` directly and uses its
  owner-bound client and user ID for the RLS-protected connection read. It no
  longer performs or owns a second login redirect after the parent layout has
  authenticated the request.
- Fresh `getUser()` checks remain unchanged for calendar Server Actions, OAuth
  start/callback handling, credential operations, disconnect/reconnect, and
  every sensitive mutation. No cookie default, host/origin behavior, OAuth
  scope, redirect URI, schema, migration, RLS policy, credential, or database
  state changed.
- Regression coverage proves authenticated rendering, anonymous propagation of
  the canonical login redirect, absence of the calendar-page re-entry into the
  public auth gate, continued authenticated-login redirection to `/dashboard`,
  proxy protection for `/settings/calendar`, and fresh-user validation on all
  sensitive calendar boundaries.
- Validation passes: focused auth/settings/calendar coverage 8 files/60 tests;
  broader Part 18J coverage 15 files/88 tests; full native-loader fallback 129
  files/1,086 tests; ESLint; direct TypeScript; `git diff --check`; and the
  295-artifact client-secret scan. No database, credential, OAuth, Production,
  commit, push, or deployment operation occurred.

## 2026-09-30 Part 18J-C Guarded Real-Provider Acceptance — BLOCKED

- The guarded target matched only the pinned watchflow-dev project, the branch
  and verified Part 18J-B ancestry were correct, corrective migration
  `202609300004` was reported applied, and QA User A had one owner-scoped
  primary Google connection. Real Google mutations were explicitly approved.
- A dedicated fail-closed live harness created one exact disposable scheduled
  movie and one deterministic pending upsert. The executor claimed exactly
  that job, decrypted the server-only credential, reached the provider path,
  and finalized `auth_required` with the sanitized
  `google_authorization_required` result. No mapping was created and no Google
  event creation succeeded. The connection correctly transitioned to
  `reconnect_required`; acceptance did not bypass or rewrite that state.
- The attempt also exposed two QA-only harness defects: the sync-toggle RPC
  argument must be `p_enabled`, and later lifecycle cases must not continue
  after create fails. Both are corrected without changing product behavior,
  security, schema, RLS, provider transport, or assertions.
- Cleanup removed the one exact generated relationship, calendar job/mapping
  scope, and shared movie; zero controlled movie fixtures remain. No unrelated
  connection or Google event was enumerated or modified. Production was not
  contacted.
- Next acceptance step: reconnect QA User A through the existing development
  Google OAuth flow so the connection returns to `connected` with a valid
  encrypted refresh credential, then rerun the guarded Part 18J-C live harness.
  Create/idempotency/update/pause-resume/delete and final provider acceptance
  remain unverified until that succeeds.
- After the calendar auth-guard repair was manually verified, the guarded
  harness rechecked the exact configured acceptance identity before creating
  fixtures. QA User A still had one Google/primary connection with sync enabled
  but durable status `reconnect_required` and sanitized error code
  `google_authorization_required`; its encrypted credential had not been
  refreshed by the reported reconnect. The recent consumed OAuth state and
  connected-row update belonged to a different watchflow-dev identity, not QA
  User A or QA User B. The application and acceptance environment both point to
  the same pinned watchflow-dev project, so this is an identity/session mismatch
  rather than a target mismatch.
- The live harness now records whether its unrelated-connection baseline was
  captured before enforcing the after-test equality check. A fail-closed
  preflight such as the connection-status guard therefore no longer produces a
  secondary misleading cleanup assertion. This is QA-only cleanup behavior; no
  product, schema, provider, RLS, credential, or acceptance assertion changed.
- This resumed attempt created no movie, relationship, job, mapping, or Google
  event and made no Google API request. No cleanup mutation was needed.
- QA User A was subsequently reconnected correctly: the guarded preflight saw
  exactly one owner-scoped Google/primary connection in `connected` state with
  sync enabled and no stored error. The executor created and claimed one exact
  disposable upsert job, decrypted the credential, and successfully refreshed
  it to an access token. Google Calendar then rejected the exact event request
  with HTTP 403 and sanitized reason `PERMISSION_DENIED` /
  `accessNotConfigured`. A separate exact-ID, non-enumerating read probe
  reproduced the same provider response while confirming refresh success.
- The provider denial was finalized fail-closed as `auth_required`, returning
  the connection to `reconnect_required`; no mapping or Google event was
  created. Later update/delete cases did not execute. The harness removed its
  exact movie, relationship, job, and mapping scope and did not inspect or
  modify unrelated Google events.
- Current external unblock: enable Google Calendar API access in the Google
  Cloud project that owns `GOOGLE_CALENDAR_CLIENT_ID`, then reconnect exact QA
  User A once more so the durable connection returns to `connected`, and rerun
  the guarded real-provider harness. No schema, RLS, credential format, OAuth
  scope, or application-code change is required for that configuration step.

## 2026-09-30 Part 18J-C Google Calendar Event Synchronization — LOCAL IMPLEMENTATION

- Added a server-only Google transport that refreshes access in memory, never
  persists access tokens, optionally reports an explicit replacement refresh
  token, and creates/updates/deletes only deterministic WatchFlow-owned events
  in the primary calendar. Upsert uses update-first, deterministic-ID insert
  after 404, and same-ID update after a create conflict, so retries converge
  without enumeration or duplicates. Delete 404 is success-equivalent.
- The event payload uses trusted claimed state: movie title, exact UTC instant,
  saved IANA timezone, runtime-derived end, safe optional WatchFlow detail link,
  and private source/version identity. UTC, Asia/Karachi,
  America/Los_Angeles, and a DST-sensitive fallback instant have unit coverage.
- Added bounded `POST /api/internal/calendar/sync`, reusing the already strong
  `WATCHFLOW_SCHEDULER_SECRET` for the same manual trusted-background execution
  plane as Part 18I. Its privileged client performs no direct table operations
  and calls only claim, finalize, and the explicitly approved credential-
  replacement RPC. Missing/invalid auth fails before executor construction;
  responses and errors contain only sanitized aggregate state.
- Forward migration `202609300001_part_18j_c_credential_rotation.sql` adds the
  approved SECURITY DEFINER replacement RPC. It binds exact owner, connection,
  and Google provider; changes only encrypted credential fields plus
  credential `updated_at`; returns false on mismatch; denies PUBLIC/anon/
  authenticated; and grants only service role. No replacement response means
  no credential write.
- Forward migration `202609300002_part_18j_c_pause_claim_guard.sql` changes no
  RPC signature or privilege. It excludes paused and disconnect-pending
  connections before any upsert or delete lease, leaving desired work eligible
  immediately after resume. Reconnect-required terminalization is preserved.
- Forward migration
  `202609300003_part_18j_c_google_event_id_compatibility.sql` fixes the original
  `wf` deterministic prefix because Google caller-supplied IDs accept only
  lowercase base32hex and `w` is invalid. The replacement `a` prefix preserves
  the MD5 identity; pre-transport fixture mappings are reconciled. The helper
  remains non-executable by every external role, including service role.
- Guarded pre-provider acceptance exposed one genuine pause/resume defect:
  changing an eligible schedule while paused produced a delete tombstone, so
  resume could delete instead of reconcile. Forward migration
  `202609300004_part_18j_c_preserve_paused_desired_state.sql` removes
  `sync_enabled` from desired-state classification while the separate claim
  guard still blocks all provider work. The newest upsert/version therefore
  waits safely and becomes eligible on resume. The internal helper remains
  denied to PUBLIC, anon, authenticated, and service role.
- Retry classification is explicit: 429/5xx/network failures are retryable;
  invalid/revoked authorization and unreadable credentials require reconnect;
  other provider/malformed responses are terminal; existing attempt limits,
  leases, stale source-version rejection, mapping lifecycle, and owner RLS are
  unchanged.
- Validation passes: focused Part 18J calendar/endpoint/background coverage 14
  files/83 tests; relevant Part
  18I coverage 6 files/36 tests; full native-loader fallback 128 files/1081
  tests; ESLint; direct TypeScript; `git diff --check`; and the 295-artifact
  client-secret scan. The production bundle compiles successfully, then the
  known Windows host `spawn EPERM` blocks Next's post-compile TypeScript worker,
  so a completed local production build is not claimed. The local Supabase CLI
  syntax/database check is likewise blocked before execution by the documented
  npm-cache `EPERM`; migrations remain unapplied and require guarded
  watchflow-dev verification.
- No Google API was called during implementation. Guarded live acceptance must
  stop for a human checkpoint before real provider mutation, then prove one
  controlled create, idempotent repeat, same-event reschedule update, delete,
  mapping/job convergence, two-user isolation, unrelated-event preservation,
  and exact fixture cleanup. Production remains untouched.

## 2026-09-30 Part 18J-C Guarded Acceptance — PRE-PROVIDER CHECKPOINT

- The fail-closed target guard matched the linked ref, configured and expected
  Supabase origins, and development environment only to watchflow-dev. RPC and
  behavior probes established migrations `202609300001`–`202609300003` live:
  replacement is denied to anon/authenticated and fails closed on mismatch;
  claim/finalize remain callable only at the intended service boundary; private
  helpers remain denied; encrypted credential storage is present.
- The updated provider-free integration passed 6/6 using exact random fixture
  IDs. It proved deterministic `a`-prefix IDs, coalescing, lease exclusivity/
  recovery, stale rejection, mapping/tombstone convergence, two-user RLS,
  credential rotation with paused connection metadata unchanged, pause claim
  exclusion, and exact restoration of the hashed unrelated connection and
  credential baseline.
- No Google request occurred. Before mutation, source inspection found the
  paused schedule desired-state defect described above. Migration
  `202609300004` and regression coverage were added; focused migration tests
  pass 8/8, ESLint, TypeScript, and diff check pass. It must be applied to
  watchflow-dev before provider acceptance can continue.
- QA User A had zero calendar connections during the preflight. The one
  existing encrypted Google connection belongs to an unrelated development
  identity and was preserved. QA User A must have an explicit connected,
  sync-enabled Google connection before the approved real-provider scenario
  can run; credentials will not be copied or repurposed across owners.

## 2026-09-30 Part 18J-B Final Two-User Acceptance — PASS

- The fail-closed guard verified `development`, matching configured/expected
  Supabase origins, the exact pinned watchflow-dev project ref, distinct QA A/B
  identities, and explicit Part 18J integration opt-in before mutation. No
  Production endpoint was contacted.
- The existing connected Google account belongs to neither disposable QA
  identity, so acceptance preserved it as an unrelated baseline. The harness
  created one exact disposable connection/credential for each QA owner and one
  hashed OAuth state for QA A. QA A saw only A metadata; QA B saw only B
  metadata; neither saw the unrelated connected account. Direct cross-owner
  updates/deletes failed.
- QA B's authenticated sync-toggle RPC changed only QA B's fixture. QA A and
  the unrelated baseline remained enabled and unchanged. Authenticated reads
  of credentials and direct read-credential/disconnect/consume-state RPC calls
  failed. QA B could not consume QA A's state or disconnect/mutate QA A.
- Part 18J-A private helper execution remained denied to both authenticated
  users and service role. A bounded invalid claim proved the service-role claim
  entrypoint remains callable without leasing work; finalize with random exact
  identifiers returned false without mutation, proving its entrypoint remains
  callable.
- Cleanup deleted only the two fixture connection IDs and one fixture state ID;
  credential/job rows cascaded from those disposable connections. A complete
  post-cleanup snapshot exactly matched the pre-test connection metadata,
  credential count, and state count: one unrelated connection, one credential,
  zero OAuth states, and no QA A/B connection remained. No Google Calendar
  event API was called.
- Minimum regression validation passes: focused Part 18J-B/J-A and relevant
  Part 18I coverage 14 files/66 tests; full native-loader fallback 124
  files/1041 tests; ESLint; direct TypeScript; `git diff --check`; and the
  291-artifact client-secret scan. No product defect was found and no product
  code, schema, RLS, privilege, scope, cron, deployment, commit, or push was
  added by the final isolation acceptance. Part 18J-C is safe to begin after
  Part 18J-B is committed/tagged through the user's normal release workflow.

## 2026-09-29 Part 18J-B Guarded Live Acceptance — BLOCKED

- The linked project ref, configured Supabase origin, and exact pinned hostname
  resolve only to watchflow-dev. The new state table, all Part 18J-B columns,
  and all six Part 18J-B RPC contracts are live. The Supabase CLI migration
  ledger command was blocked before execution by the known local npm-cache
  `EPERM`; the installed object surface and successful live behavior establish
  schema installation independently. Production was not contacted.
- The final durable state contains exactly one Google connection and one
  credential row for that owner, with provider `google`, primary calendar,
  connected status, sync enabled, approved calendar-events scope, safe account
  metadata, and no duplicate owner connection/credential. The credential has
  nonempty ciphertext, a 12-byte nonce, 16-byte GCM tag, and key version; it
  authenticates/decrypts only with the configured owner-bound AES-256-GCM key.
  No plaintext or access-token column exists and the 291-artifact client-secret
  scan is clean.
- The stored OAuth state from the manual smoke was hashed, owner/session-bound,
  bounded to at most 15 minutes, consumed, and returned false when replayed.
  Anonymous reads of connections, credentials, and state fail, as do anonymous
  consume/read-credential/disconnect/sync-toggle RPC calls. Service role still
  cannot call Part 18J-A private helpers. Exactly that one consumed state row
  was then removed; a second audit confirms zero OAuth-state rows while the
  connection and credential remain unchanged.
- User-provided manual evidence covers real Google connect, fixed callback,
  account display, pause/resume, disconnect with reported provider revocation,
  reconnect, same account reuse, and final connected/sync-enabled UI. Durable
  live state corroborates the final result and uniqueness, but no real OAuth
  step was repeated by Codex.
- Final acceptance is BLOCKED, not failed: local ignored configuration has no
  QA A/B email/password values and Computer Use found no reusable authenticated
  browser tab. Therefore an independent live authenticated two-user check of
  the Part 18J-B sync-toggle/disconnect boundaries cannot be claimed. Existing
  Part 18J-A owner RLS evidence and Part 18J-B source contracts remain green,
  and no product defect was found.
- Focused Part 18J-B/J-A and relevant Part 18I coverage passes 14 files/66
  tests; the full native-loader fallback passes 124 files/1041 tests. ESLint,
  direct TypeScript, `git diff --check`, and client-secret scanning pass. The
  production bundle compiles, then the known Windows `spawn EPERM` blocks
  Next's post-compile TypeScript worker, so a fully completed local build is not
  claimed. No commit, push, deployment, calendar event API, or Production
  operation occurred.

## 2026-09-29 Part 18J-B Google OAuth and Connection Management — LOCAL IMPLEMENTATION

- Added forward migration `202609290003_part_18j_b_google_oauth.sql`. Private,
  RLS-enabled `calendar_oauth_states` stores only one-time SHA-256 hashes. Five
  named OAuth/credential RPCs are service-role-only; the normal sync toggle is
  authenticated and derives ownership from `auth.uid()`. Existing Part 18J-A
  tables, RLS, queue, leases, retries, and event-sync contracts are unchanged.
- OAuth start uses fresh Supabase authentication, independent random state and
  browser binding, PKCE S256, a callback-scoped HttpOnly SameSite=Lax cookie,
  offline consent, and the minimal OpenID/email/calendar-events scopes. Callback
  consumes state once before token exchange, validates verified Google identity,
  stores safe metadata, and never persists the access token.
- Refresh credentials use AES-256-GCM with random 12-byte nonce, 16-byte tag,
  explicit key version, and owner-bound AAD. Connect/reconnect atomically enforce
  one Google connection per owner. Disconnect attempts Google revocation and
  then removes local connection/credentials even when provider revocation cannot
  be confirmed. No token or secret reaches a Client Component.
- Added `/settings/calendar` with connect/reconnect, safe connected-account
  metadata, pause/enable, and disconnect controls. No event create/update/delete,
  calendar selection, Google Calendar API transport, external cron, inbound
  sync, email, or Production operation is included.
- Focused Part 18J-B and Part 18J-A regression coverage passes 6 files/23
  tests; the full native-loader single-worker suite passes 124 files/1041
  tests. ESLint, direct TypeScript, `git diff --check`, and the 291-artifact
  client-secret scan pass. The exact `npm test` launcher remains blocked at
  Vite config loading by this Windows host's known `spawn EPERM`; the native
  fallback is the full equivalent. The production bundle compiles, then the
  same host blocks Next's post-compile TypeScript worker with `spawn EPERM`, so
  a fully completed build is not claimed. Migration application and guarded
  watchflow-dev/Google OAuth acceptance remain manual next steps.

`docs/RELEASE_EVIDENCE.md` remains the authority for permission to create the
isolated Preview. The newer Part 16E section below is the authority for deployed
Preview acceptance status. Older dated milestone sections are historical.

## 2026-09-29 Part 18J-A Service-Role Boundary Repair — LOCAL IMPLEMENTATION

- Added forward-only migration
  `202609290002_part_18j_restrict_helper_execution.sql`; the installed
  `202609290001` migration remains unchanged. The correction explicitly
  revokes EXECUTE from `PUBLIC`, `anon`, `authenticated`, and `service_role`
  on all seven internal Part 18J helpers, then explicitly re-grants only the
  bounded claim and exact finalize RPC signatures to `service_role`.
- SECURITY DEFINER owners retain internal helper-call access, so triggers,
  deterministic identity/version helpers, enqueue/coalescing, claim/finalize,
  leases, retries, idempotency, mappings, ownership, and RLS are unchanged.
  The migration contains privilege statements only and performs no table data
  or function-body mutation.
- Regression coverage validates the complete helper/entrypoint classification,
  browser-role denial, service-role claim/finalize access, owner isolation, and
  absence of RLS/data/function changes. Focused Part 18J-A plus relevant Part
  18I coverage passes 8 files/43 tests; the full native Vitest fallback passes
  119 files/1021 tests. ESLint, TypeScript, `git diff --check`, and the
  276-artifact client-secret scan pass. The corrective migration is not yet
  applied to watchflow-dev, so guarded live acceptance must be rerun after the
  user applies it. Production remains untouched.

## 2026-09-29 Part 18J-A Guarded Live Acceptance — FAIL

- The local target guard matched the linked project ref, configured Supabase
  origin, expected development origin, and `E2E_TARGET_ENV=development` to the
  pinned watchflow-dev project. No Production endpoint or Google API was
  contacted. The Supabase CLI migration-ledger command was blocked locally by
  npm-cache `EPERM`; exact remote installation was instead established through
  all four table/column probes, both public RPC contracts, and successful live
  trigger/helper/claim/finalize behavior.
- Four of five guarded integration groups pass. Safe metadata is owner-only;
  anonymous access is denied at table privileges; credentials are denied to
  anon and authenticated roles; authenticated direct writes and claim/finalize
  calls fail; two users see only their own metadata and jobs.
- Deterministic source/version/provider-event identities, identical-state
  coalescing, changed-version supersession, one-row uniqueness, invalid claim
  bounds, concurrent claim exclusivity, expired-lease recovery, stale token and
  source-version rejection, retry finalization, valid success, terminal-state
  protection, deletion tombstones, and provider-mapping cleanup all pass live.
- Acceptance fails because the service-role REST client can directly execute
  `watchflow_calendar_source_key` and
  `watchflow_enqueue_calendar_sync`. Supabase's existing explicit/default
  service-role function privileges survive the migration's revocation from
  `PUBLIC`, `anon`, and `authenticated`. This violates the Part 18J-A rule that
  service role may execute only the narrow claim/finalize calendar boundary.
  No broad RLS or application defect was found, but acceptance cannot pass
  until a new forward-only migration explicitly revokes service-role execution
  from every private helper and re-grants only claim/finalize.
- Both controlled owner connections, encrypted credential fixtures, job,
  mapping, movie relationship, and movie were removed by exact IDs. All four
  calendar tables returned zero remaining acceptance rows; both QA users'
  complete preference rows matched their pre-test snapshots. Production was
  not inspected or modified.

## 2026-09-29 Part 18J-A Calendar Contracts and Migration — LOCAL IMPLEMENTATION

- Added a forward-only four-table calendar foundation for the approved Google,
  outbound-only, primary-calendar MVP. Connections/mappings/jobs are
  owner-readable and not user-writable; encrypted refresh credentials have no
  normal client policy or grant. Existing RLS and user-facing mutations remain
  unchanged.
- Schedule lifecycle triggers coalesce one desired job per connection/source.
  Source keys, schedule versions, delete tombstones, job IDs, and provider
  event IDs are deterministic. Source keys and nullable mapping relationships
  preserve enough identity for provider cleanup after a movie relationship is
  removed.
- The only service-role API is a bounded `SKIP LOCKED` claim plus exact
  lease/source-version finalize RPC. Claims recheck current source state;
  finalization rejects stale/expired workers, reconciles mappings, and applies
  bounded backoff or explicit terminal/auth-required states.
- This subpart deliberately includes no OAuth endpoint, Google SDK/API request,
  token crypto implementation, settings UI, executor route, external cron, or
  Production migration application. The foundation migration is installed on
  watchflow-dev; the corrective privilege migration must be applied before
  guarded acceptance is rerun. Production remains untouched.
- A disposable local PostgreSQL 18 rebuild applied every migration, including
  Part 18J-A, and the rollback-only behavioral SQL passed enqueue/coalescing,
  exclusive claim, stale-finalize, terminal-state, mapping cleanup, RLS, and
  privilege checks. Focused coverage passes 7 files/40 tests; the full native
  Vitest fallback passes 118 files/1018 tests. ESLint, TypeScript,
  `git diff --check`, and the 276-artifact client-secret scan pass. The exact
  `npm test` launcher and the final production-build worker remain blocked by
  this Windows host's known `spawn EPERM`; the build compiled successfully
  before that host-level worker failure.

## 2026-09-29 Part 18I Notification Read Acceptance — LOCAL QA FIX

- Latest guarded trace evidence supersedes the earlier conclusion below for
  the failed scheduled-reminder action. The exact reminder article, hidden
  input, contextual URL, Server Action multipart payload, and database poll
  all used the same notification ID. The POST occurred, but
  `notificationIdSchema` rejected the deterministic Part 18I ID before fresh
  authentication or the owner-scoped mark-read RPC ran: Zod's `.uuid()`
  validator requires RFC version and variant bits, whereas PostgreSQL's `uuid`
  type accepts the canonical 8-4-4-4-12 hexadecimal representation generated
  by `watchflow_part18i_uuid`.
- The application boundary now validates notification IDs using that exact
  canonical PostgreSQL representation. Malformed values remain rejected;
  owner identity is still derived server-side and the existing RLS RPC remains
  the only mutation path. No schema, migration, scheduler, claim/finalize,
  lease, retry, service-role, or authentication behavior changed. Regression
  coverage submits a deterministic scheduled-reminder ID whose bits reproduce
  the CI failure and proves it reaches the owner-scoped service.
- Validation after the fix: focused Part 18I/action/browser-contract coverage
  passes 9 files/63 tests; the guarded watchflow-dev owner/RLS mutation suite
  passes 1 file/2 tests with controlled cleanup; and the full native-loader
  fallback passes 115 files/1000 tests. ESLint, TypeScript, `git diff --check`,
  and the 276-artifact client-secret scan pass. The exact `npm test` launcher
  was attempted first and remains blocked during Vite config loading by this
  Windows host's known `spawn EPERM`; no browser rerun was claimed locally.

- CI proved the scheduled reminder read mutation commits, but reported an
  aborted same-origin `POST /notifications` fetch after the action response.
  This matches the already-established Next/React lifecycle in which a 2xx
  `text/x-component` Server Action result can be applied or durably committed
  before unread Flight bytes are cancelled. No generic request exception was
  added: the Part 18I test now calls the existing correlation API only after
  exact owner/id read-state and unread-count database proof; that API still
  requires POST, fetch, `next-action`, 2xx, Flight content type, same origin,
  and exact `/notifications` pathname.
- The product feed does render literal `0 unread` while notifications remain.
  At zero, the navigation badge and mark-all control disappear. The retry
  timed out because it waited for client `useActionState` reconciliation that
  is not deterministic after the proven stream cancellation, not because the
  database mutation failed or because zero is represented only by absence.
- Acceptance now waits for the exact notification's `read_at`, proves its own
  unread count is zero and the owner's total returns to the captured baseline,
  correlates the completed action, explicitly reloads, then asserts the literal
  baseline/zero feed text, absent zero badge, absent read button, visible
  `Read` state, contextual navigation, isolation, cleanup, and strict remaining
  diagnostics. Product code, schema, migrations, RPCs, RLS, auth, scheduler,
  lease, retry, and service-role boundaries are unchanged.
- Focused Part 18I/browser-helper/presentation coverage passes 11 files/56
  tests. The full native-loader fallback passes 115 files/999 tests.

## 2026-09-28 Part 18I Guarded Acceptance — CI REQUIRED

- The latest guarded browser run created and rendered the scheduled reminder,
  found its exact body and `Schedule reminders` category, and failed only
  because the test expected the metadata movie title as a second standalone
  text node. The notification-card contract renders the notification title as
  its heading, category as its label, and body as its copy; `movieTitle` is
  mapped separately for poster context, not rendered as duplicate prose.
- The Part 18I browser test now asserts the exact `Scheduled movie reminder`
  heading, exact `<movie title> is coming up on your schedule.` body, and exact
  category label. It removes only the unsupported duplicate-title assertion;
  unread count, contextual navigation, read/reload persistence, isolation,
  cleanup, and strict diagnostics remain unchanged. This is a QA expectation
  correction, not a product behavior change.
- Current local verification passes the combined focused Part 18I plus
  notification presentation/UI set at 10 files/48 tests and the full
  native-loader fallback at 115 files/998 tests. ESLint, direct TypeScript,
  `git diff --check`, and the 276-artifact client-secret scan also pass.

- The first guarded CI database execution reached
  `watchflow_claim_scheduled_reminders(integer, integer)` and failed with
  SQLSTATE `42702`. The claim function's `RETURNS TABLE` declaration creates a
  PL/pgSQL output variable named `subscription_id`; the delivery insert used
  the same unqualified identifier in
  `ON CONFLICT (schedule_key, subscription_id) DO NOTHING`, so PostgreSQL could
  not choose between the variable and table column.
- The installed `202609280001` history is unchanged. New forward-only migration
  `202609280002_part_18i_fix_subscription_id_ambiguity.sql` discovers and gives
  the existing two-column unique constraint a stable explicit name, obtains
  the installed claim definition, replaces exactly the ambiguous inference
  target with `ON CONFLICT ON CONSTRAINT`, and reasserts the original
  service-role-only privilege. It fails closed if the expected constraint or
  exact installed statement is absent.
- No table data, function signature, return shape, RLS policy, trigger,
  ownership boundary, idempotency identity, lease, retry, batching, or
  finalization behavior changes. Static regression coverage constructs the
  effective claim definition and rejects any remaining conflict target that
  contains an unqualified `subscription_id` output-variable name.
- The corrective migration was applied to watchflow-dev outside Codex; the
  guarded database integration subsequently passed and execution reached the
  browser notification rendering scenario. Production remains untouched.

- The linked Supabase ref, configured Supabase URL, and exact CI guard all pin
  `watchflow-dev` (`ckwadpmvxieekjlsfcks`). A server-only, zero-row REST
  preflight confirms both Part 18I ledgers, all three reminder preference
  columns, and both claim/finalize RPCs are installed remotely. No Production
  URL/ref was accepted or contacted.
- Local server configuration contains a strong scheduler secret and a Supabase
  server credential. VAPID public/private configuration exists; a VAPID subject
  is absent, but the guarded browser path deliberately verifies push-disabled
  durable notification behavior and the database suite exercises transient and
  permanent delivery finalization without making external push calls.
- Added a guarded sequential live-database suite for exact owner/RLS isolation,
  non-UTC timezone arithmetic, deterministic notification identity,
  idempotency, disabled reminders, rescheduling/status exit/deletion, transient
  retries, 410 subscription cleanup, exclusive/expired leases, and attempt
  limits. It refuses to claim anything if any pre-existing active due job is
  present and removes only its generated IDs before restoring both QA users'
  captured preferences.
- Added a serial browser suite for missing/malformed/wrong/correct scheduler
  authentication, one controlled QA User B reminder, repeated execution,
  durable push-disabled notification rendering, contextual `/schedule`
  navigation, read/reload/badge persistence, QA User A isolation, diagnostics,
  exact cleanup, and preference restoration.
- Local authenticated execution is unavailable because the local acceptance
  target pin and both QA credential pairs are absent. The guarded integration
  therefore loaded with five explicit skips and no live fixture was inserted.
  The browser file discovers its two intended cases, but no browser acceptance
  PASS is claimed.
- Added manual workflow `.github/workflows/part18i-live-acceptance.yml`. It uses
  the existing `watchflow-dev` GitHub Environment secrets plus one new manual
  secret, `WATCHFLOW_DEV_SCHEDULER_SECRET`, and runs pinned preflight, focused
  contracts, guarded database integration, full static gates/build/secret scan,
  and the browser suite serially. It is committed at `540a59d`; its first live
  run passed target setup and reached the guarded database integration before
  the installed claim function raised SQLSTATE `42702`.
- Validation: focused Part 18I/preflight coverage passes 7 files/38 tests; the
  native-loader full equivalent passes 115 files/998 tests; ESLint, direct
  TypeScript, `git diff --check`, the guarded remote schema preflight, and the
  276-artifact client-secret scan pass. Exact `npm test` is blocked before
  config load by Windows `spawn EPERM`. The production bundle compiles, then
  the same host blocks Next's TypeScript child with `spawn EPERM`, so no local
  full build PASS is claimed. Acceptance remains blocked pending the guarded
  GitHub workflow; no commit, push, deploy, Production change, or data cleanup
  was needed.

## 2026-09-28 Part 18I Notification Scheduling — LOCAL IMPLEMENTATION

- The first watchflow-dev application attempt failed transactionally with
  SQLSTATE `42601` while parsing `watchflow_sync_scheduled_reminder(uuid)`.
  PostgreSQL `EXTRACT(field FROM source)` is special SQL grammar and cannot be
  invoked as `pg_catalog.extract(...)`; the parser therefore stopped at
  `FROM`. Both invalid occurrences in the migration now use unqualified
  `extract(...)`, including the later expired-subscription comparison. No
  architecture, schema contract, behavior, privilege, RLS policy, or remote
  data changed. The corrected migration was subsequently installed on
  watchflow-dev and passes the guarded object/RPC schema preflight; it was not
  applied to Production.
- The first scheduled event is an in-app and optional Web Push reminder before
  an owned movie's existing `scheduled_for` instant. It uses the existing
  `schedule_reminders_enabled`, `reminder_offset_minutes`, schedule timezone,
  push preference, subscription model, notification center, and Web Push
  adapter. Email and weekly summaries remain out of scope.
- Migration `202609280001_part_18i_scheduled_reminders.sql` adds owner-readable,
  non-user-writable job and per-subscription delivery ledgers. Trigger-owned
  synchronization handles create/reschedule/status exit, preference enable/
  disable, offset changes, and existing-row backfill. Schedule-version,
  notification, and delivery identities are deterministic.
- Only service role can execute the bounded `SKIP LOCKED` claim and exact-lease
  finalize RPCs. The server-only background client performs no direct table
  operations. The manual POST endpoint fails closed behind the separate
  `WATCHFLOW_SCHEDULER_SECRET`; normal authenticated application flows and RLS
  are unchanged.
- Claims recheck the current owner, future schedule, exact instant/timezone,
  reminder preference, push preference, and active subscriptions. Jobs use
  bounded batches, leases, five job claims, and three delivery attempts.
  Confirmed 404/410 subscriptions are removed; transient responses use bounded
  backoff; ambiguous outcomes stop to avoid duplicate push. Deleted owners/
  movies cascade and changed/disabled schedules skip safely.
- Focused Part 18I coverage passes 10 files/49 tests. The exact `npm test`
  launcher is blocked during config loading by this Windows host's known
  `spawn EPERM`; the documented native-loader, single-worker full equivalent
  passes 114 files/985 tests. ESLint, direct TypeScript, `git diff --check`, and
  the 276-artifact client-secret scan pass. The production bundle compiles
  successfully before the host blocks Next's post-compile TypeScript worker
  with the same `spawn EPERM`; the build is therefore not recorded as fully
  passed. The migration and manual watchflow-dev executor acceptance remain
  pending and must not be represented as applied or passed.

## 2026-09-28 Part 18H Contextual Link Browser Synchronization — LOCAL FIX

- GitHub run `36351659127` used branch commit `0b06a9b`. The notification
  producer acceptance and Part 18H loading/empty-state browser case passed.
  The category case completed preference persistence, disabled-category
  suppression, status mutation, and resumed notification creation before its
  contextual link pathname assertion failed on all three attempts.
- The Playwright trace resolves the clicked `View details` element to an anchor
  with `/watch-next?notification=<id>&notificationSource=center`. There is no
  enclosing form or card click handler. The click started a same-origin
  `/watch-next` React Server Component fetch with both context parameters; the
  fetch returned HTTP 200. In the first attempt, the click completed at trace
  time 55795 ms, the pathname was read at 55797 ms, and the contextual fetch
  completed later. Test cleanup then navigated to the library, cancelling the
  opportunity to observe the completed route. This is a QA synchronization
  defect; the trace does not show an incorrect database path, presentation
  mapping, rendered anchor, click target, or intercepted click.
- The guarded test now selects and asserts the notification row's exact
  `action_path` (`/watch-next`), retains its exact rendered href checks, and
  waits for the complete same-origin contextual URL after the click before
  reading the pathname. It preserves the existing origin, pathname, query,
  read-state, category, isolation, and browser diagnostic assertions. No
  timeout, browser skip, application behavior, schema, migration, or RLS change
  was made. Final guarded browser acceptance awaits a CI rerun.
- Focused Part 18H tests pass 10 files/62 tests. The full documented Windows
  native-loader fallback passes 108 files/960 tests. ESLint, direct TypeScript,
  `git diff --check`, and the 272-artifact client-secret scan pass. The exact
  `npm test` command is blocked before loading tests by the Windows host's
  `spawn EPERM`; the production bundle compiles before the same restriction
  blocks Next's post-compile worker, and local Playwright is blocked before
  browser startup. GitHub CI remains the final full-command, build, and guarded
  browser acceptance gate.

## 2026-09-28 Part 18H CI Movie-Action Stream Lifecycle Repair — LOCAL FIX

- GitHub run `36274427993` passed the pinned watchflow-dev preflight, guarded
  database integration, full static/unit/build gates, the Part 18C producer
  acceptance, and the Part 18H loading/empty-state case. The category case then
  failed deterministically because `Movie details saved.` never rendered and
  the form remained disabled at `Saving...`.
- All five captured movie-management Server Action requests returned HTTP 200
  headers in 0.5–1.2 seconds. Fresh library renders after the failed assertions
  showed the exact requested durable status (`Saved`/`want_to_watch` or `Watch
  Next`), proving the mutations committed. The action owner remained mounted;
  the streamed action response was cancelled before `useActionState` consumed
  its success result. This is a product response-lifecycle defect, not a slow
  database, stale success copy, duplicate submission, invalid fixture state,
  or timeout defect.
- The shared notification invalidator synchronously invalidated
  `/notifications`, causing every affected movie response to advertise action
  revalidation and race the returned action state. Both notification-feed and
  root-layout invalidation now run through `after()`, matching the existing
  deferred private-data revalidation design and allowing the current response
  to finish before future reads are invalidated.
- Durable notification insertion remains synchronous and authoritative.
  Best-effort Web Push delivery now starts with the authenticated request
  context but is retained by `after()` without being awaited by the user
  mutation. Immediate rejection is handled, and no worker, scheduler, service
  role, client sender, RLS/policy, or schema change was introduced.
- The disabled Watch Next category was persisted across reload and a guarded
  post-run watchflow-dev read found zero matching `movie_status_transition`
  rows for the controlled movie. Category suppression therefore worked and no
  push dispatch was reached in the failing transition. The browser test now
  polls the exact owner-scoped `user_movies.status` after every controlled
  transition while retaining its exact feedback, suppression, resumption,
  duplicate, badge, isolation, and diagnostics assertions.
- Focused Part 18H/notification/revalidation coverage passes 14 files/97 tests;
  the narrower changed-area suite passes 4 files/35 tests. ESLint, direct
  TypeScript, `git diff --check`, and the 272-artifact client-secret scan pass;
  the documented native-loader fallback passes the full 108-file/960-test
  suite. The ordinary full Vitest launcher and local Playwright runner remain
  blocked at process startup by this Windows host's `spawn EPERM`. The
  production bundle compiles successfully before the same host restriction
  blocks Next's post-compile TypeScript worker. GitHub CI must rerun the exact
  full-suite command, production build, and guarded browser acceptance for
  final evidence.

## 2026-09-27 Part 18H CI Push-Click CSP-Compatible Acceptance — LOCAL FIX

- GitHub run `36267633251` reached the guarded Part 18H notification-center
  browser suite. The loading/empty-state case passed. The push-click case failed
  identically on all three attempts before any URL assertion because its
  `page.evaluate` callback constructed the fetched service-worker function with
  `new Function`.
- Production correctly sends `script-src 'self' 'unsafe-inline'` without
  `unsafe-eval`. Chromium therefore rejected the test's dynamic code generation
  with `EvalError`. This is a QA implementation defect, not a service-worker,
  push-navigation, CSP, browser, or application defect. The CSP remains
  unchanged and is not weakened.
- Acceptance still waits for the registered service worker, then retrieves the
  exact shipped `/sw.js` from the same application origin. It now evaluates only
  the extracted `internalNotificationUrl` implementation in a time-bounded,
  isolated Node VM and retains the source assertions proving the notification-
  click handler passes its candidate through that guard before navigation.
  Internal path/query/hash context must remain unchanged; absolute and protocol-
  relative external URLs must resolve to `/notifications`.
- The supplied timestamps also show the category case was not skipped by the
  later push-click failure. It ran for about 18 seconds and invoked its own
  runtime skip after finding all four original movie candidates already in QA
  User B's library. The candidate set is now wider, touches no pre-existing
  owned movie, and removes only a movie added by this test. If no isolated
  candidate exists, the case fails explicitly instead of silently weakening
  browser coverage.
- Focused push/PWA/browser-lifecycle coverage passes 3 files/18 tests. The
  ordinary full Vitest launcher hit this Windows host's known config-process
  `spawn EPERM`; the documented native-loader/single-worker equivalent passes
  108 files/957 tests. ESLint, direct TypeScript, `git diff --check`, and the
  272-artifact client-secret scan pass. The production bundle compiles before
  the host blocks Next's post-compile TypeScript worker with `spawn EPERM`, and
  local Playwright is blocked before browser startup by the same restriction.
  Guarded GitHub CI must supply final browser/build proof. No application code,
  service worker, CSP, schema, migration, RLS/Auth policy, target guard,
  deployment, push, merge, or Production state changed.

## 2026-09-27 Part 18H CI Completed-Action Diagnostic Correlation — LOCAL FIX

- GitHub run `36264250792` executed commit `39eee9b` in the guarded Ubuntu/
  Chrome watchflow-dev workflow. Target/schema preflight, focused Part 18H
  coverage, guarded database integration, full Vitest, ESLint, TypeScript,
  diff check, production build, client-secret scan, Chrome installation, the
  notification empty state, and notification RLS all passed. The serial Part
  18C browser step failed only its read-action and notification-settings final
  diagnostic audits; later serial producer cases were skipped and are not
  product failures.
- All three read-action traces complete the exact `2 -> 1 -> 1 -> 0 -> 0`
  owner-scoped database sequence, exact feed state, both navigation badges,
  reload persistence, and two-user isolation. Mark-one and mark-all each issue
  exactly one same-origin `Next-Action` POST. There is no duplicate submission,
  `router.refresh()`, component teardown, or navigation before the abort. Each
  affected response is HTTP 200 `text/x-component`; completed retries contain
  the expected 144/146-byte action result while the complementary response may
  be reported aborted after React has already applied the same result.
- The settings traces independently disprove form unmount as the cause. Each
  attempt sends exactly one POST, keeps the form mounted, performs no refresh
  or navigation, renders `Notification preferences saved.`, and then records
  the HTTP 200 action stream as aborted. The earlier mounted-form repair was
  safe but could not control this framework-owned race between server EOF and
  cancellation of the remaining Flight reader after the action return value is
  decoded.
- Diagnostics still record every browser failure. A failed request is eligible
  for completed-action correlation only when the exact Playwright `Response`
  object is explicitly confirmed after the expected UI and direct database
  transition. Confirmation requires an aborted POST fetch, a `Next-Action`
  request header, a 2xx `text/x-component` response, the expected exact route,
  and the current same origin. Any other abort, route, response, request,
  console error, or network failure remains unexpected; there is no generic
  pathname or aborted-request whitelist.
- The notification-settings case now additionally proves its owner-scoped row
  changed by comparing `user_preferences.updated_at` immediately before and
  after the successful save. The read case retains direct fixture-ID database
  assertions at every stage before correlating either exact response.
- One attempt also captured an aborted `GET /dashboard` initiated by the QA
  login navigation before scenario monitoring began. The authenticated fixture
  already excluded login itself from the scenario audit, but the late request
  termination crossed that boundary. Waiting for post-login network idle before
  attaching the monitor drains only that pre-scenario traffic; general scenario
  diagnostics and browser coverage remain unchanged.
- Focused notification coverage passes 18 files/101 tests. The ordinary full
  Vitest launcher hit this Windows host's known config-process `spawn EPERM`;
  the documented native-loader/single-worker equivalent passes 108 files/956
  tests. ESLint, direct TypeScript, `git diff --check`, and the 272-artifact
  client-secret scan pass. The production bundle compiles successfully before
  the host rejects Next's post-compile TypeScript worker with `spawn EPERM`.
  Focused local Playwright is likewise blocked before browser startup, so the
  guarded GitHub workflow must provide final browser acceptance.
- No application behavior, notification persistence, schema, migration, RLS/
  Auth policy, target guard, CI secret mapping, timeout, deployment, commit,
  push, merge, or Production state changed.

## 2026-09-26 Part 18H CI Server Action Transport Lifecycle Repair — LOCAL FIX

- GitHub run `36261749310` executed commit `2cb62a0` in the guarded Ubuntu/
  Chrome watchflow-dev workflow. Every non-browser gate and the notification
  empty-state, RLS, settings, exact read/unread, badge, reload-persistence,
  owner-isolation, and direct database-state assertions passed. The remaining
  failure was solely the strict browser audit recording one aborted HTTP 200
  `POST /notifications` Server Action stream on each of three attempts.
- Traces contain exactly one POST per click and no client `router.refresh()`.
  Both mark-one and mark-all mutate successfully, return an action result, and
  reconcile the expected UI before the test's later database check and reload.
  There is no duplicate submission and the reload is not the cancellation
  source.
- The two stable Next-Action IDs identify the sequence precisely. On attempts
  zero and two, mark-one returned HTTP 200 but its response body was truncated
  after success while mark-all completed normally. On retry one, mark-one
  completed normally and mark-all's HTTP 200 body was truncated after success.
  In each case the truncated action was the one whose successful callback made
  the feed immediately replace and unmount that action's `useActionState` form.
  Chromium then reported the still-streaming fetch as aborted even though the
  owner-scoped database write and product state had completed.
- Notification reconciliation still occurs only after a successful Server
  Action. The per-row and mark-all action components and form elements now stay
  mounted after success; they become hidden and disabled while the canonical
  `Read` label, feed count, and both navigation badges update. This lets React/
  Next finish consuming the action stream without retaining an interactive
  duplicate control. Error behavior is unchanged.
- Strict general request-failure diagnostics remain unchanged. There is no
  `/notifications` exception, aborted-request whitelist, timeout increase,
  skipped test, weakened assertion, router refresh, schema/RLS/Auth change, or
  Production access.
- Focused notification/lifecycle coverage passes 7 files/43 tests. The default
  Vitest config subprocess is blocked by this Windows host's `spawn EPERM`; the
  native-loader fallback passes 108 files/955 tests. ESLint, direct TypeScript,
  `git diff --check`, and the 272-artifact client-secret scan pass. The
  production bundle compiles successfully before the same host blocks Next's
  post-compile TypeScript worker. Local Playwright is blocked before browser
  launch, so guarded GitHub CI must supply final transport/browser acceptance.

## 2026-09-26 Part 18H CI Notification Read Convergence Repair — LOCAL FIX

- GitHub run `36255874585` executed commit `1cbf2ff` in the guarded Ubuntu/
  Chrome watchflow-dev workflow. The pinned target/schema preflight, focused
  Part 18H tests, guarded database integration, full Vitest, ESLint, TypeScript,
  diff check, production build, client-secret scan, Chrome installation, empty-
  state browser case, RLS browser case, and notification-settings browser case
  passed. Only the serial read-action browser case failed; later producer cases
  were skipped by Playwright's serial contract and are not product failures.
- All three retained attempts prove fixture ordering was correct: the guarded
  rows were inserted before the full `/notifications` navigation, and the first
  rendered tree contained both QA User B rows and exactly two unread badges.
  This was not a fixture-after-render race or an incorrect assertion target.
- The mark-one Server Action returned `Notification marked as read.`. Its
  immediately following `/notifications?_rsc=...` response contained the
  durable updated row as `Read`, the other row unread, and both layout/feed
  counts at one. React/Next did not merge that fresh streamed payload into the
  mounted action/feed tree, whose DOM remained at two. On the complementary
  retry, mark one converged, mark all returned `1 notification marked as read.`,
  and the mounted DOM remained at one. The owner-scoped writes and fresh server
  reads were correct; the unreliable boundary was client `router.refresh()`
  reconciliation after a streamed `useActionState` response.
- A successful read action now updates the mounted feed row and unread count
  from its explicit action result, then broadcasts that exact count to both
  desktop and mobile navigation badges. Error results make no optimistic state
  change. Request IDs still prevent duplicate success callbacks. A hard reload
  remains in acceptance as the independent durable database/RLS persistence
  check; the fix does not replace persistence with browser-only state.
- The guarded read-action browser case now also queries only its exact seeded
  QA User B fixture IDs after seed, mark one, reload, mark all, and final reload.
  It requires unread counts `2 -> 1 -> 1 -> 0 -> 0`, proving database state
  separately from the exact feed and two navigation-badge assertions.
- No producer, dispatcher, Web Push behavior, schema, migration, RLS/Auth
  policy, service-role browser path, target guard, diagnostic, assertion,
  timeout, credential mapping, deployment, or Production state changed.
- Focused notification/lifecycle coverage passes 7 files/43 tests. The default
  Vitest launcher was attempted and hit this Windows host's config-process
  `spawn EPERM`; the native-loader fallback passes the full 108-file/955-test
  suite. ESLint, direct TypeScript, `git diff --check`, and the 272-artifact
  client-secret scan pass. The production bundle compiles successfully before
  the host rejects Next's post-compile TypeScript worker with `spawn EPERM`.
  Local Part 18C/18H Playwright is blocked at the same process-launch boundary,
  so guarded GitHub CI must supply the final browser acceptance evidence.

## 2026-09-26 Part 18H CI Read-Action Lifecycle Repair — LOCAL FIX

- GitHub run `36250938521` executed commit `4308008` on the guarded Ubuntu/
  Chrome watchflow-dev workflow. Target/schema preflight, focused tests, guarded
  database integration, full Vitest, ESLint, TypeScript, diff check, production
  build, client-secret scan, and Chrome installation all passed before the Part
  18C serial browser step.
- Retained traces prove the read-action POST itself returned HTTP 200 in roughly
  half a second as a chunked `text/x-component` response with the expected
  Next-Action revalidation marker and no network failure. Playwright's
  `response.finished()` nevertheless remained unresolved until the page closed.
  It is therefore not a valid completion primitive for this streamed Server
  Action path.
- The CSV import was not stalled: upload, mapping, TMDB match, confirmation,
  import completion, notification-row inspection, and notification-page render
  all completed in seconds. The first stalled operation was the subsequent
  `Mark CSV import complete as read` call at the same `response.finished()`
  helper line. The `removeControlledMovie` stack appeared only after the
  300-second timeout closed the page and entered `finally` cleanup.
- Browser mutation synchronization now matches the exact current-path POST with
  a `Next-Action` request header, verifies its HTTP status, and uses the requested
  product outcome (success/error UI, URL, or refreshed visible state) as the
  deterministic completion signal. It no longer waits on Playwright's unreliable
  streamed-response completion object. Network-abort diagnostics remain active
  and strict.
- Notification read actions no longer invalidate their own active Server
  Component tree from inside the action response. After a successful owner-
  scoped action state arrives, the client performs one guarded `router.refresh()`;
  the fresh RLS reads update feed rows, unread count, and shell badge together.
  Errors do not refresh, and request IDs prevent duplicate refreshes.
- The fix changes no producer, CSV import, dispatcher, Web Push, migration,
  schema, RLS/Auth policy, secret usage, target guard, or CI safety check.
  Production was neither read nor modified.
- Focused notification/lifecycle coverage passes 7 files/44 tests; full Vitest
  passes 108 files/955 tests. ESLint, direct TypeScript, `git diff --check`, and
  the 272-artifact client-secret scan pass. The production build compiles, then
  this Windows host rejects Next's post-compile worker with `spawn EPERM`.
  Local Part 18C and Part 18H Playwright attempts fail at the same host-level
  process-launch boundary before browser discovery, so GitHub CI must provide
  the final browser/build acceptance evidence.

## 2026-09-26 Part 18H CI Browser Failure Repair — LOCAL FIX

- GitHub run `36239991730` passed the pinned watchflow-dev/schema preflight,
  guarded Part 18H database integration, focused and full Vitest, ESLint,
  TypeScript, diff check, production build, client-secret scan, and Chrome
  installation. The existing Part 18C browser suite then reported four
  repeatable failures; no Production endpoint was used or changed.
- Notification mutations synchronously invalidated the root layout while their
  Server Action response was still streaming. That broad refresh could remount
  an active movie or notification action subtree before React exposed its
  `useActionState` feedback. Notification feed invalidation remains immediate,
  while root-layout unread-badge invalidation now runs through Next `after()` so
  it occurs after the response without weakening freshness or ownership.
- CI screenshots showed movie and custom-list producer buttons still pending.
  The Web Push adapter had no transport timeout, so a stale or unreachable push
  endpoint could keep a successful owner-scoped mutation's Server Action stream
  open indefinitely. Web Push now has a five-second transport bound; timeout is
  a transient best-effort delivery failure, never an application mutation
  failure, and expired-endpoint cleanup behavior is unchanged.
- The browser mutation helper previously treated response headers as mutation
  completion. It now requires `response.finished()` before asserting UI,
  navigating, or auditing network failures. This makes a genuinely aborted
  action response fail at its source rather than being misclassified later.
- Notification-preference save had an unnecessary same-route revalidation that
  could replace its own success feedback and leave the POST stream cancelled
  when the test completed. The owner-scoped write remains unchanged; the action
  now returns its normal feedback without invalidating its active route.
- Custom-list addition intentionally keeps the add dialog open and refreshes
  the list after the user selects `Done`. The old acceptance expected a
  background remove button while the modal was still open. It now verifies the
  successful add, closes through the product's intended flow, waits for the
  canonical list URL, and then verifies membership. No list application
  behavior changed.
- Read and mark-all browser assertions now use the shared complete-response
  synchronization. No aborted request was whitelisted, no timeout was loosened,
  and console/network diagnostics remain strict. Part 18H's corresponding read
  check uses the same contract.
- The retained CI trace identified the redacted dashboard warning as Chromium's
  advisory that a Next-generated `.woff2` preload was unused after QA navigated
  away immediately. Diagnostics now assign only that exact two-condition message
  a narrow expected-advisory category; hydration, React, network, and all other
  runtime warnings remain failures.
- Focused affected tests pass 10 files/75 tests. Full Vitest passes 108
  files/954 tests with the native-loader fallback. ESLint, direct TypeScript,
  `git diff --check`, and the 272-artifact client-secret scan pass. An existing
  Part 18B migration contract was made newline-agnostic so it passes on both
  Windows CRLF and Linux LF checkouts.
- Local Part 18C and Part 18H Playwright attempts are still blocked before test
  discovery by the Windows host's `spawn EPERM`. The production build compiles
  successfully and is blocked only when Next starts its post-compile worker for
  the same reason. GitHub CI must be rerun for browser and complete build proof.
- No schema, migration, RLS/Auth policy, target guard, service-role browser
  path, credential mapping, deployment, commit, merge, push, or Production
  change was made.

## 2026-09-26 Part 18H CI Preflight Repair — LOCAL FIX

- Root cause: the original CI preflight placed the opaque Supabase publishable
  key in both `apikey` and `Authorization: Bearer`. The Bearer header is an Auth
  token/JWT position, so the request could be rejected before PostgREST returned
  the development OpenAPI document. This was a preflight credential-transport
  defect, not evidence of a missing Part 18H migration.
- The workflow mappings were already correct: the development URL feeds both
  the configured and independently expected URL variables, the development
  publishable key remains available to the application/browser tests, and the
  development secret maps only to server-side `SUPABASE_SECRET_KEY`. The pinned
  project ref remains unchanged.
- The preflight now sends only `SUPABASE_SECRET_KEY` in the server-side
  `apikey` header and performs four zero-row `user_preferences` selects, one for
  each Part 18H column. It no longer depends on OpenAPI visibility for the anon
  role and does not add an Authorization header, read user rows, mutate data,
  bypass application ownership checks, or change RLS/schema/migrations.
- Failure output is deliberately bounded and sanitized: missing variable,
  invalid URL, wrong project, authentication failure, permission failure,
  missing named Part 18H column, unavailable REST table, upstream server
  failure, unexpected status, and network failure. Provider response bodies,
  URLs, credentials, and private data are never printed.
- A focused contract suite verifies the eight GitHub secret mappings and pinned
  development ref, fail-closed environment behavior, exact secret-only request
  headers, the four direct column probes, sanitized HTTP categories, and
  sanitized network errors. It passes 1 file/10 tests. ESLint, direct
  TypeScript, and `git diff --check` pass.
- A local live rerun was not possible because this workspace process does not
  have `SUPABASE_SECRET_KEY`; the script failed safely before making a request.
  GitHub Environment secrets remain the intended execution source. No secret
  rename or value change is required if the existing
  `WATCHFLOW_DEV_SUPABASE_SECRET_KEY` is the current watchflow-dev secret.
- Production was not contacted or modified. No migration, RLS/Auth policy,
  deployment, commit, merge, or push occurred.

## 2026-09-26 Part 18H CI Browser Acceptance Handoff — BLOCKED PENDING RUN

- Added a manual-only `.github/workflows/part18h-live-acceptance.yml` job for an
  Ubuntu GitHub-hosted runner with Node 22, production Next server, Playwright
  Chrome, one worker, no retries beyond the repository default, and a
  non-cancelling `part18h-watchflow-dev` concurrency lock. It does not run on a
  push or pull request automatically and is assigned to the `watchflow-dev`
  GitHub Environment.
- `scripts/verify-part18h-ci-target.mjs` fails closed before tests unless the
  environment is explicitly development, the configured and independently
  expected Supabase URLs match, the hostname contains the pinned watchflow-dev
  project ref, every required QA variable exists, and PostgREST exposes all
  four Part 18H preference columns. It prints no credential or URL values.
- The workflow needs these GitHub Environment secrets:
  `WATCHFLOW_DEV_SUPABASE_URL`,
  `WATCHFLOW_DEV_SUPABASE_PUBLISHABLE_KEY`,
  `WATCHFLOW_DEV_SUPABASE_SECRET_KEY`,
  `WATCHFLOW_DEV_TMDB_READ_ACCESS_TOKEN`,
  `WATCHFLOW_DEV_QA_USER_A_EMAIL`,
  `WATCHFLOW_DEV_QA_USER_A_PASSWORD`,
  `WATCHFLOW_DEV_QA_USER_B_EMAIL`, and
  `WATCHFLOW_DEV_QA_USER_B_PASSWORD`. The secret key is available only to the
  server-side preflight/test process and is not exposed to browser code.
- The existing guarded Part 18C browser suite remains the source of browser
  coverage for feed rendering, empty state, mark-one/mark-all, badge and refresh
  persistence, CSV/status/list producers, duplicate counts, RLS/anonymous
  denial, two-user isolation, console/network diagnostics, and exact fixture
  cleanup. It now captures, temporarily enables, and restores QA User B's four
  category preferences so shared fixture state cannot invalidate producer
  checks.
- New `e2e/part18h-notification-center.spec.ts` adds serial browser coverage for
  the route loading boundary, all four category controls and reload
  persistence, disabled Watch Next suppression, re-enabled creation, duplicate
  suppression, poster/category context, internal center-link navigation,
  read/badge refresh persistence, cross-user isolation, service-worker
  registration, and execution of the shipped push-click URL guard in Chromium.
  Its mutations use owner-authenticated application flows; the guarded secret
  client is limited to fixture inspection and exact cleanup.
- The workflow also runs focused Part 18H unit tests, the guarded live database
  integration, full Vitest, ESLint, direct TypeScript, `git diff --check`, a
  production build, and the client-secret scan before the two browser suites.
  Failed browser runs retain only the existing redacted Playwright diagnostics
  for seven days.
- Local static validation of the new harness passes: Playwright discovers three
  Part 18H tests; focused tests pass 9 files/52 tests; the full native-loader
  fallback passes 106 files/939 tests; ESLint, direct TypeScript,
  `git diff --check`, and the 272-artifact client-secret scan pass. The exact
  `npm test` and the post-compile build worker remain blocked by local Windows
  `spawn EPERM`; the guarded integration is skipped without its explicit live
  opt-in. No CI/browser result is claimed because the user prohibited commit,
  push, and deployment, so GitHub Actions cannot see or execute the local
  workflow/spec.
- Production was neither read nor modified. No migration, RLS/Auth policy,
  service-role browser path, deployment, commit, merge, or push was added by
  this acceptance-harness work.

## 2026-09-26 Part 18H Guarded Live Acceptance — FAIL (BROWSER BLOCKED)

- The linked Supabase metadata identifies project ref
  `ckwadpmvxieekjlsfcks` as `watchflow-dev`. Its ref matches the configured
  Supabase hostname, `E2E_TARGET_ENV` is `development`, and the configured URL
  exactly matches the separately pinned expected URL. Production was not read
  or modified.
- Remote PostgREST OpenAPI confirms all four Part 18H category columns exist on
  `user_preferences`. Both QA users can read their own new fields, and an
  authenticated owner update succeeds under the existing RLS/column grants.
  No direct migration-ledger credential is configured, so verification is
  object-level rather than a claim about the hosted migration-history row.
- Guarded live database acceptance passes 1 file/2 tests. It disabled all four
  QA User B categories, confirmed reload persistence and QA User A isolation,
  re-enabled all four, and restored the exact original values. It also created
  three exact UUID fixtures, proved duplicate suppression, owner reads,
  mark-one/read persistence, mark-all/unread persistence, poster/context
  metadata, cross-owner isolation, and anonymous denial.
- Cleanup deleted only those three exact notification UUIDs and verified none
  remained. The preference test restored QA User B's exact pre-test category
  values. Preflight and post-test counts found no pre-existing QA notification
  rows; no movie/list/import browser fixture was created.
- The in-process Next development server reached Ready on loopback, but the
  normal Playwright runner could not launch a browser because the Windows host
  returned `spawn EPERM`. The available browser-control surface then explicitly
  denied localhost access. Policy prohibits an alternate browser workaround.
- Consequently, notification-center rendering, transient loading UI, settings
  browser toggles, live producer suppression/resumption through movie/list/
  import flows, contextual link clicks, push-click behavior, badge updates,
  refresh UI persistence, and browser console/network diagnostics remain
  unverified live. Static/integration coverage passes but cannot substitute for
  those requested browser checks; final Part 18H acceptance is FAIL.
- Focused tests pass 10 files/57 tests; full Vitest passes 106 files/939 tests
  through the native-loader fallback; ESLint, direct TypeScript, client-secret
  scan, and `git diff --check` pass. The exact `npm test`, Playwright, ordinary
  Next dev, and post-compile build worker paths are subject to the host's
  `spawn EPERM` restriction.
- No Production change, deploy, commit, merge, or push occurred.

## 2026-09-26 Part 18H Notification Center and User Experience — LOCAL IMPLEMENTATION

- The existing private `/notifications` center retains its bounded newest-first
  SSR/RLS feed, unread styling and badge, per-row mark-read action, mark-all
  action, and empty/error states. Part 18H adds a route loading skeleton,
  category labels, optional movie posters, and context-preserving internal
  action links. Pending button copy continues to expose mutation loading state.
- Four default-on, user-scoped categories cover movie status, Watch Next,
  custom-list additions, and CSV imports. The settings form validates and
  persists them on the existing `user_preferences` owner row. Before a trusted
  producer insert, a fresh cookie-bound `auth.getUser()` result must match the
  verified event owner and the category is read through that owner's RLS
  client. Disabled categories create neither an in-app row nor a push attempt;
  authentication/preference read failure fails closed without failing the
  originating movie/list/import mutation.
- Migration `202609260002_part_18h_notification_categories.sql` adds only the
  four boolean preference columns and narrow authenticated INSERT/UPDATE column
  grants. Defaults are true to preserve existing behavior. It creates no table,
  policy, RLS change, function, trigger, service-role path, or background work.
  Its four columns are now verified remotely on watchflow-dev; Production was
  not inspected or modified.
- Trusted movie producers now store category, movie title, and optional TMDB
  poster path in bounded notification metadata. Push payloads carry the
  notification ID, category, movie title, allowlisted image URL when available,
  and an internal action URL containing notification/source context. CSV import
  remains non-movie-specific.
- Both notification-center and push action URLs preserve existing query/hash
  state and append notification context. The service worker accepts only a
  single-slash same-origin route without backslashes, falls back to
  `/notifications`, permits images only from the fixed TMDB image origin, and
  opens/focuses a WatchFlow window. No external click navigation is possible.
- Ordinary feed reads, read-state RPCs, category preference reads/writes, and
  subscription operations remain on authenticated clients under existing RLS.
  The dispatcher accepts no owner ID. No generic browser insert, service-role
  key, email, scheduler, new worker backend, or Production change was added.
- Focused Part 18H tests pass 10 files/74 tests. Full Vitest passes 106
  files/939 tests through the native config/thread-pool fallback. The exact
  `npm test` command was attempted first, but this Windows host rejected Vite's
  config subprocess with `spawn EPERM` before discovery. ESLint, direct
  TypeScript, `git diff --check`, and the 272-artifact client-secret scan pass.
- The production build compiled successfully, then the host rejected Next's
  post-compile TypeScript worker with `spawn EPERM`. Direct TypeScript passed,
  but no complete build PASS is claimed.

## 2026-09-26 Part 18G Notification Trigger Integration — LOCAL IMPLEMENTATION

- The existing trusted notification producers are the single trigger boundary.
  After a deterministic notification upsert reports a newly created durable
  row, the producer invokes the Part 18F dispatcher with fixed presentation
  data. A conflict-ignore duplicate returns no row and therefore performs no
  second delivery attempt.
- Movie status changes now cover Scheduled to Watching and Watching to Watched;
  entry into Watch Next uses that same status-transition producer. Successful
  custom-list membership additions use the custom-list producer. Existing
  mutation adapters invoke these producers only after their authenticated,
  owner-scoped database mutation succeeds.
- The database notification remains authoritative. Dispatcher, configuration,
  subscription, and Web Push failures are contained after notification
  persistence and never convert an already-successful user mutation into a
  failure. No delivery call occurs when notification persistence fails or an
  event is idempotently suppressed.
- The delivery dispatcher continues to freshly derive the owner from the
  cookie-bound server Auth context and reads subscriptions through the owner's
  SSR client under RLS. Trigger integration adds no browser sender, browser
  owner ID, generic notification creation endpoint, service-role shortcut,
  policy change, worker, scheduler, retry job, or email path.
- A focused producer-to-dispatcher integration suite keeps both application
  layers real and mocks only Supabase/Web Push boundaries. It verifies status,
  Watch Next, and custom-list payload delivery, duplicate suppression, and
  non-fatal delivery failure. The suite passes 1 file/4 tests; the combined
  affected mutation/producer/dispatcher set passes 7 files/71 tests.
- Full Vitest passes 104 files/931 tests. ESLint, direct TypeScript, and
  `git diff --check` pass. The production build compiled successfully, then
  this Windows host rejected Next's post-compile TypeScript worker with
  `spawn EPERM`; direct TypeScript passed, but no complete build PASS is
  claimed.
- No schema, migration, RLS, Production, deployment, commit, merge, or push
  change occurred.

## 2026-09-26 Part 18F Notification Delivery Pipeline — LOCAL IMPLEMENTATION

- Newly created trusted system notifications now enter a request-driven
  dispatcher. Duplicate/idempotent producer attempts with no new notification
  row do not dispatch, so the existing deterministic notification IDs also
  suppress duplicate push delivery.
- The dispatcher creates the cookie-bound SSR client, freshly verifies the
  current user with `auth.getUser()`, checks that owner's push preference, and
  reads only that owner's `push_subscriptions` rows through existing RLS. It
  accepts no owner ID and uses no admin/service-role client. Notification row
  creation remains the only narrow secret-client operation.
- `lib/push/web-push-adapter.ts` is the isolated server-only delivery boundary.
  It uses `web-push` with the existing public VAPID key plus server-only
  `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT`. The private key is never returned to
  a component, Server Action payload, service worker, or browser bundle.
- Delivery occurs synchronously after a durable notification is newly created.
  There is no worker, scheduler, cron, outbox, background job, background sync,
  or email path. Delivery/configuration/provider failures are best-effort and
  never convert the already-successful originating mutation or durable in-app
  notification into a failure.
- Subscription cleanup remains authenticated and owner-scoped. Locally expired
  subscriptions are removed without sending. Provider HTTP 404 and 410 results
  remove only the exact failed subscription IDs; transient errors and unexpected
  adapter failures retain subscriptions for a later real event. Cleanup failure
  is contained and redacted.
- Focused push/notification verification passes 12 files/53 tests, covering
  fan-out, preference opt-out, ownership filters, payload mapping, duplicate
  suppression, VAPID signing, transient failure retention, 404/410 removal,
  local expiration removal, and continued delivery after an adapter exception.
- Full Vitest passes 103 files/927 tests through the native config/thread-pool
  fallback. The exact `npm test` command was attempted first, but this host
  rejected Vite's config subprocess with `spawn EPERM` before test discovery.
  ESLint, direct TypeScript, `git diff --check`, and the 272-artifact enhanced
  client-secret scan pass; the scanner now treats `VAPID_PRIVATE_KEY` as a
  forbidden browser-artifact name and configured value.
- The production build compiled successfully, then the host rejected Next's
  post-compile TypeScript worker with the same `spawn EPERM`. Direct TypeScript
  passed, but no complete build PASS is claimed.
- No schema, RLS, Auth policy, browser sending, Production, deployment, commit,
  merge, or push change occurred.

## 2026-09-26 Part 18E Playwright Feedback Blocker Repair — LOCAL FIX

- The failing acceptance clicked Enable but never observed the returned success
  text. The push Server Action imperatively returned a result to the Client
  Component while also calling `revalidatePath("/settings/notifications")`.
  That same-response route refresh could replace the settings tree before its
  local `setEnabled`, subscription-state, and `setMessage` updates became
  visible.
- The push actions no longer revalidate their own active route. Save/disable
  persistence remains authoritative in the same owner-derived, authenticated
  RPCs. The mounted client now consumes the action result directly and renders
  the exact success or controlled error message; a later visit reads the saved
  preference normally through the existing SSR/RLS path.
- A development-target-guarded QA User B probe called the installed save RPC
  with one unique synthetic HTTPS subscription. It succeeded and returned a
  UUID, proving the installed migration, grants, RLS, preference upsert, and RPC
  return shape. Cleanup deleted only that endpoint and restored the exact prior
  push preference. The configured public VAPID key also decodes to the required
  65-byte uncompressed P-256 public key.
- Regression coverage now asserts that imperative push actions return their
  exact success copy without same-route revalidation and that the client applies
  the returned message and enabled/subscribed state.
- `npx vitest run --configLoader native` passes 101 files/917 tests, ESLint and
  direct TypeScript pass, and `git diff --check` passes. The requested default
  `npm test` command was attempted twice but this host rejected Vite's config
  subprocess with `spawn EPERM`; the native config loader ran the same suite
  successfully. The production bundle compiled successfully before the host
  rejected Next's post-compile TypeScript worker with the same error.
- The exact Playwright command was attempted after the repair, but the host
  rejected browser/server subprocess startup with `spawn EPERM` before test
  discovery. No test was skipped or weakened, and no live browser PASS is
  claimed. Production was untouched.

## 2026-09-26 Part 18E Push Notification Foundation — LOCAL IMPLEMENTATION

- Migration `202609260001_part_18e_push_notification_foundation.sql` adds a
  disabled-by-default `user_preferences.push_notifications_enabled` flag and a
  private `push_subscriptions` table containing only the browser endpoint,
  Push API key material, optional expiration/user-agent metadata, owner, and
  audit timestamps. HTTPS, length, and base64url constraints reject malformed
  subscription data.
- SELECT, INSERT, UPDATE, and DELETE policies compare `user_id` to
  `auth.uid()`. Two security-invoker RPCs derive ownership internally: one
  saves/refreshes a subscription and enables the preference; the other disables
  the preference and removes only the authenticated owner's subscriptions.
  Neither RPC accepts a user ID. No admin client, service-role shortcut, or
  cross-user subscription access was added.
- The notification settings page has an explicit, accessible browser permission
  flow. Permission is requested only after the user presses Enable. The client
  waits for the existing service worker, subscribes with the configured public
  VAPID key, and sends the browser-produced endpoint and keys to a freshly
  authenticated Server Action. Disable removes the owner's stored subscriptions
  before unsubscribing the current browser.
- Only `NEXT_PUBLIC_VAPID_PUBLIC_KEY` is configured because this milestone has
  no sender. No VAPID private key enters browser code. There is no push delivery
  service, scheduler, worker, background sync, email, or weekly summary.
- The service worker accepts a future push event, bounds title/body lengths,
  fixes icon paths, restricts click navigation to same-origin relative paths,
  and never writes push payloads to Cache Storage. Existing static-only caching
  and network-only private navigation remain unchanged.
- Migration/RLS, persistence, Server Action, permission-flow, VAPID, and worker
  focused coverage passes 15 files/89 tests; full Vitest passes 101 files/916
  tests. ESLint, direct TypeScript, `git diff --check`, and the 528-artifact
  client-secret scan also pass. The production build compiled successfully,
  then the host rejected Next's TypeScript subprocess with `spawn EPERM`.
- The guarded serial browser suite
  is in `e2e/part18e-push.spec.ts`; it enables a real browser subscription,
  proves owner read and second-user read/delete isolation, verifies the stored
  preference, disables/unsubscribes, and performs exact authenticated cleanup.
  It is guarded by the development target, both QA identities, and a configured
  public VAPID key. Live acceptance requires applying the new migration to
  watchflow-dev first. The integration and Playwright commands were attempted,
  but the host rejected each runner before test discovery with `spawn EPERM`;
  no remote mutation occurred and no live acceptance pass is claimed.
- Production was untouched. No deployment, migration application, commit,
  merge, or push occurred.

## 2026-09-26 Part 18D PWA Foundation — IMPLEMENTED, BROWSER RUN BLOCKED

- The App Router now publishes a typed `/manifest.webmanifest` contract with
  WatchFlow name, description, standalone display mode, `/dashboard` start URL,
  dark theme/background colors, and dedicated 192px, 512px, maskable, and Apple
  touch icons. Root metadata and viewport theme configuration point to those
  public assets.
- A small Client Component registers `/sw.js` at root scope after page load.
  Registration failure is contained so this progressive enhancement cannot
  make the authenticated application unavailable.
- The service worker precaches only the generic offline page and public brand
  icons. Runtime caching is allowlisted to same-origin Next static build assets,
  icons, and the favicon. Document navigation remains network-only and falls
  back to the generic offline shell only when the network request fails. It
  never stores navigation responses, API/RPC responses, Supabase traffic,
  sessions, notifications, library pages, or movie data.
- No push listener, background-sync listener, offline mutation queue, worker
  backend, Auth change, database change, or RLS change was introduced. Public
  PWA files are excluded from the Supabase cookie-refresh proxy matcher.
- Focused PWA contracts passed 5/5 and full Vitest passed 97 files/902 tests.
  ESLint, direct TypeScript, `git diff --check`, and the 272-artifact client
  secret scan passed. The build retry compiled successfully, then the host
  rejected Next's TypeScript subprocess with `spawn EPERM`; the first attempt
  was separately interrupted by an external Google Fonts fetch failure.
- Guarded serial browser acceptance is implemented in
  `e2e/part18d-pwa.spec.ts`. It checks manifest/icon delivery, service-worker
  control, the exact Cache Storage allowlist after authenticated private-route
  visits, offline fallback, and `/auth/sign-up` availability. The host rejected
  Playwright and direct Next dev-server startup before either could launch with
  `spawn EPERM`, so no browser result is claimed. The suite is read-only and
  creates no shared fixtures.
- Production was untouched. No deploy, database migration, merge, commit, or
  push occurred.

## 2026-09-25 Part 18C-3 Watch Next and Custom List Producers — PASS

- Watch Next entry continues through the existing trusted movie-status producer:
  a transition from any non-queue status to `watch_next` creates one fixed
  system notification. Priority changes, queue reorder, queue exit/removal, and
  library deletion do not invoke notification creation. Focused adapter tests
  explicitly cover these negative paths.
- Adding a movie to a custom list now produces `Added to custom list` through
  the existing server-only notification service. Both the list-detail batch
  picker and movie-detail membership reconciliation use the same path. The list
  adapter freshly authenticates with `auth.getUser()`, reads list/movie names
  and membership state through the owner's RLS client, performs the existing
  atomic RPC, and produces only memberships newly created by that successful
  mutation. Removals and list/list-item reorder do not notify.
- Custom-list notification IDs hash the verified owner and the database-created
  `list_movies.id`. Conflict-ignore insertion suppresses retries for the same
  membership, while a genuine removal and later re-add has a new membership ID
  and can create a new event. Browser input cannot supply notification owner,
  type, copy, action, source, or membership ID.
- No migration, notification grant, Auth policy, or RLS change was required.
  Authenticated users retain no notification INSERT access. No email, push,
  scheduler, worker, outbox, or summary behavior was added.
- Focused producer/list/library coverage passed 5 files/75 tests. Full Vitest
  passed 96 files/897 tests. Coverage includes creation, deterministic duplicate
  suppression, verified-owner payloads, existing-membership skips, removal and
  reorder exclusions, and notification-view revalidation only when additions
  occur. ESLint, direct TypeScript, `git diff --check`, the 523-file
  client-secret scan, and the Next 16.2.12 production build with 38 routes also
  passed; the build required one retry after a transient Google Fonts fetch
  failure.
- The guarded serial watchflow-dev notification suite passed its six existing
  groups in the combined run. The new custom-list group then passed 1/1 after a
  durable UI assertion correction: it created a controlled list membership,
  observed exactly one unread owner notification, proved removal created no
  second notification, persisted read state through refresh, and proved QA User
  A could not read QA User B's row. Exact movie, list, and notification fixtures
  were removed; preflight/teardown also target only tagged or orphaned controlled
  Part 18C fixtures.
- Production was untouched. No deployment, migration, commit, merge, or push
  occurred.

## 2026-09-24 Part 18C-1 Movie Status Producers — PASS

- The existing server-only notification service now produces fixed `system`
  notifications for exactly three owned transitions: Scheduled to Currently
  Watching, Currently Watching to Watched, and any non-queue status to Watch
  Next. Both movie-details management and authenticated bulk status mutations
  use the same producer path.
- Before mutation, the authenticated Supabase client captures only the owned
  `user_movies` row's status, `updated_at`, and shared movie title. Production
  occurs only after the existing atomic mutation succeeds. The verified session
  user is the notification owner; browser input cannot supply an owner,
  notification type, copy, action path, or producer event.
- Notification IDs are deterministic over verified owner, user-movie row,
  transition event, and the pre-transition `updated_at` version. Concurrent or
  retried delivery of one transition conflicts safely, while a later legitimate
  status cycle has a new version and can notify again. Producer read/write
  failures remain non-fatal to an already-successful movie mutation.
- No migration, grant, policy, or RLS change was needed. Authenticated browser
  clients still have no INSERT path; the narrow server-side producer remains
  the only creation boundary. No email, push, worker, scheduler, or summary
  behavior was added.
- Guarded serial watchflow-dev acceptance passed 6/6 in 2.9 minutes. It drove
  Saved to Watch Next, Scheduled to Currently Watching through the bulk UI,
  and Currently Watching to Watched; observed exactly the three expected rows;
  verified unread/read and refresh persistence; proved QA User A could not read
  QA User B's producer rows; reran anonymous/cross-owner RLS checks; and retained
  CSV producer, empty-state, settings, and badge coverage.
- Cleanup removed the exact created movie and producer notification IDs. The
  suite also removes only stale rows explicitly tagged by earlier Part 18C QA
  runs and orphaned controlled-transition rows left by an interrupted run; it
  does not delete unrelated QA or application data.
- Verification passed: Vitest 96 files/893 tests, ESLint, direct TypeScript,
  `git diff --check`, the 523-file client-secret scan, and the Next 16.2.12
  production build with 38 routes. Production was untouched and no deployment,
  commit, merge, or push occurred.

## 2026-09-24 Part 18C-1 CSV Import Producer — PASS

- CSV Import V2 is the first trusted system-notification producer. Each upload
  receives a browser-generated completion UUID, but the browser supplies no
  owner, notification type, title, body, or action path. The final import Server
  Action freshly validates the Auth user and invokes the producer only after a
  non-empty final batch completes with zero failed rows.
- The server-only notification service constructs fixed `system` content and
  `/library` action data. It uses the verified importing user's ID and a
  deterministic SHA-256-derived notification UUID over owner plus completion
  UUID. Conflict-ignore insertion makes retries of the same completion
  idempotent. Authenticated users retain no notification INSERT privilege and
  there is no generic notification creation action or RPC.
- A producer failure after movie rows are persisted does not falsely report the
  import as failed or encourage destructive retries. The completed import
  remains successful with a controlled warning stating only that its completion
  notification could not be created.
- Focused notification/import coverage passed 12 files/80 tests. It proves a
  successful final batch creates a notification, authentication/import/row
  failures create none, the producer receives only the verified importing user,
  intermediate batches do not notify, fixed content cannot be supplied by the
  browser, and the same owner/completion pair reuses one deterministic ID.
- Guarded serial watchflow-dev browser acceptance passed 5/5 in 1.6 minutes.
  It performed a real single-movie CSV Import V2 flow, observed exactly one
  unread `CSV import complete` notification for QA User B, marked it read,
  proved refresh persistence, retained the earlier empty-state/badge/two-user
  isolation/RLS/settings evidence, and reported no unexpected browser failures.
  The imported movie and exact service/producer notification fixtures were
  removed; guarded read-back found zero remaining Part 18C fixtures.
- Full verification passed: Vitest 96 files/887 tests, ESLint, direct
  TypeScript, `git diff --check`, the 523-file client-secret scan, and the Next
  16.2.12 production build with 38 routes. No new migration was required;
  Production was untouched and no deployment, commit, merge, or push occurred.

## 2026-09-24 Part 18C-1 Guarded Acceptance — FAIL

- The exact development target guard passed and linked migration history shows
  local/remote version `202609250001`. The pre-existing application schema
  contracts also passed against watchflow-dev. Production was not linked,
  contacted, migrated, or modified.
- The corrected serial Playwright run used one worker and passed 4/5 groups.
  QA User B opened `/notifications` and saw the empty state. Narrow service-side
  fixtures then proved individual mark-read, mark-all-read, unread badge changes,
  refresh persistence, and bidirectional two-user feed isolation. The settings
  page loaded and saved the existing QA User B preference values successfully.
  Browser diagnostics reported no unexpected console or network failures in
  the passing groups.
- Live RLS verification passed: anonymous notification reads were denied, each
  authenticated QA user selected only their own tagged rows, and QA User B's
  mark-read RPC returned false for QA User A's notification ID. Fixture setup
  used the server-side development QA boundary solely to exercise feed
  consumption; it is not application-creation acceptance evidence.
- Acceptance item 3 failed: no application component, Server Action, or service
  exposes a trusted system-notification creation flow. Authenticated INSERT is
  correctly denied by the migration, and Part 18C-1 deliberately did not add a
  privileged creation boundary. The browser suite therefore must not claim that
  notification creation works through an allowed application flow.
- `afterAll` removed the exact inserted notification IDs. A separate guarded
  read-back found zero rows whose `metadata.qa_run_id` matched the Part 18C QA
  fixture prefix. No unrelated notification or other user data was deleted.
- A first browser attempt exposed only harness issues: duplicate desktop/mobile
  badge nodes made a strict locator ambiguous, and placing the intentional
  creation failure before seeded checks caused Playwright worker cleanup before
  later tests. The narrowed locator and reordered test produced authoritative
  results. A focused settings-save rerun passed 1/1.

## 2026-09-24 Part 18C-1 Notification Foundation — Local Implementation

- Migration `202609250001_part_18c_notification_foundation.sql` adds only the
  private `notifications` table, deterministic owner/feed and partial-unread
  indexes, own-row SELECT/UPDATE RLS, `read_at`-only authenticated UPDATE
  privilege, and two security-invoker mark-read RPCs deriving ownership from
  `auth.uid()`. The initial database type constraint accepts only `system`.
  Authenticated clients have no INSERT or DELETE path.
- The migration and application deliberately add no email provider, delivery
  or outbox table, scheduler, worker, weekly summary, or push behavior. Narrow
  server-only producers create fixed system rows only after freshly verified
  authenticated application events; no generic browser creation boundary
  exists.
- `/notifications` is a protected authenticated Server Component feed with a
  bounded 50-row newest-first owner read, controlled empty/error states,
  internal action links, individual mark-read, and mark-all-read. Mutations
  freshly validate the Auth user, validate notification UUIDs, invoke only the
  owner-scoped RPCs, and synchronously refresh the feed and authenticated shell.
- The authenticated layout uses its request-scoped claims/client to obtain an
  owner-scoped unread count. Shared desktop and mobile navigation display the
  same accessible badge, visually capped at `99+`. A badge-count failure safely
  degrades to zero instead of blocking every authenticated route.
- Focused verification passed 8 files/53 tests. Full Vitest passed 95 files/882
  tests, along with ESLint, direct TypeScript, `git diff --check`, the 508-file
  client-secret scan, and the Next 16.2.12 production build with 38 routes.
  The first sandboxed build attempt could not download the configured Google
  Geist font; the permitted network rerun passed. This was the implementation
  checkpoint; the later guarded acceptance section records the now-installed
  watchflow-dev migration and live acceptance result.

## 2026-09-24 Part 18B Guarded Acceptance — PASS

- The exact development target guard passed: the configured application URL,
  expected QA URL, and linked Supabase project matched, and the environment was
  explicitly marked development. Linked migration history contains matching
  local/remote version `202609240001`; the linked development schema lint
  reported no errors. Production was not linked, contacted, migrated, or
  modified.
- The guarded Part 18B browser suite passed serially with one worker. Watch Next
  proved priority ordering, same-priority Earlier movement, priority-change
  reordering, refresh persistence, status exit, library removal, contiguous
  queue positions, and preservation of QA User A's queue. The only browser
  advisory was the already-categorized Next image LCP guidance.
- Custom-list browser acceptance created three uniquely named QA User B lists,
  moved cards Earlier and Later, persisted order through refresh, renamed and
  edited a card without changing its order, deleted the middle card, verified
  compacted movement afterward, and removed every created list in cleanup.
  The final narrow cleanup also verified and removed only the declared QA User B
  Inception and Arrival fixtures.
- Live QA exposed one genuine UI freshness regression: list-card movement
  returned success while list invalidation was deferred until after the Server
  Action response, leaving the open Lists page visually stale. A dedicated
  synchronous `/lists` order revalidation now refreshes only the active card
  index for that action. Focused revalidation/list-action coverage passed 2
  files/25 tests, and the corrected browser scenario passed in 2.1 minutes.
- The separate guarded two-user browser isolation suite passed 1/1. The live
  Supabase RLS integration suite passed 1 file/5 tests, covering distinct QA
  identities, cross-user profile/preferences/library/list isolation, private
  list membership isolation, anonymous denial, and authenticated shared movie
  reads.
- Full regression passed: Vitest 90 files/863 tests, ESLint, direct TypeScript,
  `git diff --check`, the 508-artifact client-secret scan, and the Next 16.2.12
  production build with 37 routes. No commit, push, merge, or deployment
  occurred.

## 2026-09-24 Part 18B Priority and Custom List Ordering — Local Implementation

- Migration `202609240001_part_18b_priority_and_list_ordering.sql` is
  transactional and follows the installed Part 18A queue-normalization
  migration. It reuses the existing bounded `user_movies.priority` field rather
  than adding a second priority/rank field. The authoritative Watch Next order
  is `priority DESC`, `queue_position ASC`, `created_at ASC`, then `id ASC`.
  Labels are exactly 0 None, 1 Low, 2 Low, 3 Medium, 4 High, and 5 Must Watch.
  Queue moves remain manual moves within one priority group; priority changes
  atomically normalize the owner-scoped queue.
- The same migration adds `lists.sort_position` only for custom-list card
  ordering. Existing cards backfill in their prior `updated_at DESC, id ASC`
  presentation order; new cards append automatically, owner-owned deletion
  compacts positions, and an authenticated caller may move a card Earlier or
  Later. `list_movies.position` and all ordering inside a list remain unchanged.
- New security-invoker SQL contracts derive ownership from `auth.uid()`, hold
  owner-scoped advisory locks, retain RLS, expose only authenticated movement
  and priority RPCs, and grant only the narrow `lists.sort_position` update
  required by the list-order functions. No service-role path, browser-supplied
  owner ID, Auth-policy, or RLS-policy change was introduced.
- The app now renders accessible, non-drag-and-drop Save Priority controls on
  Watch Next and Move Earlier/Move Later controls on list cards. Server actions
  validate form input, use the authenticated server client, and revalidate only
  private derived views. Dashboard selection uses the same priority order.
- Local verification passed: focused Part 18B/contracts 14 files/158 tests;
  full Vitest 90 files/862 tests; direct TypeScript; ESLint; `git diff --check`;
  client-secret scan; and the Next 16.2.12 production build. Local SQL fixture
  coverage verifies priority queue normalization and list-card append/move/
  delete compaction with owner isolation.
- A guarded serial browser suite is present but intentionally has not run.
  Applying this new migration to `watchflow-dev` requires separate explicit
  authorization; no remote database, including Production, was contacted or
  modified for Part 18B. No deploy, merge, commit, or push occurred.

## 2026-09-24 Part 18A Security Acceptance Unblocked

- A redacted Supabase Auth-admin inspection ran only after the configured
  development target guard proved that the active URL exactly matched the
  expected watchflow-dev URL. The configured QA User A account existed exactly
  once and its email was unconfirmed.
- The development identity was repaired with the narrow supported Auth-admin
  update `email_confirm: true`, then read back as confirmed. No email address,
  user ID, credential, token, project identifier, or environment value was
  printed or recorded.
- The focused live RLS integration suite now passes 1 file/5 tests. This
  restores the required two-user, anonymous-denial, and authenticated shared
  metadata evidence that was blocked during the final acceptance rerun.
- This was an operational development-QA identity repair only. No application
  code, Auth policy, RLS policy, schema, migration, user data beyond QA User A's
  confirmation state, or Production resource changed. No deploy, merge, or
  push occurred; the accepted Part 18A release commit is local only.
- Combined with the complete serial browser matrix and deterministic gates
  recorded in the final acceptance rerun below, Part 18A final acceptance is
  now PASS. Part 18B remains unstarted.

## 2026-09-23 Part 18A Final Acceptance FAIL

- Acceptance began from a clean worktree on `part-18a-core-reliability` at
  `0c7e836` (`part-18a-search-library-verified`). The required checkpoints for
  Batches 1, 2, 3A, 3B, 3C, CSV Import V2, Movie Details, and Search all exist.
  Local and linked watchflow-dev migration history align through
  `202609210001_part_18a_queue_normalization.sql`; watchflow-production remains
  unlinked and untouched. A read-only linked development database lint reported
  no schema errors.
- Static and deterministic gates passed: full Vitest 88 files/846 tests, ESLint,
  direct TypeScript, `git diff --check`, Next 16.2.12 production build with 37
  routes, and the 508-browser-artifact client-secret scan. Repository test
  contracts continue to cover the queue migration, request-scoped auth reuse,
  private-cache absence, query projections, CSV chunk/idempotency behavior,
  Movie Details matrix/preservation, Search ownership, and core route/security
  boundaries.
- Guarded watchflow-dev browser acceptance did not complete. CSV Import V2,
  Movie Details, Search Already-in-Library, and Batch 1 basic navigation passed
  serially. The known non-blocking Next image LCP advisory is now explicitly
  categorized in the older performance suites, and the shared controlled-movie
  QA helper now recognizes the intentional Search owned state instead of waiting
  forever for an absent Add button. Those are test-only corrections; no product
  behavior, schema, Auth configuration, RLS, or deployment changed.
- The genuine blocker is Batch 3A logout freshness. In a clean serial rerun,
  protected navigation passed, but clicking the visible QA User B “Sign out”
  control never navigated to `/auth/login`. After the 180-second bounded test
  timeout, the page still displayed the authenticated Dashboard and Sign out
  button. The Browser acceptance therefore cannot prove logout/session clearing
  or fresh re-login. Do not begin Part 18A release/Preview QA or Part 18B until
  this is diagnosed, fixed under explicit authorization, and the full guarded
  browser matrix is rerun serially.
- The first combined browser attempt was stopped because Playwright launched six
  workers against shared QA User B fixtures. Its output is non-authoritative.
  The following serial run also hit controlled fixtures already in the owned
  Search state in Batch 1, Batch 2, and Batch 3C; the updated helper now reports
  that state rather than timing out, but those mutation scenarios have not yet
  been rerun with verified disposable absent fixtures. Batch 3B reached its
  diagnostic assertion and was blocked only by the now-categorized known LCP
  advisory; it also needs a clean rerun. The isolated/local-from-zero migration
  reset and direct SQL production-security-audit scripts were not run because
  this audit has no safe disposable local database executor; migration contracts
  and linked development lint passed instead.
- Production, migrations, production data/configuration, deployment, merge,
  commit, and push were untouched by this audit. Working changes are limited to
  the audit's test-only browser compatibility/diagnostic updates and this
  documentation entry.

## 2026-09-24 Part 18A Acceptance Blocker — Logout Repair

- Diagnosis found no logout Server Action or Supabase cookie-clearing defect.
  The local Next development toolbar's `nextjs-portal` intercepted the visible
  Sign out button's pointer event during Playwright QA, so the browser never
  dispatched the click and the action never ran. The observed Dashboard timeout
  was therefore a development-browser harness blocker, not a product session
  failure.
- The shared guarded browser logout helper now removes that development-only
  toolbar element before its normal visible-button click and uses a bounded
  30-second login redirect wait. No application/session/Auth implementation,
  schema, migration, provider configuration, RLS policy, dependency, or user
  data changed. The Batch 3A browser case additionally proves the requested
  logged-out refresh and a second logout after fresh login.
- Against the exact development QA guard, QA User B passed login to Dashboard,
  Sign out to `/auth/login`, direct `/dashboard` protection, logged-out refresh,
  fresh login to Dashboard, and a second Sign out in 14.7 seconds. The browser
  diagnostics had no unexpected console or network failures; the known Next
  image LCP advice remains explicitly categorized.
- Verification passed the focused auth route suite (20 tests), full Vitest
  suite (88 files/846 tests), ESLint, direct TypeScript, `git diff --check`,
  the Next 16.2.12 production build, and the 261-browser-artifact client-secret
  scan. The development target guard remained satisfied; Production was not
  contacted or modified. Nothing was committed, pushed, deployed, or merged.
- This resolves only the acceptance-test logout blocker. Do not mark overall
  Part 18A final acceptance PASS: the full guarded browser matrix still needs
  its separately authorized serial rerun.

## 2026-09-24 Part 18A Final Acceptance Rerun — FAIL

- Preconditions passed: branch `part-18a-core-reliability` at `0c7e836`, the
  exact development browser guard, and the linked remote migration history
  through `202609210001_part_18a_queue_normalization.sql`. A read-only linked
  development database lint reported no schema errors. Production remained
  unlinked, uncontacted, and unmodified.
- Every guarded browser group passed serially with one worker and a fresh QA
  User B session. Before every group, a new narrow cleanup suite verified and
  removed only QA User B's declared `Inception` and `Arrival` fixtures. Batch 1
  passed normal Dashboard/Library/Schedule reads plus schedule persistence and
  cleanup; Batch 2 passed queue add/reorder/refresh/remove/compaction/status
  exit and preservation of unrelated queue rows; Batch 3A passed request
  freshness plus logout/login/protected-route behavior; Batch 3B passed Picker,
  Recommendations, and Statistics; Batch 3C passed cross-route revalidation;
  CSV Import V2 passed its 105-row duplicate/update/preservation workflow;
  Movie Details passed its full status matrix; and Search passed owned state,
  addability, and restoration after removal. Browser diagnostics had no
  unexpected failures; only the categorized Next image LCP advice appeared.
- The development-only Next toolbar interception repair remains test-only. The
  cleanup suite and a missing Batch 1 LCP diagnostic allowance are likewise
  test-only changes; no application implementation, database schema, migration,
  RLS policy, Auth provider configuration, dependency, or user data outside
  the two declared QA User B fixtures changed.
- Static/deterministic evidence passed: focused queue/request/security contracts
  (5 files/38 tests), full Vitest (88 files/846 tests), `git diff --check`,
  ESLint, direct TypeScript, Next 16.2.12 production build, and the
  261-browser-artifact client-secret scan. Migration contracts retain RLS,
  server-only service-key boundaries, authenticated identity derivation, and no
  browser owner-ID path; the linked development schema lint has no errors.
- Final status is FAIL, not PASS: the explicitly required live two-user RLS
  integration suite could not authenticate QA User A because Supabase returned
  `email_not_confirmed`. Its five cross-user/anonymous assertions therefore
  did not run. Do not change the QA account, Auth configuration, or Production
  to work around this without separate authorization. Resolve or replace that
  confirmed second development QA identity, rerun the read-only RLS suite, and
  then rerun/record the affected final acceptance evidence.
- No deployment, merge, Production migration/data/configuration change, commit,
  or push occurred during this rerun. Its audit changes remain uncommitted;
  Part 18B remains unstarted.

## 2026-09-23 Part 18A Search Already-in-Library

- Search now resolves ownership separately from shared TMDB metadata. After the
  existing authenticated, preference-aware, rate-limited TMDB search returns its
  bounded result set, one authenticated RLS-bound query starts at `user_movies`,
  filters by the verified current `user_id`, joins `movies`, and filters the
  complete visible TMDB ID set with one `in` predicate. A shared `movies` row or
  another user's relationship therefore never marks a result as owned. Before
  this feature Search made zero Library-membership queries; it now makes exactly
  one set-based membership request for a non-empty result set and zero for no
  results. No private membership cache was introduced.
- A non-owned result retains its normal Add to Library Server Action form. An
  owned result renders a full-width disabled outline control labelled “Already
  in your Library” and concise neutral explanatory text. It contains no
  submission form, no destructive/error styling, and an accessible disabled
  state. The existing action's client success state now uses the same label so
  an add is immediately clear without a `router.refresh`; leaving/researching
  performs the fresh server-side ownership check.
- The existing authenticated Add path remains the security boundary. It derives
  identity from the server-validated TMDB ID, resolves shared metadata only
  after authentication, and invokes the established owner-scoped atomic add
  RPC. Stale pages, two tabs, double submits, and bypassed UI continue to return
  the existing duplicate result rather than creating another `user_movies` row.
- Deterministic coverage adds the one-query membership contract, ID
  de-duplication, no-result short circuit, owner filtering, safe read failure,
  UI non-submission/normal-add contracts, and existing duplicate-add coverage.
  Focused Search/Library/CSV/Movie Details/queue/revalidation coverage passed
  11 files/90 tests. Guarded browser QA against the exact watchflow-dev pin
  passed with QA User B: normal add, immediate owned state, refresh/research,
  disabled duplicate prevention, 390x844/820x1180/1366x768 light and dark
  layouts without horizontal overflow, controlled removal, re-search returning
  normal addability, cleanup, and no unexpected browser/network failure. Only
  the categorized non-blocking Next image LCP advice was observed.
- Final validation passed `git diff --check`, ESLint, direct TypeScript, the
  full Vitest suite (88 files/846 tests), the Next 16.2.12 production build
  with 37 routes, and the 508-browser-artifact client-secret scan.
- No migration, schema, historical migration, RLS policy, grant, Auth flow,
  service-role/admin path, dependency, environment, Production data/config,
  deployment, commit, or push changed. The Part 18A scoped feature set is now
  ready for the separately authorized final acceptance; do not begin it
  automatically. Part 18B priority sorting, custom-list ordering,
  notifications, PWA, and Series support remain unstarted.

## 2026-09-23 Part 18A Movie Details Status-Specific Form

- Movie Details now renders the requested metadata matrix: Saved shows Status
  plus Review; Watch Next adds Priority; Scheduled adds the existing required
  date, time, timezone, and optional schedule note controls; Watched adds
  Watched Date, Personal Rating, and the existing watch-again checkbox. Review
  remains available for every status. Conditional controls reflow without empty
  columns, and Save Changes remains full-width on narrow screens.
- The Movie Details selector offers only Saved, Watch Next, Scheduled, and
  Watched for new edits. The database/domain value for Currently Watching is
  unchanged. An existing Currently Watching row retains a hidden selected
  compatibility option, remains readable with Status plus Review, and is not
  silently rewritten merely by opening the page. Existing legacy On Hold and
  Dropped rows retain the same compatibility mechanism.
- Hidden inputs are not trusted or synthesized in the browser. Server validation
  validates only metadata relevant to the submitted status, then an authenticated
  RLS-bound, ID-and-owner-filtered `user_movies` read supplies stored rating,
  priority, and watch-again values for fields hidden by that status before the
  accepted atomic management RPC runs. Watched Date retains its accepted
  provided-flag behavior: non-Watched edits preserve it, while an explicit blank
  Watched submission writes NULL. Schedule clearing/requirements and Watch Next
  queue normalization remain owned by the accepted RPC.
- Live QA exposed a genuine consecutive-save regression: React's post-action
  native form reset could restore uncontrolled values from intentionally
  non-revalidated detail props, allowing a later status-only save to clear
  Review or rewrite metadata. All editable fields now share the existing keyed,
  controlled local-state reconciliation boundary used for Watched Date. The
  active detail remains locally authoritative after a successful action, while
  navigation/reopen receives fresh persisted props.
- Guarded browser QA against the exact watchflow-dev pin passed with QA User B.
  It exercised all nine required transitions (Saved/Watch Next/Scheduled/Watched),
  immediate conditional rendering, save, reload, navigation away/reopen,
  preserved Review/rating/priority/watch-again/Watched Date, schedule validity,
  Watch Next presence, light and dark themes, and 390x844, 820x1180, and
  1366x768 viewports without horizontal overflow. No unexpected console/network
  failure occurred; only the categorized non-blocking Next image LCP advice was
  observed. The disposable fixture was removed in the guarded cleanup.
- Coverage adds the exact field matrix, Currently Watching selection/readability,
  hidden-client-field rejection, hidden-value preservation and owner isolation,
  CSV Import V2 compatibility, and live transition/reconciliation acceptance.
  Focused coverage passed 6 files/80 tests; the full suite passed 86 files/840
  tests. `git diff --check`, ESLint, direct TypeScript, the Next 16.2.12
  production build with 37 routes, and the 508-browser-artifact client-secret
  scan passed.
- No migration, schema, historical migration, RLS policy, grant, Auth flow,
  service-role/admin path, dependency, environment, Production data/config,
  deployment, commit, or push changed. Remaining Part 18A work excludes this
  completed form and CSV Import V2; Search Already-in-Library is still not
  started. Part 18B priority sorting, custom-list ordering, notifications, PWA,
  and Series support also remain unstarted.

## 2026-09-23 Part 18A CSV Import V2

- The previous wizard parsed up to 500 rows but sent the complete parsed file to
  one matching Server Action and then one confirmation Server Action. Matching
  used concurrency four inside one potentially long request, while confirmation
  performed owner lookup, trusted metadata resolution, insert, and queue work
  sequentially for every selected row. Existing Library matches were only
  reported and their supplied personal metadata was ignored.
- The browser now retains the one-file/one-workflow experience while issuing
  ordered chunks of at most 20 rows. Every matching and confirmation request
  creates and authenticates a fresh cookie client. General 100-row input uses at
  most five matching plus five confirmation requests after the parse request;
  150 rows use eight plus eight. Matching retains its bounded concurrency of
  four inside each chunk; confirmation stays ordered inside a chunk for
  deterministic Watch Next appends. Chunk payload validation accepts only
  unique, increasing original `row_1` through `row_500` identities, while full
  upload validation retains its stricter contiguous identity contract.
- Current valid files remain compatible. Movie title remains required. Existing
  year, director, cast, genres, personal rating, status, Watched Date, review,
  and priority mappings and aliases retain their meanings and limits. Import now
  also recognizes the existing WatchFlow export headers `TMDB ID`, `Favourite`,
  and `Would Watch Again`; boolean values accept explicit Yes/No, True/False,
  1/0, or Y/N forms. A valid positive TMDB ID is the strongest identity and
  avoids title search. Otherwise the accepted normalized title/release-year
  matcher applies; ambiguous results still require review and are never guessed.
- Rows resolving to one TMDB movie are deduplicated across the complete browser
  workflow before chunking, and the service repeats the guard inside every
  chunk. Database uniqueness remains the final race/idempotency guard. Retrying
  an interrupted workflow resumes after completed row results; a retry after an
  uncertain response safely finds and updates/skips the existing owner relation
  instead of inserting a duplicate.
- New movies still resolve shared metadata through the authenticated, rate-
  limited trusted TMDB path and use the RLS-bound user client for `user_movies`.
  Existing movies are fetched with the verified owner filter, merged with only
  mapped user-owned fields, and updated through the accepted
  `watchflow_update_library_movie_v2` RPC. Favourite uses an explicit owner-
  filtered RLS update. No browser owner ID or admin/service-role user-data path
  was introduced.
- An absent optional column preserves its stored value. A mapped blank rating or
  review clears that nullable value, and a mapped blank priority retains the
  existing import meaning of zero. Blank status preserves an existing status;
  blank Watched Date never erases `watched_at`. A valid mapped Watched Date uses
  the accepted calendar-date behavior. Scheduled rows keep their schedule when
  status is absent, while supported explicit status changes use the atomic RPC's
  established schedule clearing and queue normalization. Saved storage and
  legacy status compatibility are unchanged.
- Progress reports processed/total plus Added, Updated, Skipped, and Failed
  counts after every chunk. Results keep row-level invalid, unmatched, skipped,
  and failure reasons; submission controls remain disabled during processing.
  Added and Updated are distinct final outcomes, partial request progress can be
  resumed, and successful rows survive unrelated row failures.
- Deterministic coverage includes 143-row chunk boundaries, a complete synthetic
  150-row workflow (eight chunks), progress aggregation, exported-column
  compatibility, direct TMDB identity, malformed values, intra-file duplicates,
  partial failures, existing metadata merge/preservation, Watched Date updates,
  favourite, review, watch-again, owner scope, queue ordering, and rate-limit
  routing. Focused import coverage passed 6 files/57 tests; the focused Batch
  1–3C selection passed 12 files/168 tests; the full suite passed 85 files/828
  tests.
- Guarded built-server browser QA against the exact watchflow-dev pin passed in
  45.3 seconds with QA User B. A genuine 105-row upload completed in one workflow
  as one Added and 104 duplicate Skipped rows across six confirmation chunks.
  A subsequent small import updated status, Watched Date, rating, priority,
  review, favourite, and watch-again on that existing movie while isolating an
  invalid-year row. Library uniqueness, refresh persistence, Watch Next entry
  and status-exit compaction, completion counters, row error text, and controlled
  fixture cleanup passed. Browser diagnostics contained no unexpected failure;
  the known non-blocking Next image LCP advice is categorized explicitly.
- Final validation passed `git diff --check`, ESLint, direct TypeScript, the Next
  16.2.12 production build with 37 routes, and the 508-browser-artifact secret
  scan. No migration, schema, policy, grant, Auth, dependency, environment,
  Production, deployment, commit, or push changed.
- Remaining Part 18A work intentionally excludes CSV Import V2 and the completed
  performance batches. Movie Details status redesign, Search Already-in-Library,
  Watch Next priority, custom-list ordering, notifications, PWA, and Series
  support were not started.

## 2026-09-23 Part 18A Performance Fix Batch 3C

- Revalidation was duplicated across Server Actions and five client components,
  and Library/List mutations repeatedly named the same routes. More importantly,
  `revalidatePath("/library", "layout")` and the equivalent Lists call targeted
  URL segments without local layout files, allowing invalidation to reach the
  shared authenticated layout and remount unrelated private pages. All mutation
  mappings now live in `lib/revalidation/private-data.ts`; five redundant
  `router.refresh()` calls were removed.
- Library-wide changes now register explicit Dashboard, Library index, movie-
  detail pattern, Statistics, Watch Next, Schedule, Lists index, list-detail
  pattern, Picker, and Recommendations page invalidations. They run through
  Next `after()` so the Server Action result is sent before the broader cache
  work. Current movie-detail edits can omit their own detail pattern where local
  form state is already authoritative. Favourite state is returned explicitly
  by its Server Action so the current button reflects the confirmed write without
  a client refresh. Detail removals redirect on the server after deletion,
  preventing an invalidated deleted route from winning a client-effect race.
- Queue reorder is deliberately different: it synchronously invalidates only
  Dashboard and Watch Next, allowing the same action response to carry the new
  visible order. List mutations register the Lists index and list-detail pattern;
  mutations that change membership choices additionally register the movie-
  detail pattern. No nonexistent route layout or entire authenticated workspace
  is invalidated.
- Structural evidence: queue reorder falls from the shared eight-view fan-out to
  two calls. List operations fall from repeated exact/index/layout combinations
  to two page targets, or three when every movie detail is affected. Full Library
  changes move from eight or nine synchronous calls containing two accidentally
  broad layout targets to nine or ten post-response, page-scoped targets; the
  call count can increase because index and dynamic pages are now explicit, but
  invalidation scope and response-path work are reduced. Onboarding completion
  remains narrowed to two routes, and preference mutations share one consumer
  map. No millisecond improvement is claimed.
- No shared cache was added. Authenticated Library, queue, schedule, list,
  preference, favourite, rating/review, and Statistics data remains uncached
  across requests because ownership isolation is more important than reuse and
  the current private-cache primitive is experimental. TMDB calls retain
  `no-store` plus the existing process-local in-flight deduplication; search is
  query/preference-sensitive and detail ingestion has explicit freshness and
  rate-limit behavior, so no material safe cache was justified. Shared movie
  metadata remains canonical in the database and is read through owner-scoped
  relationships.
- Live QA exposed a stalled client Search transition, so Search now uses an
  accessible native GET form with the same empty-query validation and normalized
  query. It also exposed removal redirect ordering, transient action-state loss,
  and favourite-button state assumptions; those were fixed without adding a
  schema change or client refresh. Guarded QA helpers now use exact accessible
  removal names and bounded streamed-UI waits.
- Regression coverage adds exact invalidation-map contracts, post-response
  scheduling, current-detail preservation, confirmed favourite state, absence
  of private caching, absence of the five redundant refreshes, native Search,
  and a live mutation/navigation scenario covering add, status/rating/Watched
  Date, favourite, Dashboard, Statistics, List membership add/remove, removal,
  cleanup, and restored counts. Focused coverage passed 6 files/67 tests; the
  full suite passed 84 files/815 tests.
- Final validation passed `git diff --check`, ESLint, direct TypeScript, the Next
  16.2.12 production build with 37 routes, and the 507-browser-artifact secret
  scan. Built-server watchflow-dev QA passed Batch 3C (1 test), Batch 1 (2),
  Batch 2 (1), Batch 3A (2), and Batch 3B (1), with no unexpected console/network
  failures in the accepted runs. Controlled Inception/Arrival and temporary List
  fixtures were removed; baseline Library/Statistics counts were restored.
- Security boundaries are unchanged: private reads remain request/user scoped,
  mutations keep fresh authenticated clients and RLS, no browser owner ID or
  admin/service-role path was added, and no migration, schema, RLS, grant, Auth,
  dependency, environment, Production, deployment, commit, or push changed.
  Remaining Part 18 work intentionally excludes completed Batch 3C and includes
  CSV Import V2, Movie Details status redesign, Search Already-in-Library,
  Watch Next priority, custom-list ordering, and later notifications/PWA/Series.

## 2026-09-23 Part 18A Performance Fix Batch 3B

- Picker landing previously loaded and mapped the full shared discovery dataset
  merely to derive the Library count and genre choices. It now performs one
  exact-count, owner-filtered, stably bounded setup read whose related projection
  is only `movies.genres`. The Picker Server Action keeps its single full-pool
  read so uniform random selection, exclusions, filter validation, and existing
  eligibility semantics remain unchanged, but its projection drops the unused
  `personal_rating` column.
- Recommendations retains one owner-filtered, stably bounded Library read and
  all existing seed, scoring, ranking, diversity, refresh, and cold-start rules.
  Its dedicated projection drops only unused `movies.original_title`; no TMDB
  request, enrichment step, or extra Library load exists. Live QA exposed an
  unrelated client-transition stall on the refresh control, so that control now
  uses a normal same-route document navigation while preserving the refresh seed
  and visible UI.
- Statistics already used one exact-count Library query with an explicit minimal
  projection, and every selected field contributes to a displayed metric or
  list. The database request and projection therefore remain unchanged to avoid
  altering bounded-dataset and tie semantics. Primary status, favourite,
  scheduled, rating, watched, runtime, and current-period aggregation is now one
  pass; full-library iteration falls structurally from seven passes to three
  (primary aggregation, genre distribution, and timeline). Displayed metrics,
  timezone rules, watched-date behavior, distributions, and stable list ordering
  are unchanged.
- Structural request evidence: Picker landing remains one read but reduces the
  selected related movie fields from nine plus four relationship fields to the
  single `genres` field; Picker action remains one read and drops one relationship
  field; Recommendations remains one read and drops one related movie field;
  Statistics remains one read with the same required columns while eliminating
  four full-library transformations. All reads remain capped at 1,000 rows and
  report exact coverage/truncation. No latency measurement is claimed.
- Security remains unchanged: each query uses the request-scoped authenticated
  cookie client, applies the verified owner ID, remains subject to RLS, accepts
  no browser owner identifier, and introduces no admin/service-role path or
  cross-request user cache. No database migration, schema, policy, grant, Auth,
  dependency, or environment-variable change was made.
- Regression coverage now asserts Picker setup/action and Recommendations
  route-specific projections, exact counts, stable bounds, owner scoping, safe
  errors, unchanged Picker filters/eligibility and recommendation semantics, the
  three-pass Statistics iteration budget, and all existing metric values. The
  focused discovery/Statistics selection passed 6 files/101 tests; the full
  suite passed 83 files/806 tests. Batch 1 Dashboard/Schedule/Library, Batch 2
  queue, Batch 3A Auth/request isolation, and Watched Date regressions remain
  green in that full suite.
- Final validation passed `git diff --check`, ESLint, direct TypeScript, the
  Next 16.2.12 production build with 37 routes, and the 507-browser-artifact
  client-secret scan. The initial sandboxed build could not fetch Geist; the
  permitted network-enabled build passed.
- Guarded built-server browser acceptance against the exact watchflow-dev pin
  passed with QA User B: Picker load/filter/action/reload, Recommendations load/
  seeded refresh, and Statistics load/reload all worked without stale data or
  unexpected console/network errors. This run used one identity, so no second-
  user browser-isolation claim is made; owner isolation remains covered by query
  contracts and RLS. Production was untouched, and no deploy, commit, or push ran.
- Remaining Part 18 work is intentionally unstarted: global caching/revalidation,
  CSV Import V2, Movie Details status redesign, Search Already-in-Library,
  Watch Next priority, custom-list ordering, and later notifications/PWA/Series
  scopes. Batch 3C was not started.

## 2026-09-22 Part 18A Performance Fix Batch 3A

- The protected root layout already memoized claims plus the owner profile, but
  route read adapters frequently created a second cookie-bound Supabase client
  and independently called `auth.getUser()`. Settings additionally authenticated
  in its nested layout and page loader and re-read the same profile; Statistics
  re-read the profile timezone. Dashboard and Schedule did not duplicate auth,
  but each created an equivalent second server client. No same-render duplicate
  preference query was found: routes that need preferences still perform one
  owner-filtered read.
- Added a server-only React `cache(createClient)` request helper. React owns its
  render/request lifetime, so it is neither a module-global client singleton nor
  a cross-request identity cache. The cached Auth context now returns that same
  cookie-bound client with verified claims and the owner-scoped profile. Protected
  Library, Watch Next, movie-detail/List reads, Dashboard, Schedule, Settings,
  Search, Picker/Recommendations, and Statistics reuse it. No global caching,
  route-data caching, or revalidation redesign was introduced.
- Representative structural counts: Dashboard and Schedule remain one auth call,
  one profile read, and one preference read, while equivalent client creation
  falls from two to one. Library and Watch Next fall from two auth calls/two
  clients to one, with profile and preference counts unchanged at one where used.
  Settings detail pages fall from three auth calls, three clients, two profile
  reads, and one preference read to one of each applicable read/client. Movie
  detail with List memberships falls from three auth calls/clients to one.
  Statistics falls from two auth calls/clients and two profile reads to one auth
  call/client/profile read. No millisecond improvement is claimed.
- Security boundaries are unchanged: the request cache cannot outlive the React
  server request, every user-owned query remains RLS-protected and explicitly
  owner-filtered where applicable, and no user ID comes from browser input.
  Server Actions, imports, library/list/settings mutations, logout, onboarding,
  Auth callbacks, and sensitive account operations continue to create a fresh
  client and perform their existing `getUser()` authorization in their own
  request. No admin/service-role access was added.
- Regression coverage adds request-cache architecture contracts, owner/isolation
  assertions, read-adapter request identity tests, mutation fresh-auth contracts,
  and guarded QA User B navigation/logout/re-login coverage. Focused Auth/request,
  onboarding, Batch 1, Batch 2 queue, and Watched Date coverage passed 11 files/
  95 tests; the full suite passed 83 files/803 tests. `git diff --check`, ESLint,
  TypeScript, the Next 16.2.12 production build with 37 routes, and the 507-file
  client-secret scan passed.
- Built-server browser QA against the exact watchflow-dev pin passed Dashboard,
  Library, Schedule, Settings, logout, protected-route redirect, and fresh QA
  User B re-login (2 tests). No stale identity, redirect loop, or unexpected
  console/network failure occurred; logout's expected cancellation of two
  in-flight Dashboard RSC fetches is explicitly allowlisted. QA User A remains
  unavailable, so a second live identity was not claimed.
- No migration, schema, table/column, RLS policy, grant, Auth policy, dependency,
  Production data/configuration, deployment, commit, or push changed. Remaining
  work starts after Batch 3A and includes the separate global caching/revalidation,
  Picker/Recommendations query, Statistics query, CSV Import V2, Movie Details,
  Search Already-in-Library, and Part 18B priority/list-ordering scopes.

## 2026-09-22 Part 18A Batch 2.1 live mutation investigation

- The apparent Saved-to-Watch-Next stall occurred before form submission. Next
  streamed navigation temporarily exposed two Status controls to the locator:
  one hidden pre-rendered copy and one visible control. The acceptance helper
  selected the first hidden control and Playwright waited until its overall
  timeout; `updateMovieAction` never began in those failed runs.
- A direct authenticated QA User B call to
  `watchflow_update_library_movie_v2` returned `true` in 418 ms and committed
  Saved to Watch Next. Temporary stage-only instrumentation then proved the
  corrected browser path entered the Server Action, completed auth, returned
  from the RPC, finished all revalidation calls, returned HTTP 200, displayed
  success, and preserved Watch Next after reload. All diagnostic code and files
  were removed.
- The only retained correction is guarded acceptance coverage: it waits for the
  visible movie-detail heading and targets the visible Status select. The live
  test now also checks multiple additions, contiguous displayed positions,
  adjacent reorder, reload persistence, removal compaction, transition out of
  Watch Next, baseline restoration, and exact cleanup. No application or SQL
  implementation changed, and no corrective migration was needed.
- Live watchflow-dev acceptance passed in 56.1 seconds. A follow-up authenticated
  read confirmed stored queue positions are positive, unique, and contiguous,
  and that Inception/Arrival fixture count is zero. No unexpected browser or
  network error occurred; only the existing non-blocking Next image LCP advice
  was emitted. QA User A still cannot authenticate, so cross-user browser QA is
  blocked; rollback-only PostgreSQL owner-isolation verification remains green.
- Validation passes: focused queue/Batch 1/Watched Date tests 11 files/137
  tests; full Vitest 82 files/798 tests; `git diff --check`; ESLint; TypeScript;
  Next 16.2.12 production build with 37 routes; and the 507-artifact client
  secret scan. Production was untouched; no commit, push, or deployment ran.

## 2026-09-22 Part 18A Performance Fix Batch 2

- Added exactly one forward-only migration,
  `202609210001_part_18a_queue_normalization.sql`. It replaces the shared queue
  normalizer and adjacent reorder RPC with conflict-safe, owner-scoped array
  snapshots plus two constant-count set-based position updates (clear and
  `unnest ... with ordinality`). Stable order remains `queue_position`, then
  `created_at`, then `id`; priority remains display-only.
- Replaced the Part 12 bulk-status RPC in the same migration. Watch Next bulk
  additions now snapshot the current order once, append new selections in
  request order, and assign the final order set-wise. This removes the previous
  normalize-before-append plus normalize-after-update duplicate work. Statuses
  leaving Watch Next still invoke the shared normalizer once. Authentication,
  advisory/row locking, RLS, selection validation, response JSON, preserved
  watched/schedule fields, and existing grants remain unchanged.
- Added static migration contracts, pure queue-model regressions, migration
  ordering coverage, and a rollback-only PostgreSQL behavior script covering
  empty/single/multi-item normalization, stable ordering, priority preservation,
  append order, adjacent reorder, removal/status compaction, watched-date
  preservation, and cross-owner isolation. CI now executes that behavior script
  after rebuilding every migration from zero.
- Disposable PostgreSQL-compatible verification applied all 13 migrations from
  zero, returned zero development-readiness failures, zero production-security
  findings, and `PART_18A_QUEUE_BEHAVIOR=PASS`. Focused tests passed 13/13;
  full Vitest passed 82 files/798 tests; ESLint, TypeScript, the Next 16.2.12
  production build (37 routes including `/auth/sign-up`), and the 507-artifact
  client-secret scan passed. The live integration project loaded but correctly
  skipped 19 environment-gated cases.
- Guarded browser coverage was added for open/add-two/reorder/refresh/remove and
  unrelated-queue preservation with cleanup. After migration `202609210001`
  was confirmed in the linked watchflow-dev migration ledger, live acceptance
  still failed: QA User A could not complete sign-in, and QA User B's first
  Saved-to-Watch-Next Server Action did not complete within the ten-minute
  acceptance budget. Reorder, refresh persistence, compaction, status exit,
  and cross-user browser assertions therefore could not run and are not claimed
  as passed. No browser console or network error was emitted before the stall.
  A final guarded cleanup removed only Inception (TMDB 27205) and Arrival (TMDB
  329865) if present and verified both absent. Focused queue/Batch 1/Watched
  Date regressions remained green at 11 files/137 tests. Production was not
  touched.
- No historical migration, application queue behavior, schema table/column,
  RLS policy, Auth flow, dependency, cache architecture, Production database,
  deployment, commit, or push was changed. Stop after Batch 2; later Part 18A
  items remain unstarted.

## 2026-09-21 Part 18A Performance Fix Batch 1

- Dashboard no longer reads and joins the complete Library. After verified
  claims provide the owner ID, it performs explicit-column reads for the exact
  Library count, first Watch Next item, a bounded current-time schedule window,
  four recent additions, and two four-row recently-watched candidate sets that
  preserve the existing `watched_at`/`updated_at` fallback ordering. Preferences
  run concurrently on the same authenticated SSR client; RLS and explicit
  `user_id` filters remain in force.
- Schedule now separates its data access into an all-scheduled display read and
  a minimal selector read (`user_movies.id`, ordering timestamp, related movie
  ID/title). It no longer transfers full personal/movie rows for every Library
  item. Existing timezone grouping, form behavior, and schedule RPC semantics
  are unchanged.
- Library now starts the owner-derived facets RPC alongside the preference read
  immediately after its single `auth.getUser()` completes. The rows RPC starts
  after preferences determine the default view/page size, while the facets
  request remains in flight. RPC names, Actor/filter/sort/pagination/count
  arguments, mapping, and favourite/status behavior are unchanged.
- The standalone Schedule mutation now performs one authenticated
  `watchflow_schedule_movie` RPC instead of an ownership SELECT followed by the
  RPC. The existing security-invoker RPC still derives ownership from
  `auth.uid()`, returns false for missing/foreign rows, validates input, updates
  the profile timezone and owned relationship, and normalizes the queue.
- Structural performance evidence: Dashboard changes from one unrestricted
  full-row/full-movie Library transfer to six purpose-specific `user_movies`
  reads with minimal columns and bounded widget candidates; Schedule changes
  from one unrestricted full-row/full-movie transfer to two purpose-specific
  reads; Library removes the preferences-before-facets waterfall; scheduling
  changes from two database operations to one. No millisecond improvement is
  claimed because no repeatable before/after timing harness was introduced.
- Regression coverage adds targeted Supabase query contracts, Dashboard widget
  mapping/limits/current-day behavior, Schedule display/selector separation,
  Library concurrency with Actor parameter preservation, RPC-only scheduling
  ownership handling, and guarded browser navigation/mutation cleanup. Watched
  Date and the existing Part 16F/17 contracts remain covered by the full suite.
- Validation passes: `git diff --check`; ESLint; direct TypeScript; focused
  Vitest (6 files/50 tests); full Vitest (80 files/790 tests); production build
  (37 routes, including `/auth/sign-up`); and client-secret scan (507 browser
  artifacts). The first sandboxed build could not fetch Geist; the permitted
  network-enabled rerun passed.
- Guarded browser QA against the exact development Supabase URL pin passed with
  QA User B: Dashboard, Library, and Schedule normal navigation plus a newly
  controlled movie scheduling mutation and confirmed cleanup (2 tests). QA
  User A was unavailable because that account currently requires email
  confirmation; no User A mutation ran.
- No migration, schema, RLS, policy, grant, Auth flow, queue-normalization,
  cache/revalidation redesign, dependency, hosted Production, deployment,
  commit, or push change was made. Remaining Part 18 audit items, including
  queue normalization, Picker/Recommendations, Statistics, Auth architecture,
  caching, and CSV Import V2, were not started.

## 2026-09-12 Part 17 Production Launch Acceptance (PASS)

- Final result: **PART 17 PRODUCTION LAUNCH PASS**.
- Production URL: `https://watchflow-movies.vercel.app`.
- Production Git branch: `production`.
- Production Supabase backend: former isolated Preview project, now designated as WatchFlow Production.
- Production Auth Site URL and redirect URLs use the final production hostname.
- Signup, OTP verification, existing-account handling, login/session persistence, password recovery, onboarding, core Library workflows, Actor filtering, Watched Date persistence, Watch Next, Schedule, Lists, Picker, Recommendations, Statistics, Settings, CSV/JSON exports, responsive layouts, themes, and controlled account deletion were verified.
- Production database readiness and security audits passed.
- Part 17 production release is complete.

## 2026-09-12 Part 16F deployed Preview acceptance (PASS)

- Final result: **PART 16F PREVIEW ACCEPTANCE PASS**.
- Deployed Preview URL: `https://watch-flow-preview.vercel.app/`.
- The finalized Part 16F implementation was deployed to the isolated `watchflow-preview` environment and manually verified.
- All requested changes from the 27-page WatchFlow UI/UX audit are complete.
- Existing-account signup feedback works as intended.
- Login/session behavior remains functional.
- Library Actor filtering works against the Preview environment.
- Library grid/list responsive polish remains correct.
- Watched movies retain the accepted green-border treatment without the duplicate poster overlay.
- Watched Date persists after save, navigation away, and reopening the same movie.
- Saved status behavior remains compatible and does not automatically add movies to Watch Next.
- Watch Next ordering remains functional.
- Schedule behavior remains functional.
- Lists and Add Movies behavior remain functional, including the final left-alignment corrections for filter labels, movie titles, and release years.
- Movie Picker behavior remains functional.
- Settings Profile, Preferences, Notifications, and Data surfaces remain functional.
- Preferred TMDB Language remains removed from Settings while its stored behavior is preserved.
- CSV and JSON exports were verified from Preview without the previously reported 404 behavior.
- Light and dark themes were verified.
- Responsive behavior was verified on representative mobile and desktop layouts without material overflow or clipping.
- No new database, RLS, Auth, schema, policy, or business-logic changes were introduced during final Preview verification.
- Part 16F is complete.
- Next phase: **Part 17 — Production Release and Operational Readiness**.

## 2026-09-11 Part 16F final local UI/UX acceptance (PASS)

- Final result: **PART 16F LOCAL ACCEPTANCE PASS**.
- All 34 PDF-audited outcomes were reviewed against the current implementation.
- 32 implemented outcomes pass.
- The two previously reported CSV/JSON 404 issues are not reproducible in the current implementation; both authenticated export endpoints return successfully.
- The user manually reviewed the final affected UI across the requested WatchFlow surfaces and confirmed that all requested PDF changes are complete.
- Final responsive and visual review covered the requested mobile, tablet, and desktop layouts together with light and dark themes.
- The final Add Movies dialog alignment correction was completed and manually verified: field labels are left aligned, and movie titles and release years are left aligned consistently.
- Previously accepted Actor filtering, status behavior, Watched Date persistence, Watched/Saved transitions, Library behavior, Watch Next, scheduling, custom lists, picker, onboarding, import, Settings, and export behavior remain preserved.
- No database schema, migration, RPC, RLS, policy, grant, Auth flow, hosted Supabase configuration, or user-data change was introduced by the final UI acceptance work.
- Part 16F local UI/UX work is complete. The next release step is to checkpoint the accepted local state and deploy the finalized changes to the isolated Preview environment for final Preview acceptance before Part 17.

## 2026-09-11 Part 16F-B Batch 4 Settings, exports, and final cross-app polish

- Removed the visible Preferred TMDB Language control from Settings Preferences
  only. Onboarding retains its language selector and search behavior. The
  authenticated preferences action reads the existing stored preference and
  supplies that value to the existing full preference upsert, so a Settings
  save cannot blank or reset the language field.
- CSV and JSON export investigation found correctly grouped App Router GET
  handlers, matching direct anchor targets, and both routes in the production
  app-path manifest. Authenticated browser clicks returned `200` for both
  download endpoints with no navigation to a 404. The PDF failure is therefore
  not reproducible from the current route tree; the download attribute makes
  the browser-download intent explicit without replacing the private,
  no-store attachment architecture.
- Expanded export response regression coverage and added Batch 4 Settings
  source contracts. Focused Settings/export plus protected Batch 1-3 coverage
  passed (12 files/102 tests); full Vitest passed (79 files/786 tests). Lint,
  direct TypeScript, `git diff --check`, production build (37 routes, including
  both dynamic export routes), and client-secret scan passed.
- The in-app browser does not expose a saved-download file path for inspection,
  so a real browser-download-file existence/size check remains a pre-production
  manual QA item. The exact 1366x768 dark Settings viewport and full three-size
  Settings matrix also remain manual QA items. No database schema, migration,
  RPC, RLS, Auth, hosted Supabase configuration, deployment, or user data was
  changed. Batch 4 remains an uncommitted review diff.

## 2026-09-11 Part 16F-B Batch 3 onboarding, import, queue, schedule, lists, and picker polish

- Onboarding no longer renders visible numeric step counters, duration copy,
  TMDB canonical-language helper copy, or library saved/suggested summaries.
  Existing progress and result counts remain available to assistive technology.
  Movie search has an icon-led, disabled, stable-width `Searching` state.
- Import result status cells are kept on one line within the existing
  scrollable table region. Watch Next, list rows, ordering controls, removal
  action, the Add Movies filters, and picker filters/results now use the
  requested mobile-first layout contracts while retaining their existing data
  and mutation behavior. The shared schedule `Select` controls were preserved.
- Added source-contract regression coverage for the Batch 3 visual and
  responsive requirements. No database schema, migration, RPC, RLS, Auth,
  Supabase configuration, dependency, hosted deployment, or user data was
  changed. Batch 3 remains an uncommitted review diff; Batch 4 has not begun.
- Validation: `git diff --check`, lint, direct TypeScript, the focused 14-file
  159-test selection, full Vitest (78 files/783 tests), production build (37
  routes), and the client-secret scan (507 browser artifacts) passed.
  Authenticated visual inspection covered Watch Next, Schedule, Lists, Add
  Movies, and Picker at 390x844 and 820x1180 in both themes, plus 1366x768 in
  light mode (dark desktop was inspected at the native 1280x720 viewport).
  The completed QA account could not be returned to onboarding, and generating
  an import-results state would mutate user data; those two states are covered
  by source contracts and automated tests rather than a live mutation.

## 2026-09-11 Part 16F-B Batch 2B Library and movie-detail polish

- The Library grid now becomes a compact two-column layout from 360px while
  retaining poster, title, year, rating, status, favourite, and removal
  controls. Titles clamp to two lines, secondary spacing is reduced, actions
  keep a consistent full-width 44px minimum target, and long content cannot
  force horizontal overflow.
- The mobile List view now uses a poster-left/content-right row with its
  actions in the content column; Priority is hidden only on narrow screens.
  Tablet and desktop retain the spacious three-column row architecture.
- Removed the duplicated green Watched overlay from posters. Status remains
  available through the existing text-and-icon badge below the movie metadata.
  Both grid cards and list rows use the shared status accent contract; Watched
  is the only green border treatment, while other statuses keep their existing
  distinct or neutral accents.
- Favourite and removal controls now share stable sizing/alignment. The
  initial removal action is a clearly destructive red outline with a
  movie-specific accessible label; the destructive confirmation remains
  unchanged.
- Selection mode has a contained responsive header, visibly bordered Clear
  Selection and Exit Selection controls, and an aligned status/action toolbar
  that stacks at mobile, balances into two columns at tablet, and aligns into
  one row at wide desktop. Current-page selection, confirmation, and bulk
  mutation behavior are unchanged.
- The movie-detail Custom Lists header now owns explicit minimum-width and
  wrapping constraints. Create New List is full-width on narrow screens and
  intrinsic-width from `sm`, preventing the control and long list content from
  escaping the card.
- Single-movie deletion now carries the server-rendered title through the
  existing action, normalizes control characters/whitespace, caps it at 160
  characters, and returns `<title> was removed from your library.` Detail
  removal preserves its `/library` redirect and adds a sanitized success
  notice there. Empty or invalid titles use a generic safe fallback.
- Persistent regression coverage adds 11 tests for removal-message
  normalization and the Batch 2B grid/list/status/action/selection/custom-list
  contracts, while retaining Batch 2A Actor, selectable-status, watched-date,
  owner-scoping, and queue coverage. Focused tests passed 3 files/32 tests;
  the combined Batch 2B/Watched Date regression selection passed 6 files/66
  tests; the full suite passed 77 files/774 tests.
- Browser QA rendered the production components in Chromium for grid, list,
  detail custom lists, and selected-state toolbar at 390x844, 820x1180, and
  1366x768 in light and dark. All 24 cases passed horizontal-overflow and
  control-visibility/border checks, and every capture was visually inspected.
  The named success notice was also inspected on the real authenticated local
  Library without deleting or altering user data.
  The temporary public fixture, spec, captures, and test results were removed
  or moved out of the repository after inspection.
- Final validation passes: `git diff --check`; `npm run lint`;
  `npx tsc --noEmit`; focused Vitest; `npx vitest run` with 77 files/774 tests;
  `npm run build` with all 37 routes; and `npm run scan:client-secrets` across
  507 browser artifacts. The sandboxed build could not fetch Geist; the
  permitted network-enabled rerun passed.
- No database schema, migration, RPC, RLS, grant, Auth/Supabase configuration,
  filter semantics, status storage, queue behavior, watched-date semantics,
  dependency, hosted deployment, Batch 3/4, commit, or push change was made.
  Batch 2B remains an uncommitted review diff on `ui-final-polish`.

## 2026-09-11 Part 16F-B Batch 2A Watched Date persistence regression

- Authenticated localhost reproduction on an existing Watched movie confirmed
  that the owner-scoped v2 RPC stored the submitted calendar date correctly.
  The fresh server payload contained
  `watchedAt: "2026-09-08T00:00:00+00:00"`, and a hard reload rendered
  `2026-09-08`; the write, row mapping, and PostgreSQL preservation semantics
  were therefore not the failure.
- Root cause: `MovieManagementForm` initialized controlled status and
  watched-date state from server props only once. After a successful Server
  Action refresh, the component instance retained its prior local values, and
  Next's client route cache restored that stale instance when revisiting the
  movie. On a first date save this appeared as a blank field even though
  `watched_at` was populated.
- The action state now remains in a stable outer component while a keyed inner
  fields component remounts whenever the persisted row version/status/date
  changes. This reconciles controlled form values after save without
  effect-driven state writes and keeps the success announcement visible.
- Added `getWatchedDateInput` to validate and extract the stored calendar-date
  prefix for native `<input type="date">` values. It preserves the intended
  calendar day without timezone conversion and rejects localized, impossible,
  or malformed values.
- Manual localhost QA passed: date save remained visible after success;
  Library navigation and client-side reopen restored the date; Watched → Saved
  hid the field without clearing the stored date; Saved → Watched restored it;
  and an explicit empty Watched save wrote `NULL`. The test movie was restored
  to its original Watched/blank-date state.
- Regression coverage now locks the full stored-timestamp read path, date-input
  normalization, v2 RPC watched-date arguments, refreshed-form key, explicit
  clearing, non-Watched/unrelated preservation, owner scoping, Actor behavior,
  and existing status contracts.
- Validation passes: `git diff --check`; `npm run lint`; `npx tsc --noEmit`;
  focused watched-date/management coverage with 6 files and 59 tests;
  `npx vitest run` with 76 files and 763 tests; `npm run build` with all 37
  routes; and `npm run scan:client-secrets` across 507 browser artifacts. The
  sandboxed build could not fetch Geist; the permitted network-enabled rerun
  passed.
- No migration, RLS, grant, Auth, Actor-filter, queue, status-domain, hosted
  Preview/Production, deployment, dependency, commit, push, or Batch 2B change
  was made. The regression fix remains uncommitted on `ui-final-polish`.

## 2026-09-10 Part 16F-B Batch 2A Library data and status behavior

- Added forward-only migration
  `supabase/migrations/202609100001_part_16fb_library_actor_status.sql`.
  `watchflow_library_rows_v2` is a separate security-invoker RPC, avoiding
  PostgREST overload ambiguity. It normalizes `p_actor`, matches normalized
  string and object-name entries in `movies.main_cast`, and applies the actor
  predicate inside the `auth.uid()`-owned relation before PostgREST exact
  count, stable ordering, and range pagination. Existing query, status,
  watched, genre, director, and exact-year filters remain combinable.
- The visible Library filter set no longer includes Favourite, personal-rating
  range, or release-year range. Actor is now a dedicated filter rather than an
  alias for general search. Exact release year and the other useful filters
  remain, with the filter grid rebalanced responsively. Favourite data and
  favourite-first sorting are unchanged.
- The stored status domain is unchanged. New selectors expose **Saved**
  (`want_to_watch`), Watch Next, Scheduled where supported, Currently Watching,
  and Watched; bulk and Settings controls retain their previously narrower
  valid subsets. Saved does not enqueue a movie. `on_hold` and `dropped` remain
  accepted by compatibility mappings, statistics, exports, and the database,
  but cannot be newly selected. Existing legacy values remain readable without
  rewrite and use neutral muted labels/treatment.
- Watched Date is rendered only while the movie-management status is Watched.
  Its controlled local value survives switching away and back. The action now
  distinguishes an omitted field from an explicit empty Watched field, and the
  new owner-scoped `watchflow_update_library_movie_v2` preserves `watched_at`
  for non-Watched and unrelated edits while allowing an explicit clear when
  Watched. Existing schedule validation, queue locking/normalization, and
  `auth.uid()` ownership checks are preserved.
- Added/updated regression coverage for actor parsing/RPC arguments, exact
  count and pagination contracts, owner isolation, combined filters, removed
  fields, Saved compatibility, legacy selection/read/export behavior,
  conditional/restored/cleared Watched Date handling, and Saved queue safety.
  A local-only PostgreSQL behavior script at
  `supabase/testing/part16fb_library_actor_status.sql` verifies real actor
  results, stable pages, cross-user isolation, legacy-row readability,
  watched-date preservation/clearing, and non-queued Saved state.
- Validation passes: `git diff --check`; `npm run lint`; `npx tsc --noEmit`;
  focused Library/query/management tests with 10 files and 164 tests;
  `npx vitest run` with 76 files and 759 tests; `npm run build`; and
  `npm run scan:client-secrets` across 507 browser artifacts. A disposable
  PostgreSQL 18 cluster also passed the repository bootstrap, all migrations
  from zero in filename order, development readiness, production security
  audit, and the Batch 2A behavior smoke; the cluster and fixtures were then
  removed.
- No hosted Preview/Production configuration or data was changed. No Library
  card/list/mobile visual redesign, onboarding work, Batch 2B, Batch 3, Batch
  4, commit, push, deployment, schema-domain deletion, legacy-row rewrite, or
  RLS/grant weakening was performed. The remaining PDF work stays assigned to
  Batches 2B, 3, and 4.

## 2026-09-10 Part 16F-B Batch 1 shared controls and cross-app UI fixes

- Added `components/ui/select.tsx` as the canonical native Select. It preserves
  browser semantics and consumer-controlled labels while providing a roughly
  44px minimum target, deliberate left/right padding, a vertically centered
  pointer-events-none chevron, semantic surface/text colors, responsive type,
  and shared focus-visible, disabled, and invalid states.
- Migrated all 29 user-facing native selects across 10 consumers: onboarding,
  Library filters and bulk actions, movie management, scheduling, CSV import,
  Add Movies, Movie Picker, and Settings preferences/notifications. Existing
  names, values, default values, change handlers, options, and behavior were
  preserved; no page-specific select class treatment remains in those
  consumers.
- Native option menus now receive semantic surface/foreground colors and an
  explicit light/dark `color-scheme`. The closed control and its options no
  longer depend on page-specific hard-coded colors. Because an authenticated
  local session was unavailable, opened Windows Chrome option menus still need
  authenticated manual inspection before visual acceptance can be claimed.
- Removed the forced foreground color from the global `::selection` rule while
  retaining its visible primary-tint background. Native Ctrl+A remains
  untouched. A real Chromium regression passed in light and dark themes at
  390x844, 820x1180, and 1366x768 for normal page selection, input selection,
  and horizontal-overflow safety.
- Focused Select/theme coverage validates native semantics, forwarded form
  attributes, chevron spacing/alignment, shared focus/disabled/invalid styles,
  the ten migrated consumers, light/dark option tokens, and the corrected
  global selection rule. The full Vitest suite passes with 75 files and 751
  tests; the additional Playwright selection suite passes 6 tests.
- Repository validation passes: `git diff --check`, `npm run lint`,
  `npx tsc --noEmit`, focused Select/theme tests, `npx vitest run`,
  `npm run build` with all 37 routes, and `npm run scan:client-secrets` across
  507 browser artifacts. The sandboxed build could not fetch the Geist font;
  its permitted network-enabled rerun passed.
- The protected responsive browser sweep was attempted at all three requested
  viewports but stopped during login because the guarded QA account returned
  **Confirm your email before signing in**. It never reached protected routes,
  so dropdown opening, arrow placement in live forms, and protected-route
  console/network health are not recorded as passing. No auth gate was bypassed
  and no hosted Supabase state was changed.
- No route, database, migration, RLS, policy, schema, hosted configuration,
  authentication behavior, business logic, or user data changed. The approved
  actor RPC, status presentation/selection work, Library redesign, export
  investigation, Settings language removal, and every other page-specific PDF
  item remain deferred to Batches 2-4. No commit, push, deploy, or Batch 2 work
  was performed.

## 2026-09-08 Part 16F-A theme foundation and core-component polish

- Implemented the cinema-inspired visual foundation as an uncommitted,
  visual-only change on `ui-theme-polish`. Shared semantic CSS variables and
  Tailwind mappings now own the light/dark page, surface, border, text, primary,
  sidebar, and rating colors. Light mode uses the requested `#FAFAFA` page,
  `#141414` sidebar/primary action, white cards, `#E5E7EB` borders, `#111827`
  body text, and `#6B7280` secondary text. Dark mode uses the requested
  `#121212` page, black sidebar, `#1E1E1E` cards, `#2C2C2C` borders,
  `#F5F5F5`/`#A0A0A0` text, and `#F5C518` primary action. Existing green,
  amber, and red semantic status treatments remain distinct.
- Polished shared buttons, cards, inputs, checkboxes, dialogs, responsive
  surfaces, and empty states without changing their behavior or public APIs.
  Default actions are near-black in light mode and cinema yellow with dark text
  in dark mode; outlines remain neutral. Empty states use a compact yellow
  cinema icon tile instead of a large decorative color block.
- Desktop and mobile navigation retain their existing information architecture
  but now use near-black/black chrome, restrained muted labels, a yellow brand
  accent, and a thin yellow left rail for the active destination. Focus styling
  remains visible against the dark sidebar.
- The reusable movie-rating treatment is now a compact yellow star pill with
  dark text and an accessible rating label. Search, library, recommendations,
  detail, and picker consumers continue to use the shared component. Poster-card
  redesign remains explicitly deferred.
- Public browser QA passed in both light and dark themes for `/`,
  `/auth/login`, and `/auth/sign-up` at 390x844, 820x1180, and 1366x768. Every
  case rendered the expected theme palette with no horizontal overflow; visual
  inspection of the home and login surfaces passed, the UI theme control
  switched and persisted correctly, `/auth/sign-up` rendered rather than 404,
  and browser warning/error logs were empty.
- Authenticated local visual QA across the protected-route matrix remains
  pending. The repository has no local-only authenticated fixture or mock-auth
  mode, and this milestone explicitly forbids touching hosted Supabase data.
  The deployed Preview cannot validate these uncommitted styles. Protected
  source contracts and focused UI tests pass, but that is not represented as a
  substitute for browser coverage; Part 16F-A is therefore not marked fully
  accepted yet.
- Repository validation passed: `npm run lint`; `npx tsc --noEmit`;
  `npx vitest run` with 74 files/734 tests; `npm run build` with all 37 routes;
  `npm run scan:client-secrets` across 507 browser artifacts; and
  `git diff --check`. The focused theme/auth/discovery/library/lists/statistics
  suite also passed with 7 files/85 tests.
- No database, authentication flow, authorization, business logic, server
  action, route, dependency, migration, policy, schema, hosted configuration,
  or deployment changed. Tag `part-16e-preview-acceptance-pass` remains on
  `f985a99` and was not moved. No commit or push was created, and Part 16F-B and
  Part 17 have not begun.

## 2026-09-09 Existing-account signup and login feedback finalization

- The existing-account signup UX preserves native Supabase Auth error handling:
  `user_already_exists` and `email_exists` are handled before the
  compatibility-only message fallback (`User already registered` / already
  exists). The Server Action returns a typed `account_exists` result before
  pending-verification state is written and before any verification redirect.
- Existing confirmed-account signup now shows the explicit **Account already
  exists** feedback path, with the safe message **An account with this email
  already exists.**, instead of navigating to verification. The UI retains the
  visible **Sign in instead** and **Forgot password?** actions; generic provider
  failures remain safely mapped and raw provider details are not exposed.
- Invalid login credentials now use the professional, privacy-safe **We couldnt
  sign you in** feedback state. This does not introduce a service-role or admin
  lookup, an account-enumeration endpoint, or client-side inference from an
  obfuscated Auth response.
- New-signup success still writes only the pending-email state and redirects to
  `/auth/verify-email`. OTP verification, resend/countdown, recovery, session,
  onboarding, and established login behavior remain preserved.
- Automated regression coverage locks the native codes, legacy fallback, safe
  generic failures, absence of pending state/redirect on existing-user errors,
  prominent existing-account and invalid-login feedback, and the successful
  signup verification path.
- Earlier live QA observed Supabase's obfuscated/fake signup success response
  rather than the native existing-user errors. Live authentication QA was later
  resolved by correcting the Supabase Auth phone-confirmation configuration and
  deploying the finalized signup/login feedback changes. The finalized
  authentication changes were merged into `master`, pushed, deployed to
  Preview, and verified before returning to `ui-theme-polish`.

## 2026-09-08 Part 16E password-recovery persistence investigation

- Final result: **PREVIEW ACCEPTANCE PASS**. A fresh disposable account on the
  canonical deployed Preview retained its identity and every controlled
  application-data fixture through an ordinary logout/login, real email-based
  password recovery, and another logout/login using the new password. The
  earlier one-off data-loss observation did not reproduce.
- The target guard passed before the investigation's authenticated mutations.
  The tested origin was `https://watch-flow-preview.vercel.app/`; its live CSP
  named only Supabase project `pupzjbtjxtswslagxrbk` for the application data
  connection and did not name or contact `watchflow-dev`.
- The distinctive controlled fingerprint included an edited profile, complete
  application and notification preferences, three Library movies, favourite,
  status, priority, rating and review metadata, a two-item ordered Watch Next
  queue, a timezone-aware schedule with a note, and a two-item ordered custom
  list. All fixtures were verified before recovery, after recovery, and after a
  fresh password login. The already-completed profile did not re-enter
  onboarding.
- Identity classification: the recovery session and subsequent password login
  resolved to the same Auth ownership UUID. The raw UUID was deliberately not
  retained in this handoff, but identity continuity is proven by continued
  ordinary-client access to the exact pre-existing `profiles`,
  `user_preferences`, `user_movies`, queue/schedule, `lists`, and `list_movies`
  rows under policies that compare ownership to `auth.uid()`. No rows were
  deleted, overwritten, orphaned, or merely hidden.
- The static audit found no recovery data-loss path. Forgot password calls
  `resetPasswordForEmail`; callback/confirm exchange or verify the recovery
  credential; password update calls `auth.updateUser({ password })`; and login
  uses `signInWithPassword`. None creates or deletes an Auth user or mutates
  application tables. Logout is local-session-only. Existing-profile
  onboarding does not recreate rows. Profile/preference creation triggers run
  only after a new `auth.users` insert and use conflict-safe initialization.
  Cascades are reachable only from explicit owner-scoped library/list/account
  deletion paths, not from recovery.
- Exact root-cause conclusion: no product data-loss defect was found. The prior
  failure lacked a controlled before/after ownership fingerprint or UUID proof
  and is classified as an evidence-attribution error unless independent hosted
  logs later establish a different event. Applying a speculative behavior or
  database fix would therefore be incorrect.
- A focused source-contract regression now locks recovery to the existing
  identity-preserving Auth operations and rejects Auth-user deletion/creation
  or profile, preference, library, queue/schedule, and list mutations in the
  recovery surface. No application behavior changed and no migration was added
  or modified.
- Post-recovery CSV and JSON exports were downloaded through the browser and
  inspected without recording private identifiers. CSV contained all three
  Library rows plus the expected favourite, priority, rating, review, scheduled
  date, and timezone values. JSON contained the profile, preferences, Library,
  schedule, and custom-list fingerprints. Browser warning/error logs were empty
  and both attachment responses completed as downloads.
- Final repository validation passed: `npm run lint`; `npx tsc --noEmit`;
  `npx vitest run` with 73 files/729 tests; `npm run build` with all 37 routes;
  `npm run scan:client-secrets` across 507 browser artifacts; and
  `git diff --check`. The first sandboxed build attempt could not fetch the
  Google font; the permitted network-enabled rerun passed and is the build
  result of record.
- The disposable account and its distinctive fixtures remain available for
  review. They must not be deleted without a separate explicit authorization.
  No credential, recovery link, token, cookie, mailbox content, or environment
  value is recorded in this file.
- Part 17 has not begun. The next action is review, followed by explicitly
  authorized disposable-account cleanup if desired; do not commit or deploy
  these unreviewed changes.

## 2026-09-07 Part 16E final deployed Preview acceptance QA

- Final result: **PREVIEW ACCEPTANCE FAIL**. The canonical isolated Preview and
  nearly the entire required authentication, product, responsive, browser-health,
  export, two-user isolation, and deletion matrix passed. Acceptance is blocked
  by an unexplained loss of User A's previously persisted library and profile
  state after a successful password-recovery flow and subsequent login to the
  same Preview account.
- The target guard passed before authenticated mutations. The live deployment
  used the exact `watchflow-preview` Supabase project origin in its CSP and did
  not expose or contact `watchflow-dev`. The tested application origin was
  `https://watch-flow-preview.vercel.app/`.
- Fresh signup, delivered real-email OTP, invalid-code handling, resend with the
  newest code, verification, onboarding, established login, session refresh,
  logout/login, password-recovery request, and password update all completed.
  Human assistance was limited to private mailbox/code/password steps. The
  initial recovery email incorrectly targeted a removed Vercel hostname; the
  user corrected the hosted Preview Auth URL configuration and a newly issued
  recovery link then reached the deployed update-password page successfully.
- Before recovery, authenticated product checks passed for server-side movie
  search and details, private library mutations and personal metadata, Watch
  Next ordering/reordering/removal, timezone-aware schedule create/edit/remove,
  custom list create/edit/membership/order/removal, picker, recommendations and
  reasoning, statistics, profile, preferences, notification preferences, and
  browser-downloaded CSV/JSON exports. Refresh and route-revisit persistence
  passed during those workflows.
- Release-blocking persistence defect: after recovery and login with the same
  stored account identifier on the same pinned Preview project, the earlier
  three-movie library and customized profile/timezone were absent and the
  timezone had reverted to its default. Source inspection found the password
  update path only updates the Auth password and does not intentionally delete
  application data. The underlying identity/database cause is unresolved and
  must be audited in hosted Supabase Auth and database logs; no cause is assumed
  from the browser evidence alone.
- Broad two-user isolation passed through ordinary authenticated clients with no
  service-role bypass. User B could not read or mutate User A's library,
  favourites, personal metadata, Watch Next queue/order, schedule note/timezone,
  custom list/membership/order, profile, preferences, notifications, or private
  identifiers through normal pages, direct resource URLs, CSV, or JSON export.
  User B's exports contained only User B's empty private dataset.
- Authenticated responsive checks passed at 390x844, 820x1180, and 1366x768
  across 15 protected routes with no horizontal overflow, clipped controls, or
  unusable dialogs. Keyboard Escape/focus-return behavior passed. No React
  hydration error, CSP violation, or browser console warning/error was observed
  during the completed normal, OTP, protected, isolation, or cleanup journeys.
- The explicitly authorized dedicated disposable account deletion passed: the
  destructive confirmation completed, the app redirected with the deletion
  result, and subsequent protected navigation required login. The retained QA
  A/B accounts were not deleted.
- Final repository validation passed: `npm run lint`; `npx tsc --noEmit`;
  `npx vitest run` with 73 files/728 tests; `npm run build` with all 37 routes;
  `npm run scan:client-secrets` across 507 browser artifacts; and the GitHub
  Release Quality run for exact SHA `4e2283c`. The sandboxed exact `npm test`
  process launch was denied by Windows `spawn EPERM`; the approved direct Vitest
  run is the passing test evidence. The build's initial sandboxed Google-font
  network denial passed on the approved network-enabled rerun.
- Cleanup completed with explicit authorization. Temporary isolation rows,
  User A's named isolation list and its membership, the two named library movie
  fixtures and their cascading queue/schedule/personal metadata, User B's two
  downloaded export files, and the dedicated disposable account were removed.
  User A's Library, Watch Next, Schedule, and Lists ended empty. No credentials,
  tokens, mailbox contents, or environment-variable values were retained here.
- No application source, deployment, dependency, migration, schema, policy, or
  grant changed in this run. The user made the hosted Auth URL correction; this
  context update is the only repository change.
- Exact next milestone: audit whether the recovery flow changed Auth identity or
  orphaned/failed to load profile and user-owned rows, reproduce and fix the
  post-recovery persistence loss, then rerun the affected session/persistence,
  library, profile, and export acceptance items. Part 17 must not begin until
  the rerun passes.

## 2026-09-05 Part 16E deployed Preview acceptance QA rerun

- Final result: **PREVIEW ACCEPTANCE NOT READY**. The canonical deployment is
  correctly isolated on `watchflow-preview`, and public route/responsive checks
  pass, but current deployed OTP-state browser health has a confirmed hydration
  failure. A minimal local fix passes its regression but has not been deployed.
  Dedicated Preview QA identities and disposable signup/recovery inboxes are
  also still unavailable, so the full authenticated acceptance gate cannot pass.
- Target guard passed before the only Auth request. Linked CLI metadata names
  `watchflow-preview` and its project-ref file agrees with that metadata. The
  live HTTP 200 response CSP pins exactly the corresponding Supabase HTTPS and
  WebSocket hostname, with the expected `nosniff`, frame denial, referrer, and
  restrictive permissions headers. No `watchflow-dev` destination was observed.
- Public deployed evidence passes: landing/login/sign-up/forgot-password/
  verify-email responses, safe callback/confirmation handling, 21/21 anonymous
  protected-route redirects, controlled recovery-session errors and 404, local
  signup validation, keyboard order, and neutral invalid-login copy. The
  in-app browser recorded zero warnings/errors for the normal public and
  invalid-login paths. `/auth/sign-up` returned HTTP 200.
- Public responsive Playwright passed all 13 widths from 320x568 through
  1920x1080. The full run passed 12 widths and one 1920x1080 navigation timed
  out; its focused rerun passed. Agent-browser checks at 390x844, 820x1180, and
  1366x768 found no horizontal overflow or control-boundary violation. A
  separate transient reset-page document/font timeout also passed immediately
  on focused rerun and is not classified as an application defect.
- Confirmed deployed defect: a synthetic, non-submitted pending-verification
  state rendered and accepted six-position keyboard/paste input, but browser
  diagnostics captured React hydration error 418. Root cause was the resend
  countdown calling `Date.now()` independently for the server render and first
  browser render. The local fix now renders a stable disabled availability
  placeholder, starts the clock after hydration, and preserves the live
  countdown. Its focused local production-browser regression passes with no
  browser failure.
- Browser-harness false failures were corrected without changing product
  behavior: Confirm password locators are exact, logged-out/recovery assertions
  use the current headings, logout uses the current login heading, and the
  synthetic pending-verification cookie derives its origin from Playwright's
  configured base URL. Focused Auth source coverage passes 15 tests.
- The only configured QA A/B identities remain pinned to `development` and an
  independently matching non-Preview Supabase target. They were not repurposed.
  No Preview QA A/B credentials, disposable signup/recovery inbox, or existing
  authenticated Preview session is available. Signup delivery, real OTP invalid/
  resend/verification, onboarding, established login/session/logout, recovery,
  every protected product mutation/read, browser-managed exports, authenticated
  responsive UI, and two-user isolation remain **BLOCKED**, not passed.
- Account deletion is **DEFERRED**: there is no dedicated disposable Preview
  deletion identity and the one-use deletion authorization is false. QA A/B,
  developer, owner, and personal accounts were not used.
- Final local validation passes: `npm run lint`; `npx tsc --noEmit`; exact
  `npm test` with 73 files/728 tests; `npm run build` with all 37 static pages;
  `npm run scan:client-secrets` across 507 browser artifacts; and
  `git diff --check`. Initial sandboxed test/browser/build process or network
  denials were rerun in the permitted environment and are not recorded as
  application failures.
- No deployment, database, account, QA row, dependency, migration, schema,
  policy, grant, or hosted configuration changed. Only the OTP Client Component,
  Auth route source regression, three Playwright files, one Playwright helper,
  and this handoff changed. Generated screenshots/traces/videos were removed.
- Exact next milestone: deploy the reviewed OTP hydration fix to the canonical
  Preview, provision dedicated `watchflow-preview` QA A/B identities plus
  disposable signup/recovery inbox inputs, and rerun the full authenticated,
  email, responsive, browser-health, isolation, and export matrix. Run deletion
  only with its distinct one-use account and explicit authorization. Part 17
  must not begin until Part 16E passes.

## 2026-09-01 Part 16E deployed Preview acceptance QA

- Final result: **PREVIEW ACCEPTANCE NOT READY**. The canonical deployed origin
  is reachable and its database-target guard passes, but the required
  authenticated acceptance, responsive, browser-health, email, and two-user
  journeys could not run with valid Preview identities in a browser-capable
  environment. This is a blocked evidence gate, not a confirmed application
  defect and not authorization for public production.
- Target guard: the existing linked-project metadata identifies
  `watchflow-preview`. The deployed landing/login/sign-up responses returned
  HTTP 200; their CSP and all 16 discovered browser JavaScript bundles contained
  only the exact linked Preview Supabase hostname, including its expected HTTPS
  and WebSocket origins. No foreign Supabase hostname or `watchflow-dev`
  destination was observed. No authenticated mutation preceded this guard.
- Public HTTP acceptance passes: landing, login, sign-up, forgot-password, and
  verify-email content/status checks; 21/21 anonymous protected-route redirects;
  safe callback, confirmation, and untrusted-next handling; exact Preview CSP,
  nosniff, frame denial, referrer, and permissions headers; and a controlled 404.
  `/auth/sign-up` returned 200. These are automated HTTP results, not browser or
  responsive results.
- Browser automation is **BLOCKED** before page execution. Repository
  Playwright failed before its first worker with Windows `spawn EPERM`; a direct
  Playwright Chrome launch failed before browser creation with the same error.
  The separate browser connector required approval while approval was disabled.
  No browser screenshot, trace, video, credential, cookie, token, or private
  content was retained.
- The configured QA A/B inputs remain explicitly development-targeted. A
  fail-closed, nonprinting ordinary-client Preview login probe revalidated the
  exact deployed target and then received `invalid_credentials` for both
  identities. Consequently signup/OTP/onboarding/recovery, established login
  and session persistence, all protected product mutations, browser-managed
  exports, responsive authenticated UI, console/network health, and two-user
  isolation are **BLOCKED**, not passed. No QA row or account was mutated.
- Account deletion is **DEFERRED**: neither a dedicated disposable Preview
  deletion identity nor explicit one-use authorization is configured. QA A/B
  were not used.
- Local validation: `npm run lint` and `npx tsc --noEmit` passed. Exact
  `npm test` was blocked before config load by Windows `spawn EPERM`; the
  documented native-loader/single-worker fallback passed 73 files/727 tests.
  `npm run build` compiled successfully and then was blocked starting Next's
  TypeScript child by `spawn EPERM`, so no local build pass is claimed.
  `npm run scan:client-secrets` passed 260 browser artifacts, and
  `git diff --check` passed before and after this documentation update.
- No production behavior, test, dependency, migration, database object,
  deployment configuration, account, or hosted data was changed. The only task
  change is this project-context evidence update.
- Exact next milestone: **Part 16E deployed Preview acceptance QA rerun —
  blocked-evidence closure**. Provision dedicated `watchflow-preview` QA A/B
  identities plus disposable signup/recovery inbox inputs, use a browser-capable
  runner, rerun the full acceptance/responsive/health/isolation/export matrix,
  and run deletion only if its distinct one-use account and authorization are
  supplied. Part 17 must not begin until Part 16E passes.

## 2026-08-30 final Part 15.5E beta-readiness rerun

- Final result: **READY TO BEGIN PART 16 PREVIEW DEPLOYMENT**. This permits an
  isolated Preview and its online QA, not a public production launch.
- `HEAD` and `origin/master` are `2bb576a`. GitHub Release Quality run
  `33268937218` passed every job step for that exact SHA: locked install,
  PostgreSQL 18 FROM-ZERO rebuild, both SQL audits, lint, TypeScript, exact
  unit/source tests, full production build, client-secret scan, Chrome install,
  and public responsive Playwright.
- Hosted development readiness passes with zero profile/preference backfill
  gaps. Profile hardening is applied: authenticated has table SELECT, no
  INSERT/table UPDATE/DELETE/TRUNCATE/REFERENCES/TRIGGER, and UPDATE only on the
  six intended profile columns. Hosted production-security findings are zero.
- Fresh signup, delivered six-digit OTP, onboarding, established login/session,
  link-based recovery, and dedicated disposable account deletion have passing
  release-smoke evidence. The user-reported real authenticated browser journey
  covers the major protected product workflows and is recorded as MANUAL PASS.
- QA A/B RLS and comprehensive two-way isolation pass for user-owned data,
  representative mutations/RPCs, private identifiers, and CSV/JSON exports
  without a service-role/admin bypass.
- Windows automated authenticated Playwright remains BLOCKED before worker
  startup by `spawn EPERM`; no local browser PASS is claimed. A fresh
  authenticated mobile/tablet and browser-managed export save/open sweep is
  deferred to Preview. Current manual browser, authenticated route/RLS, and
  Linux public browser evidence is not invalidated by this host limitation.
- Preview must use a new production Supabase project, apply all migrations from
  zero, use separate Vercel/environment/Auth configuration, and never connect
  to `watchflow-dev`.
- This consolidation changes documentation only and remains uncommitted.

## 2026-08-30 Part 15.5G final two-user isolation verification

- A guarded, one-run development audit signed in both designated QA users with
  the public publishable key and ordinary cookie-based authenticated Supabase
  clients. It used no service-role/admin client, did not bypass RLS, verified
  the exact development-project pin, and emitted no credential, identity,
  private value, export content, cookie, or token.
- The audit created uniquely marked temporary data for each QA user and proved
  both `QA A -> QA B` and `QA B -> QA A` isolation for profiles, preferences,
  library relationships and all personal movie fields, favourites, ratings,
  reviews, watched dates, Watch Next membership/order, schedule notes/timezones,
  custom lists, memberships, and list ordering. Shared `movies` metadata was
  treated as intentionally common.
- Representative foreign SELECT, UPDATE, DELETE, and ownership-derived RPC
  attempts returned no accessible/changed rows or the expected safe rejection.
  Cross-parent list membership insertion was also rejected. Follow-up reads by
  the owning user proved that the targeted rows survived unchanged.
- Authenticated HTTP route checks returned each user's private routes, excluded
  the other user's unique markers, rendered nonrevealing not-found content for
  foreign movie/list identifiers, and preserved owned-detail access. Picker,
  Recommendations, and Statistics route output contained no foreign private
  markers; focused ownership-source contracts cover their authenticated
  `user_id` scoping and RLS-backed reads.
- Each user's CSV and JSON exports contained that user's controlled marker and
  excluded the other user's marker and email. Export generation used the normal
  authenticated application routes; no database/admin substitute was used.
- Audit cleanup removed only the uniquely identified temporary lists and
  library rows, restored any guarded profile/preference state, and verified the
  original Watch Next queue IDs and positions exactly. A subsequent guarded
  preflight found no stale audit markers. No account, policy, schema, hosted
  configuration, or non-QA data was changed.
- The existing hosted RLS integration suite passes 1 file/5 tests. Focused
  discovery/statistics/export/settings/list/library ownership contracts pass 7
  files/77 tests. `git diff --check`, lint, and direct TypeScript pass. Exact
  `npm test` is blocked before config load by Windows `spawn EPERM`; the full
  native-loader, single-thread fallback passes 73 files/727 tests.
- The dedicated Playwright two-user isolation case was enabled and selected,
  but Windows denied the worker child process with `spawn EPERM` before the test
  body or a browser launched. No browser mutation occurred. Browser isolation
  evidence is therefore **BLOCKED**, not PASS; database/RLS, authenticated
  route, export, and source-contract isolation evidence passes.
- This milestone changes documentation only. The one-run ignored audit harness
  was removed after execution, and all changes remain uncommitted.

## 2026-08-30 Part 15.5G authenticated browser QA attempt

- The guarded Playwright configuration discovered all three authenticated smoke
  cases without a guarded/skip prefix, establishing that the loopback,
  development-target, exact Supabase URL pin, and dedicated QA configuration
  gates are satisfied without printing their values.
- The already-running loopback application returned HTTP 200, and a read-only
  runtime check confirmed its CSP contains both the exact pinned Supabase HTTPS
  origin and corresponding WebSocket origin. Reuse was enabled only for the
  subsequent guarded command after those checks passed.
- No repository Playwright browser test executed. The guarded one-worker run
  failed before the first worker when Windows denied Playwright's Node child
  process with `spawn EPERM`. A separate direct headless Chrome launch also
  failed before browser creation with `spawn EPERM`.
- The available direct Playwright browser connector could not be used because
  this session's tool policy requires approval while approval is disabled. No
  page was opened through that connector. Server-render fetches or source tests
  were not substituted for the requested real browser evidence.
- Result: every authenticated journey, persistence, export, responsive, and
  browser-health item remains **BLOCKED**, and authenticated browser QA is not
  passing. No QA user was mutated, QA User B was untouched, account deletion was
  not run, and no credential, cookie, token, screenshot, trace, video, or private
  export was printed or retained.
- This verification changes documentation only. It does not change application
  code, tests, workflows, dependencies, migrations, hosted databases, Auth
  configuration, or production data.

## 2026-08-29 Part 15.5G hosted profiles privilege drift

- Hosted development catalog evidence found authenticated table privileges
  `DELETE`, `INSERT`, `REFERENCES`, `SELECT`, `TRIGGER`, and `TRUNCATE` on
  `public.profiles`; table-level `UPDATE` was correctly absent and narrow
  column UPDATE grants remained present.
- Reachable and reflog Git history contains no broad profiles grant to
  `authenticated` and no profile default-privilege statement. The reconstructed
  baseline explicitly revokes browser-role table privileges before restoring
  SELECT/narrow UPDATE, so it did not cause the hosted drift. The hosted set is
  exactly PostgreSQL table `ALL` minus `UPDATE`: the original broad grant is in
  the older unversioned hosted baseline/default ACL, while
  `202607220003_user_settings.sql` removed only table UPDATE and therefore left
  the other six privileges behind. The absent original DDL means repository
  evidence cannot distinguish an explicit legacy `GRANT ALL` from an old ALL
  default ACL without inventing provenance.
- New forward-only migration
  `202608290001_profiles_privilege_hardening.sql` revokes every profile table
  privilege from `PUBLIC`/`anon`, removes authenticated INSERT/table UPDATE/
  DELETE/TRUNCATE/REFERENCES/TRIGGER, and restores only authenticated SELECT and
  UPDATE on `full_name`, `avatar_url`, `country`, `timezone`, `updated_at`, and
  `onboarding_completed_at`. It does not change RLS, policies, Auth trigger/
  cascade behavior, default privileges, functions, or service-role access.
- Readiness/security SQL now audits all seven profile table privileges for both
  API roles, exact profile UPDATE columns, and table-level UPDATE. Focused source
  contracts pass 5 files/39 tests. A disposable PostgreSQL 18 FROM-ZERO rebuild
  applied all 11 migrations with zero readiness/security failures; a separate
  exact ALL-minus-UPDATE simulation reproduced the hosted six-privilege set and
  the new migration reduced it to SELECT plus the six intended UPDATE columns.
- Final repository gates: `git diff --check`, lint, and direct TypeScript pass.
  Exact `npm test` remains blocked before config load by Windows `spawn EPERM`;
  the supported native-loader fallback passes 73 files/727 tests. The final
  FROM-ZERO readiness run has zero `MISSING` results and the production security
  audit has zero findings.
- The migration was not applied to Supabase. Review and deliberate development
  application remain required before rerunning the hosted audit.

## 2026-08-29 Part 15.5G auth production-build regression

- The first clean Ubuntu release-quality run passed dependency installation,
  the PostgreSQL FROM-ZERO rebuild and both SQL audits, lint, direct
  TypeScript, and 71 files/716 tests. `npm run build` then compiled and
  completed TypeScript but failed while prerendering `/auth/login` because
  uncached data was accessed outside Suspense.
- Exact source path: `/auth/login` awaited `redirectAuthenticatedUser()` at
  page scope; that helper constructed the cookie-bound server Supabase client,
  whose first request-time operation is `await cookies()`, then called the
  uncached `auth.getClaims()`. With Cache Components enabled and no Suspense
  ancestor, the whole route blocked prerendering before it could emit a static
  shell. Sign-up and verify-email had the same unbounded session-check pattern;
  verify-email also reads its short-lived pending-verification cookie.
- Added a server-only `PublicAuthGate` beneath focused Suspense boundaries on
  login, sign-up, and verify-email. The static `AuthShell` and an accessible
  session-check fallback remain prerenderable; cookie/claims and pending-email
  reads are deferred to request time. Update-password and auth-error already
  had correct local Suspense boundaries, and forgot-password remains static.
- No dynamic route opt-out, Cache Components change, auth-check removal,
  Client Component conversion, workflow weakening, Supabase security change,
  dependency, environment variable, or database migration was introduced.
- Verification: `git diff --check`, lint, and direct TypeScript passed. Focused
  auth/onboarding passed 12 files/98 tests; the full native-loader fallback
  passed 72 files/721 tests, and the client-secret scan passed 260 browser
  artifacts. Exact `npm test` remains blocked before config load by Windows
  `spawn EPERM`. `npm run build` compiled successfully and then hit the same
  Windows denial starting Next's TypeScript child, before static generation;
  no local build pass is claimed. Commit/push is still required for the
  unchanged Ubuntu workflow to provide authoritative build and prerender
  evidence.

## 2026-08-28 Part 15.5F release blocker remediation

- Fixed the development guard's loader-order defect without weakening its
  exact URL pin. `.env.local` remains authoritative for app configuration,
  `.env.test.local` supplies only missing QA values, final declarations win
  within each file, and explicit shell/CI values remain authoritative.
- Reconstructed `202607200001_base_schema.sql` from Git, docs, code, later
  migrations, verification SQL, and guarded development OpenAPI evidence. It
  creates the pre-Phase-3 profiles/movies/user_movies contract, RLS, grants,
  checks, cascades, and profile trigger while leaving later columns/tables to
  their existing migrations.
- Executed a genuine FROM-ZERO rebuild in a disposable local PostgreSQL 18
  cluster. The first attempt identified a baseline policy-name collision; the
  corrected baseline plus all nine existing migrations then applied cleanly.
  Both SQL audits passed the rebuilt final schema with zero security findings.
- Guarded development evidence now passes: OpenAPI table/column and current
  RPC contracts; QA A/B RLS (5 tests); reversible onboarding ownership (4);
  TMDB limiter behavior (10); and 15/15 authenticated protected-route reads for
  each QA account. Exact hosted catalog SQL remains blocked by absent database
  connection credentials/linked CLI.
- Safely patched the Next/PostCSS/Nanoid production path and current ESLint
  transitive advisories. Production-only and full npm audits report zero
  vulnerabilities; no force or major upgrade was used.
- Added an Ubuntu non-live workflow for `npm ci`, FROM-ZERO PostgreSQL
  verification, lint, TypeScript, unit/source tests, build, client-secret scan,
  and public responsive Playwright. It contains no real QA or hosted Supabase
  secret and is not yet executed because changes remain uncommitted/unpushed.
- Remaining blockers: hosted development catalog SQL, Playwright/live browser
  flows, disposable inbox OTP/recovery, separately authorized deletion, and a
  successful clean-environment workflow/build run. See
  `docs/RELEASE_BLOCKER_REMEDIATION.md`.

## 2026-08-27 Part 15.5E final beta regression QA

- Part 15.5D is committed at `480303f`; QA began from a clean tree. Repository
  hygiene, conflict checks, ignored environment/QA artifacts, direct
  TypeScript, lint, public HTTP route smoke, and client-secret scanning pass.
- The version-controlled migration sequence has nine unique timestamps and
  compatible incremental dependencies. It cannot recreate the complete schema
  from zero because the original `profiles`, `movies`, and `user_movies` base
  migration remains absent. A source contract now preserves that explicit gap.
- The live safety gate failed closed: `E2E_TARGET_ENV` is development and both
  QA accounts are configured, but the configured and independently expected
  Supabase URLs do not exactly match. No live read, mutation, email, RLS,
  provider, or destructive workflow was attempted after that result.
- Full source/unit coverage passes through the supported runner loader. The
  required `npm test`, Playwright worker startup, integration fork pool, and
  Next TypeScript child remain blocked by Windows `spawn EPERM`; Next bundle
  compilation and direct TypeScript succeed.
- Production dependency audit fails on three high-severity transitive
  Next/PostCSS/Nanoid findings for which npm reports no available fix. Full
  audit also reports development-tool findings.
- Overall result: **FAIL / NO-GO for Part 16 Preview deployment** until the
  base-schema provenance, exact development target pin, dependency findings,
  live guarded regression matrix, and executable browser/build environment are
  resolved. See `docs/FINAL_BETA_QA.md` for the complete PASS/FAIL/BLOCKED
  matrix.

## 2026-08-26 Part 15.5C app discoverability and user friendliness

- Confirmed Part 15.5B is committed at `41cb4b4`; the milestone began from a
  clean worktree. The older Part 15.5B status below is retained as historical
  handoff evidence and is superseded by this section.
- Replaced the flat authenticated destination list with one shared, ordered,
  semantic group model used by desktop and mobile: Home; Your movies;
  Discover; Insights; Account. Current-route semantics, text labels, icons,
  focus behavior, Settings, sign out, and the existing drawer are preserved.
- Canonical route names are Dashboard, Search, Library, Watch Next, Schedule,
  Lists, Movie Picker, Recommendations, Statistics, Import Movies, and
  Settings. Contextual CTAs remain verb-led.
- Refined every major protected page's purpose copy and key actions. Dashboard
  now prioritizes a small state-aware Next actions area and Library overview;
  Library adds a status guide and explicit selection mode; Movie detail
  separates Movie information, Your WatchFlow details, and its destructive
  removal section.
- Watch Next explicitly contrasts Want to Watch; Lists explicitly contrasts
  the immediate queue and moves deletion to a separated detail section; Picker
  collapses optional filters; Recommendations reduces competing cold-start
  actions while preserving transparent reasons; Schedule/Statistics/Profile
  remove implementation language; Import progressively explains CSV matching;
  Settings uses Data & Account with exports above Danger Zone.
- Added `lib/ux/discoverability.test.ts`, guarded read-only
  `e2e/discoverability.spec.ts`, and updated existing canonical-label/browser
  contracts. Created `docs/DISCOVERABILITY_UX_AUDIT.md` and updated Product,
  Architecture, Testing, and Production Readiness documentation.
- Pre-edit real-app authenticated HTTP rendering used both guarded QA accounts:
  all 15 static protected routes returned 200 for each account, both owned
  movie details returned 200, and the populated account's owned list detail
  returned 200. The lighter account exposed empty Watch Next, Schedule, Lists,
  and limited Statistics states. No user data was mutated.
- Final local verification: lint and direct TypeScript passed; the focused
  discoverability suite passed 4 files/53 tests; and the complete runner-loader
  fallback passed 69 files/707 tests. The required `npm test` entry point hit
  Windows `spawn EPERM` twice before config load.
- Guarded discoverability Playwright loaded four cases and responsive
  Playwright loaded 17 cases, but both hit `spawn EPERM` before a worker on two
  attempts. Direct Chrome startup also failed with access denied, so no fresh
  interactive viewport, console/network, focus, or keyboard pass is claimed.
- The final client-secret scan passed 260 current browser artifacts (an earlier
  pre-build scan passed 325). Next compiled the
  production bundle successfully twice, then hit `spawn EPERM` while launching
  its TypeScript worker; direct TypeScript passed. `/auth/sign-up` returned 200.
- Database: no migration, table, column, function, policy, grant, index,
  trigger, dependency, or environment variable was added or changed.
- Current milestone: Part 15.5C - App Discoverability & User Friendliness.
- Next milestone: Part 15.5D - Final Visual/UI Polish.

## 2026-08-17 Part 15.5B first-time onboarding

- Added protected `/onboarding` with three URL-backed, refresh-safe steps:
  Welcome, Personalize, and First Movies. It uses a focused branded shell
  without the authenticated navigation sidebar.
- Migration `202608170001_part_15_5b_first_time_onboarding.sql` adds nullable
  `profiles.onboarding_completed_at`. It backfills every profile present at
  deployment so established users remain complete; profiles created afterward
  default to null. It grants authenticated UPDATE only on the new column and
  relies on existing own-profile RLS. It was not applied remotely.
- OTP verification now reads the verified user's profile after `getUser()`:
  incomplete profiles enter `/onboarding`; completed or missing legacy
  profiles enter `/dashboard`. A schema/read failure also falls back to
  Dashboard so a staggered manual migration cannot break email verification.
- Personalize persists only settings already used by the product: profile
  timezone, preferred TMDB search language, and grid/list Library view. Genre
  preferences are deferred because the current picker/recommendation engine
  consumes owned library metadata and activity and has no genre-preference
  contract.
- First Movies reuses `searchTmdbMoviesForCurrentUser`, its per-user database
  limiter and in-flight deduplication, shared metadata ingestion, unique
  duplicate protection, and the Part 12 status RPC. Choices are only Want to
  Watch and Watched; status changes do not invent `watched_at`.
- Movie additions and Step 2 preferences persist immediately. Finish and Skip
  only stamp completion, preserve partial data, revalidate private product
  routes, and redirect to Dashboard. The app is not globally gated.
- Existing empty discovery/Statistics states were retained; Dashboard adds a
  compact Import Movies quick action so zero-movie completion still exposes
  Search, Import, and Library paths.
- Added unit/source/migration contracts, guarded live onboarding RLS coverage,
  and guarded Playwright flows for completion, skip, refresh, status choices,
  two-user isolation, and the requested viewport matrix. Delivered OTP-to-
  onboarding execution remains dependent on a disposable inbox and hosted Auth
  configuration.
- Verification on 2026-08-17: clean lint and direct TypeScript passed; focused
  onboarding/auth passed 8 files/75 tests; the full runner-loader fallback
  passed 68 files/688 tests. Required `npm test` was blocked before config load
  by `spawn EPERM` twice. Onboarding Playwright loaded four guarded/skipped
  cases; responsive Playwright hit `spawn EPERM` twice before a browser worker.
  The final client-secret scan passed 260 artifacts. Next compiled twice, then hit
  `spawn EPERM` starting its TypeScript child, so build is not claimed passed.
  Live migration, OTP delivery, database isolation, and authenticated browser
  evidence remain blocked and were not simulated as passes.
- Current milestone: Part 15.5B - First-Time User Onboarding.
- Next milestone: Part 15.5C - App Discoverability & User Friendliness.

## 2026-08-15 Part 15.5A authentication + signup email OTP

- Signup is now a server-validated email/password Server Action with full name,
  normalized email, password confirmation, safe errors, duplicate-submit
  protection, and `full_name` Auth metadata for the existing profile trigger.
- Successful unverified signup redirects to `/auth/verify-email`; the legacy
  success route now redirects into the verification recovery state.
- Supabase remains the OTP authority. Verification uses the installed SDK
  `verifyOtp({ email, token, type: "email" })`; resend uses
  `resend({ type: "signup", email })`. Normal login remains password-based.
- Pending email lives for 15 minutes in an HttpOnly, `SameSite=Lax`,
  production-secure, `/auth`-scoped cookie with only email/expiry/resend timing.
  It is not authorization. Success also requires a fresh confirmed Auth user
  and session before `/dashboard`.
- `/auth/verify-email` provides one accessible numeric input rendered as six
  positions, whole-code paste, native keyboard editing, masked email, stable
  feedback space, resend countdown, and change-email cleanup.
- Login, signup, verification, forgot/reset, and auth-error screens share a
  responsive WatchFlow shell. `/auth/callback` and `/auth/confirm` remain for
  recovery, existing emails, and other token-hash flows.
- Focused auth Vitest passed 5 files/42 tests. Lint and direct TypeScript pass;
  the full fallback Vitest run passed 62 files/637 tests; and the current
  251-artifact client-secret scan passes.
- Required `npm test`, Playwright execution, and final Next build are
  environment-blocked by persistent Windows `spawn EPERM`. `npm test` failed
  before loading config twice; the equivalent supported Vitest runner-loader
  command passed all tests. Playwright listed all 10 auth tests successfully
  but failed before server/browser startup twice. Next compiled successfully
  twice and then failed spawning its TypeScript child; direct TypeScript passes.
- No local Supabase Auth config, linked CLI metadata, available Management API
  credential, or disposable mailbox exists. Runtime environment files were not
  read because their values are secret. Hosted OTP length/expiry/rate-limit/
  template state and delivery therefore remain blocked.
- Historical Part 15.5A handoff: Part 15.5B was next and verified signup then
  redirected directly to Dashboard; the Part 15.5B section above supersedes
  that routing behavior.

## 2026-08-12 responsive UX milestone

- Recovered the interrupted 57-file responsive working tree without reset,
  checkout, clean, restore, or component duplication. No truncated files,
  unresolved imports, database changes, or migration changes were found.
- Added a mobile-first shared page/layout/action/empty/data-region system, a
  viewport-constrained dialog system, and a compact labelled mobile/tablet
  navigation drawer. The full labelled sidebar begins at `lg`.
- Updated all public/auth routes and the Dashboard, Search, Library, movie
  detail, Statistics, Lists, Picker, Recommendations, Import, Watch Next,
  Schedule, and Settings route families, including responsive loading, error,
  empty, not-found, filter, bulk-action, and confirmation states.
- Horizontal overflow is fixed at its source; the root does not hide overflow.
  Only labelled Import data regions have explicitly approved local horizontal
  scrolling.
- Added reusable Playwright overflow/boundary/form/dialog checks. The 13-case
  public matrix passed; the final clean-server protected matrix passed 10/10
  at 375x667, 390x844, 768x1024, 820x1180, and 1366x768. The earlier expanded
  protected sweep passed all static routes at 320, 360, 375, 390, 412, 600,
  768, 820, 1024, 1366, 1440, and 1920 widths.
- Local gates: lint and direct TypeScript passed; 59 Vitest files/611 tests
  passed; the Next 16.2.12 production build generated 35 route shells; and the
  478-artifact client-secret scan passed.
- Remaining evidence: the separately guarded destructive account-deletion run,
  delivered password-reset email, real-device/assistive-technology Preview
  checks, and a controlled TMDB search/add smoke that timed out despite direct
  provider HTTP 200 reachability. No responsive test depends on that provider
  smoke.
- Current milestone: responsive implementation and local responsive gate are
  complete in the uncommitted working tree.
- Next milestone: controlled Preview verification, including real devices,
  assistive technology, email links, database catalog/RLS checks, and the
  remaining guarded product workflows.

## 2. Product Overview

WatchFlow is a private, multi-user movie-management SaaS for discovering movies, maintaining a personal library, choosing what to watch next, and planning viewing times.

The implemented flow is:

1. Register or sign in with email and password.
2. Search TMDB from the server and retrieve normalized movie metadata.
3. Add a shared movie record to a private, RLS-protected personal library.
4. Track status, rating, review, priority, watched date, and rewatch intent.
5. Order a Watch Next queue or schedule a local date/time and IANA timezone.
6. Organize personal-library movies into ordered private custom lists.
7. Pick a filtered random library movie or review transparent, rule-based
   recommendations from the private library.
8. Review private, server-calculated personal viewing statistics.
9. Import a downloaded CSV, export private data, and manage account settings.

The product currently supports authentication, profiles, title search, private
libraries, movie management, queueing, scheduling, favourites, private custom
lists, a random picker, rule-based recommendations, CSV import, CSV/JSON
export, settings, a personal Statistics page, and basic dashboard summaries.
It does **not** contain public/global/social analytics, shared lists, AI
recommendations or insights, Series/TV, or payments. Existing notification and
optional calendar implementations and acceptance are recorded in the dated
Part 18 checkpoints above and remain frozen during v1 release finalization.

WatchFlow v1.0 is movies only. Paid launch is deferred; no billing implementation
exists. The completed Part 17 production acceptance is recorded above; this
release-finalization pass has not deployed the current branch.

## 3. Technology Stack

| Area | Actual repository choice |
|---|---|
| Framework | Next.js App Router; `next` pinned and installed as `16.2.12` |
| UI runtime | React and React DOM `19.2.7` installed (`^19.0.0` declared) |
| Language | TypeScript `5.9.3`, strict mode, path alias `@/*` |
| Styling | Tailwind CSS `3.4.19`, PostCSS, Autoprefixer, `tailwindcss-animate` |
| Components | Radix primitives, shadcn-style local components, Lucide icons, `next-themes` |
| Auth/data | Supabase Auth, PostgreSQL, and RLS through `@supabase/ssr 0.12.3` and `@supabase/supabase-js 2.110.7` |
| Movie data | Server-only TMDB API v3 adapter with provider-neutral internal types |
| Validation | Zod `4.4.3` for settings and custom lists; typed custom validators for library/import/TMDB inputs |
| CSV parsing | Custom parser in `lib/import/csv.ts`; no third-party CSV package |
| Charts | No charting dependency; Part 15.1 uses semantic HTML and lightweight CSS bars with visible text values |
| Tests | Vitest `4.1.10`; the committed Statistics baseline has 59 unit/contract files plus a guarded real-Supabase integration configuration |
| Browser E2E | `@playwright/test 1.62.0`, headless Chrome, safe in-memory QA contexts, public regressions, and credential-gated authenticated/two-user/account-deletion/Statistics suites |
| Deployment | Vercel is the intended target inferred from runtime variables/starter UI; no `vercel.json` or deployment record exists |
| Package manager | npm with `package-lock.json` lockfile version 3 |

Part 15 aligns `eslint-config-next` with Next `16.2.12`, migrates ESLint to
the native flat configuration, and overrides Next's internal PostCSS/sharp
versions to audited compatible releases. Final production-only and full
`npm audit` runs both report zero vulnerabilities.

## 4. Repository Structure

| Path | Purpose |
|---|---|
| `app/` | The only App Router root; public/auth routes and protected `(app)` route group |
| `app/(app)/actions/` | Library, management, CSV-import, Part 13 list, and Part 14 picker Server Actions |
| `components/` | Auth, shell, movie, import, settings, library/list UI, Part 14 discovery UI, and reusable UI components |
| `lib/auth/` | Safe redirect validation and auth route contracts |
| `lib/movies/` | Provider contract, TMDB adapter/mapper, authenticated rate limiting, shared metadata cache, movie types, and validation |
| `lib/library/` | Legacy/detail library service plus Part 12 query parsing, URL state, mapping, selection, mutations, queue, schedule, and Supabase adapters |
| `lib/import/` | CSV parsing, mapping, validation, matching, confirmation, persistence |
| `lib/settings/` | Settings adapters/types, formatting, exports, and data controls |
| `lib/lists/` | Part 13 list types, Zod validation, defensive mapping, safe errors, authenticated queries/mutations, and tests |
| `lib/discovery/` | Part 14 private dataset adapter, mapping, picker validation/matching, mood rules, recommendation scoring/diversity, errors, types, and tests |
| `lib/statistics/` | Part 15.1 private query adapter, normalization, pure metric/distribution/timeline calculations, formatting, errors, types, and tests |
| `lib/supabase/` | Browser, server, proxy, auth-context, admin, and safe-error modules |
| `docs/` | Architecture, database, product, testing/security/readiness reports, implementation plan, and this canonical context |
| `supabase/migrations/` | Complete 11-migration sequence from the reconstructed base schema through final profile privilege hardening |
| `supabase/verification/` | Read-only database readiness and production security audit scripts |
| `integration/`, `vitest.integration.config.ts` | Guarded two-user real-Supabase RLS verification plus a separately opted-in limiter contract/concurrency harness with read-only privileged diagnostics |
| `scripts/` | Post-build client-secret-pattern scanner |
| `lib/**/*.test.ts` | Vitest unit, adapter, route/source, and migration-contract tests |
| `e2e/`, `playwright.config.ts` | Public auth/protection/responsive tests plus guarded in-memory QA fixtures, two-user isolation, controlled mutation, CSV, and disposable deletion coverage |
| `app/*.{ico,png}` | Favicon and social metadata images |

There is no `src/app/`, `features/`, or `public/` directory. Extend the existing root `app/` tree; never create a second App Router root.

## 5. Critical Routes

The `(app)` directory is a route group and does not appear in URLs.

| Route | Kind | Access and purpose |
|---|---|---|
| `/` | Page | Public WatchFlow landing page |
| `/auth/login` | Page | Public password login |
| `/auth/sign-up` | Page | Public email/password registration; critical regression route |
| `/auth/sign-up-success` | Page | Legacy public route that redirects to `/auth/verify-email` |
| `/auth/verify-email` | Page | Public pending-signup email OTP entry and recovery state |
| `/auth/forgot-password` | Page | Public recovery-email request |
| `/auth/reset-password` | Page | Recovery-session-gated alias of `/auth/update-password` |
| `/auth/update-password` | Page | Recovery-session-gated password update |
| `/auth/error` | Page | Public callback error display |
| `/auth/callback` | GET Route Handler | Public PKCE code or token-hash callback |
| `/auth/confirm` | GET Route Handler | Public token-hash confirmation callback |
| `/onboarding` | Page | Verified authenticated optional three-step first-time setup; completed users redirect to Dashboard |
| `/dashboard` | Page | Protected dashboard and viewing summaries |
| `/search` | Page | Protected server-side TMDB title search; query key `q` |
| `/library` | Page | Protected server-query library; canonical URL keys `q`, `status`, `watched`, `favourite`, `genre`, `director`, `year`, `yearFrom`, `yearTo`, `ratingMin`, `ratingMax`, `sort`, `view`, `page`, `perPage`; legacy `filter` is accepted |
| `/library/[movieId]` | Dynamic page | Protected stored movie detail, personal management, favourite toggle, and private custom-list membership editor |
| `/lists` | Page | Protected private custom-list summaries, count, create/edit/delete actions, and poster previews |
| `/lists/[listId]` | Dynamic page | Protected owned-list detail, library picker, ordering, and membership-only removal; invalid/missing/foreign UUIDs share one not-found result |
| `/picker` | Page | Protected random picker using explicit private-library filters, URL filter state, and session-memory repeat avoidance |
| `/recommendations` | Page | Protected transparent rule-based recommendations from eligible unwatched private-library movies |
| `/statistics` | Page | Protected personal library summary metrics, status/genre/rating distributions, 12-month watched activity, and watched-movie lists |
| `/import` | Page | Protected seven-step CSV import |
| `/watch-next` | Page | Protected ordered queue |
| `/schedule` | Page | Protected scheduler and Today/Upcoming/Past groups |
| `/settings` | Page | Protected settings overview |
| `/settings/profile` | Page | Protected profile settings |
| `/settings/preferences` | Page | Protected application/search/display defaults |
| `/settings/notifications` | Page | Protected future-notification preferences |
| `/settings/data` | Page | Protected exports and destructive data controls |
| `/settings/data/export/csv` | GET Route Handler | Protected private CSV attachment |
| `/settings/data/export/json` | GET Route Handler | Protected private JSON attachment |
| `/protected` | Page | Protected compatibility route that redirects to `/dashboard`; it no longer renders starter claims/tutorial content |

No `/api/*` route exists. Loading, error, not-found, layout, favicon, and metadata-image files are framework boundaries/assets, not routes.

## 6. Authentication Architecture

- Supabase email/password Auth uses cookie-backed `@supabase/ssr` clients.
- Browser client: `lib/supabase/client.ts`; public URL and publishable key only.
- Server client: `lib/supabase/server.ts`; one request-scoped client using `cookies()`.
- Session proxy: root `proxy.ts` delegates to `lib/supabase/proxy.ts`, preserves every Supabase cookie mutation, calls `auth.getClaims()`, and redirects anonymous protected prefixes to `/auth/login`.
- The protected `app/(app)/layout.tsx` repeats the verified-claims boundary through `lib/supabase/auth.ts` and owner-filters the profile by `claims.sub`.
- Settings, library mutations, imports, exports, discovery reads, and
  Statistics reads, and destructive operations use fresh `auth.getUser()` checks where current
  Auth-server data is required.
- Login calls `signInWithPassword()`, then replaces navigation with `/dashboard` and refreshes Server Components.
- Signup uses a server-validated Server Action, calls `signUp()` with
  `full_name` metadata, stores short-lived pending-email context, and redirects
  to `/auth/verify-email` without creating a protected session.
- Signup confirmation uses the code in `{{ .Token }}`. Verification resolves
  pending email server-side, calls `verifyOtp()` with email/token/type `email`,
  validates the fresh confirmed Auth user/session, then enters `/dashboard`.
- `/auth/callback` supports PKCE `code` exchange and token-hash OTP verification;
  `/auth/confirm` supports token-hash links.
- `lib/auth/safe-redirect.ts` accepts only internal single-slash paths and rejects missing, protocol-relative, or backslash-containing redirect values.
- Recovery uses `/auth/callback?next=/auth/update-password`; the reset/update page verifies claims before the browser calls `updateUser()`.
- Callback OTP types are allowlisted and callback failures use stable reason
  codes rather than provider messages in URLs.
- Sign-out is a cookie-aware Server Action, checks fresh Auth state, clears the
  local session, disables repeat submission while pending, and redirects only
  after Supabase succeeds.
- Browser Supabase configuration is validated before client construction;
  public auth forms map configuration, network, and provider failures to
  controlled messages and never expose a configuration-related `Failed to
  fetch`.
- Auth cards expose page-level `h1` headings; form/provider errors use `role="alert"`, and forgot-password success uses `role="status"`.
- The final Playwright MCP/repository E2E pass confirmed public auth semantics,
  controlled callback failures, keyboard order, and `/auth/sign-up` route
  stability. The real invalid-provider-login case was guarded and skipped in
  that final run; source tests still enforce controlled auth-error mapping.

Authorization warning: use verified `auth.getUser()` for fresh user-sensitive mutation/deletion boundaries; verified `auth.getClaims()` is the established proxy/layout JWT check. Never use `getSession()` as authorization, accept `user_id` from browser input, or use an admin key for login/ordinary user mutations.

Historical regression: `/auth/sign-up` was previously removed during unrelated work and returned 404. It now exists and `lib/auth/routes.test.ts` guards it; re-test after every major milestone.

Account deletion requires exact confirmation, a checkbox, and server-verified `last_sign_in_at` no older than 30 minutes before final Auth admin deletion.

## 7. Environment Variables

Names only are recorded here; values must never enter this file.

| Variable | Purpose | Exposure | Requirement |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL for browser/server/proxy/admin clients | Browser-safe public | Required |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable or legacy anon value under this exact name | Browser-safe public | Required |
| `SUPABASE_SECRET_KEY` | Narrow trusted metadata/account operations plus bounded reminder/calendar RPC executors | Server-only secret | Required for full product |
| `TMDB_READ_ACCESS_TOKEN` | TMDB Bearer token for search/details/import | Server-only secret | Required for movie workflows |
| `NEXT_PUBLIC_APP_URL` | Public application origin for contextual calendar event links | Browser-safe public | Optional |
| `WATCHFLOW_SCHEDULER_SECRET` | Strong bearer credential for bounded internal reminder/calendar executor routes | Server-only secret | Required for manual background execution |
| `WATCHFLOW_EXPECTED_SUPABASE_PROJECT_REF` | Fail-closed scheduler target pin matched against the configured Supabase URL | Server-only configuration | Required for scheduled execution |
| `CRON_SECRET` | Vercel-supplied cron bearer; must equal the environment's `WATCHFLOW_SCHEDULER_SECRET` | Server-only secret | Required only for Vercel Cron |
| `GOOGLE_CALENDAR_CLIENT_ID` | Google OAuth client and refresh exchange identifier | Server-only configuration | Required for Google Calendar |
| `GOOGLE_CALENDAR_CLIENT_SECRET` | Google OAuth and refresh exchange secret | Server-only secret | Required for Google Calendar |
| `GOOGLE_CALENDAR_REDIRECT_URI` | Exact Google OAuth callback URI | Server-only configuration | Required for Google Calendar |
| `CALENDAR_TOKEN_ENCRYPTION_KEY` | Base64 AES-256-GCM key for owner-bound refresh credentials | Server-only secret | Required for Google Calendar |
| `CALENDAR_TOKEN_ENCRYPTION_KEY_VERSION` | Stored positive calendar credential key version | Server-only configuration | Required for Google Calendar |
| `VERCEL_URL` | Platform-provided metadata base URL | Server/runtime | Optional; localhost fallback |
| `VERCEL_ENV` | Referenced only by a dormant starter tutorial component; no current route renders it | Server/runtime | Optional |
| `VERCEL_PROJECT_PRODUCTION_URL` | Referenced only by a dormant starter tutorial component; no current route renders it | Server/runtime | Optional |
| `NODE_ENV` | Framework mode and development-only safe error logging | Runtime | Framework-provided |
| `PLAYWRIGHT_BASE_URL` | Optional Playwright target override; defaults to `http://localhost:3000` | Test runtime | Optional |
| `E2E_BASE_URL` | Preferred Playwright target override | Test runtime | Optional |
| `E2E_WEB_SERVER_COMMAND` | Local command Playwright manages for the target | Test runtime | Optional |
| `E2E_TARGET_ENV` | Must equal `development` before authenticated QA mutations are enabled | Test runtime | Required for authenticated QA |
| `E2E_EXPECTED_SUPABASE_URL` | Exact disposable-development project pin; must match `NEXT_PUBLIC_SUPABASE_URL` | Test runtime | Required for authenticated QA and live integration |
| `E2E_USER_A_EMAIL`, `E2E_USER_A_PASSWORD` | Disposable QA User A | Test secret | Required for authenticated QA |
| `E2E_USER_B_EMAIL`, `E2E_USER_B_PASSWORD` | Disposable QA User B | Test secret | Required for isolation QA |
| `E2E_DELETE_ACCOUNT_EMAIL`, `E2E_DELETE_ACCOUNT_PASSWORD` | Dedicated one-shot deletion account, distinct from A/B | Test secret | Required only for deletion QA |
| `E2E_RUN_ACCOUNT_DELETION` | Explicit one-shot deletion opt-in | Test runtime | Required only for deletion QA |
| `E2E_TEST_MOVIE_QUERY` | Controlled QA search title | Test runtime | Optional |
| `RUN_SUPABASE_INTEGRATION_TESTS` | Explicit real-development-project RLS suite opt-in | Test runtime | Required for live integration |
| `RUN_TMDB_RATE_LIMIT_INTEGRATION_TESTS` | Explicit authenticated limiter RPC contract/concurrency opt-in | Test runtime | Required only for live limiter integration |
| `E2E_RATE_LIMIT_BUCKETS_ARE_FRESH` | Operator confirmation used in addition to a read-only freshness check | Test runtime | Required only for live limiter integration |
| `RUN_TMDB_RATE_LIMIT_E2E` | Explicit opt-in for sequential real TMDB search traffic | Test runtime | Required only for limiter browser QA |
| `E2E_RATE_LIMIT_UI_BUCKETS_ARE_FRESH` | Operator confirmation that QA UI search buckets are fresh | Test runtime | Required only for limiter browser QA |
| `CI` | Enables CI retries, one worker, and strict `test.only` rejection | Test runtime | Optional |

`.env.example` records these names and non-secret local placeholders only.
Real values remain in ignored local/CI configuration. `TMDB_API_BASE_URL` and
`TMDB_IMAGE_BASE_URL` are not environment variables here; TMDB API/image bases
remain fixed module constants.

## 8. Database Schema

The original historical baseline was absent from early repository history, so
`202607200001_base_schema.sql` was reconstructed from converging repository and
hosted evidence. The reviewed 11-migration sequence now rebuilds from zero and
passes both SQL audits. Hosted development catalog/readiness evidence verifies
the final objects and security contract; generated database types and a linked
Supabase CLI history are still not repository dependencies.

| Table | Ownership and purpose | Important current contract | RLS |
|---|---|---|---|
| `profiles` | User-owned, one application profile per Auth identity | `id`, `full_name`, `avatar_url`, `country`, `timezone`, nullable `onboarding_completed_at`, `subscription_plan`, `created_at`, `updated_at`; exact base FK/cascade not versioned | Documented enabled; own-row access expected |
| `movies` | Shared TMDB-derived metadata | Shared ID, unique `tmdb_id`, titles, overview, poster/backdrop, release date/year, runtime, JSONB genres/cast/countries, director, language, public rating, trailer, metadata timestamp | Documented enabled; shared read policy not versioned |
| `user_movies` | User-owned relationship between a user and shared movie | UUID `id`, `user_id`, bigint `movie_id`, status, `favourite`, rating, review, priority, queue, schedule, watched/rewatch, audit timestamps | Enabled; ownership is `auth.uid() = user_id` |
| `user_preferences` | User-owned one-row-per-Auth-user defaults/preferences | UUID `user_id` PK/FK to `auth.users` with delete cascade, application/display/search/notification fields, audit timestamps | Enabled with explicit own-row policies |
| `lists` | User-owned private custom-list metadata | UUID `id`, Auth `user_id`, normalized unique name per user, optional 500-character description, private-only visibility, audit timestamps | Enabled; own SELECT/INSERT/UPDATE/DELETE |
| `list_movies` | Ordered membership from a list to a personal-library relationship | UUID `id`, cascading `list_id`, cascading UUID `user_movie_id`, positive unique-per-list position, audit timestamps | Enabled; every policy requires both owned parent list and owned `user_movies` row |

`movies.tmdb_id` and `user_movies (user_id, movie_id)` are confirmed unique
guards. The reconstructed baseline versions Auth foreign-key cascades, and the
dedicated disposable account-deletion flow has passed against hosted
development.

`user_movies` statuses are `want_to_watch`, `watch_next`, `scheduled`, `currently_watching`, `watched`, `on_hold`, and `dropped`. Important fields include `favourite boolean not null default false`, `personal_rating`, `review`, `priority`, `queue_position`, `scheduled_for`/`watched_at` (`timestamptz`), `schedule_timezone`, `schedule_note`, and `would_watch_again`.

`user_preferences` defaults: status `want_to_watch`, priority `0`, view `grid`, date `DD/MM/YYYY`, time `12h`, adult `false`, unreleased `true`, language `en`, page size `24`, notification toggles `false`, offset `60`. Checks restrict these enums/ranges, language-code shape, page sizes 12/24/48/96, and offsets 15/30/60/180/1440.

Personal data placement is mandatory:

- TMDB/canonical metadata belongs on shared `movies`.
- Status, `favourite`, `personal_rating`, review, priority, queue, schedule, watched data, and rewatch intent belong on `user_movies`.
- Profile identity-adjacent presentation fields belong on `profiles`.
- Application/display/search/notification choices belong on `user_preferences`.
- Private collection metadata belongs on `lists`; ordered membership references
  `user_movies.id` through `list_movies`, never `movies.id` or a TMDB ID.
- `favourite` is never inferred from ratings and must never be moved to shared `movies`.

## 9. RLS and Database Privileges

| Object | Current version-controlled or documented rule |
|---|---|
| `profiles` | Own-row SELECT/UPDATE RLS remains authoritative. Authenticated has table SELECT plus UPDATE only on `full_name`, `avatar_url`, `country`, `timezone`, `updated_at`, and `onboarding_completed_at`; no INSERT, table UPDATE, DELETE, TRUNCATE, REFERENCES, or TRIGGER. `PUBLIC`/`anon` have no profile table or column privilege |
| `movies` | Shared reads follow deployed policy; only the protected secret client performs metadata upserts |
| `user_movies` | Existing own SELECT/UPDATE policies remain; Part 12 narrowly grants authenticated SELECT/UPDATE on `favourite`; existing INSERT/DELETE policies and base grants remain unversioned |
| `user_preferences` | Own SELECT, INSERT, UPDATE policies; no normal DELETE policy |
| `lists` | Own SELECT/INSERT/UPDATE/DELETE policies. Authenticated gets table SELECT/DELETE plus scoped INSERT (`user_id`, `name`, `description`) and UPDATE (`name`, `description`, `updated_at`) privileges |
| `list_movies` | SELECT/INSERT/UPDATE/DELETE policies each require an owned parent list and owned referenced `user_movies` row. Authenticated gets table SELECT/DELETE plus scoped membership INSERT and position-only UPDATE privileges |
| Query/queue/library RPCs | Security invoker, derive `auth.uid()`, accept no browser user ID, execute revoked from public/anon and granted to authenticated |
| Part 13 list RPCs | Security invoker with fixed `public, pg_temp` search path, `auth.uid()`, per-list locks, public/anon execute revocation, authenticated execute only |

Historical issue: `user_preferences` had correct RLS but only SELECT privilege for `authenticated`. The fix grants `SELECT`, `INSERT`, and `UPDATE`, never `DELETE`. RLS policies and SQL privileges are both required.

Nuance: `202607220003_user_settings.sql` used column-level preference grants, but `202607230001_user_preferences_privileges.sql` grants table-level INSERT/UPDATE. RLS still owner-scopes rows and the trigger controls `updated_at`, but older audit-column restriction claims are stale. Profile column restrictions remain intact.

## 10. Supabase Migrations

| Filename | Purpose |
|---|---|
| `202607200001_base_schema.sql` | Reconstructed evidenced base for profiles, shared movies, private user movies, ownership RLS, grants, trigger, and cascades |
| `202607210001_phase_3_movie_management.sql` | Movie management, queue, schedule note, and security-invoker operations |
| `202607220002_schedule_queue_fixes.sql` | Schedule timezone, queue/schedule constraints/indexes, ownership policies, atomic movement |
| `202607220003_user_settings.sql` | Profile settings, private preferences, backfill, policies, grants, and preference-aware add |
| `202607230001_user_preferences_privileges.sql` | Correct authenticated preference SELECT/INSERT/UPDATE privileges and backfill |
| `202607280001_part_12_library_improvements.sql` | Private favourite, filtered/paged library functions, indexes, atomic bulk operations |
| `202607290001_part_13_private_custom_lists.sql` | Private lists/memberships, RLS, scoped grants, ordering/membership RPCs and compaction |
| `202607300001_part_15_tmdb_rate_limits.sql` | Durable provider limits, shared-cache hardening, transactional management/scheduling replacements |
| `202608030001_schedule_profile_permissions.sql` | Narrow profile timezone/updated-at UPDATE needed by scheduling |
| `202608170001_part_15_5b_first_time_onboarding.sql` | Onboarding completion column, established-user backfill, narrow grant |
| `202608290001_profiles_privilege_hardening.sql` | Remove legacy broad profile privileges and restore exact SELECT/narrow UPDATE contract |

The complete sequence applies from zero in current-HEAD Linux CI and produces
no readiness/security finding. Hosted development is also at the intended
final object and privilege contract. Do not rerun old non-idempotent migrations
or apply the reconstructed baseline over the existing development base. A new
Preview project should apply the entire sequence from zero and rerun both SQL
verification files.

## 11. TMDB Integration

- Provider abstraction: `lib/movies/provider.ts`.
- Server-only adapter: `lib/movies/tmdb-provider.ts`; Bearer token, eight-second timeout, page-one requests, `cache: "no-store"`, and explicit 404/429/timeout handling.
- Boundary mapper: `lib/movies/tmdb-mapper.ts`; maps unknown payloads to internal types, including director, top five cast, genres/countries, rating, and preferred YouTube trailer.
- Search: `/search` reads adult, unreleased, and language preferences; disabling unreleased filters future/missing release dates after mapping.
- Detail ingestion: authenticate, fetch `/movie/{id}` with `credits,videos`, admin-upsert shared `movies`, then create private `user_movies` through the authenticated client/RPC.
- CSV matching uses provider defaults (adult off, unreleased included, English), not stored search preferences.
- Shared duplicates use unique `tmdb_id`; private duplicates use unique `(user_id, movie_id)` plus owner lookups/RPC handling.
- `components/movies/movie-poster.tsx` has an accessible missing-poster fallback; `next.config.ts` restricts TMDB image paths.

TMDB tokens must remain server-only. No TMDB attribution UI was found. A paid/commercial launch must resolve attribution and movie-data licensing before payments.

## 12. Feature Status

Status describes current repository implementation plus final hosted/manual
release evidence where recorded.

| Feature | Status | Main routes/files | Notes |
|---|---|---|---|
| Authentication | Complete | `/auth/*`, `lib/supabase/*` | Email/password, verification, recovery, logout |
| Profiles | Complete | `/settings/profile` | Existing profile row required |
| Movie search | Complete | `/search`, `lib/movies/*` | Title search only |
| Add to library | Complete | `actions/library.ts`, `lib/library/service.ts` | Defaults read from preferences |
| Remove from library | Complete and verified | `/library`, `/library/[movieId]` | Single/bulk owner-derived removal plus two-user mutation isolation pass |
| Movie status | Complete | Movie detail form | Seven statuses |
| Personal rating | Complete | Movie detail form | Decimal 0–10 |
| Review | Complete | Movie detail form | Private, max 5,000 characters |
| Watched date | Complete | Movie detail/import | Stored as UTC-midnight timestamp |
| Favourite field | Complete and verified | `/library`, `/library/[movieId]`, Part 12 migration/actions | Private `user_movies.favourite`; hosted migration and two-user evidence pass |
| Watch Next queue | Complete | `/watch-next` | One-based private queue |
| Queue reordering | Complete and verified | `move_watch_queue_item` | Hosted owner-scoped ordering/persistence and two-user evidence pass |
| Scheduling | Complete and verified | `/schedule`, movie detail, transactional management RPCs | Narrow profile permission patch is hosted; schedule/settings smoke, manual workflow, and isolation pass |
| Watched/unwatched UI | Complete | `/library?watched=` | Unwatched means every non-watched status; legacy `filter` remains accepted |
| CSV import | Complete | `/import`, `lib/import/*` | In-memory, review before write |
| CSV export | Complete | `/settings/data/export/csv` | Private no-store attachment |
| JSON export | Complete | `/settings/data/export/json` | Format version 2 includes owned custom lists/memberships without internal IDs |
| Profile settings | Complete | `/settings/profile` | Avatar upload deferred |
| Application preferences | Complete | `/settings/preferences` | Applied to search/add/library/display |
| Notification preferences | Complete | `/settings/notifications` | Storage only; no delivery |
| Delete library data | Complete | `/settings/data` | Deletes current user's relationships only |
| Delete account | Complete and verified | `/settings/data` | Dedicated disposable real application flow passed; QA A/B preserved |
| Dashboard statistics | Partial | `/dashboard` | Summary lists only; no KPIs/charts/ranges |
| Statistics page | Complete and verified | `/statistics`, `lib/statistics/*`, `components/statistics/*` | Manual authenticated workflow plus private-query/two-user source and live isolation evidence pass |
| Advanced library search | Complete | `/library`, `watchflow_library_rows` | Literal substring title/original/director/cast/genre search, max 100 characters |
| Advanced filters | Complete | `/library` | Status, watched, favourite, genre, director, exact/range year, personal-rating range |
| Sorting controls | Complete | `/library`, `lib/library/query.ts` | Twelve stable database sorts; nullable rating/year/watched values last |
| Pagination | Complete | `/library`, `lib/library/supabase-query.ts` | Exact filtered count and server range; preferences/URL sizes 12/24/48/96 |
| Multi-select | Complete | `components/library/library-selection-workspace.tsx` | Current visible page only; resets on URL scope change |
| Bulk actions | Complete | Part 12 actions/RPCs | Status (scheduled excluded) and relationship deletion; atomic queue normalization |
| Private custom lists | Complete and verified | `/lists`, `/lists/[listId]`, movie detail, `lib/lists/*` | Manual workflow and two-way list/membership/order isolation pass |
| Random movie picker | Complete and verified | `/picker`, `lib/discovery/*` | Manual authenticated workflow and owner-scoped dataset contracts/isolation pass |
| Rule-based recommendations | Complete and verified | `/recommendations`, `lib/discovery/*` | Manual authenticated workflow and private personal-input scope pass |
| Notifications | Deferred | Preferences only | Delivery planned for Part 18 |
| Calendar integration | Deferred | None | Part 18 roadmap |
| Payments | Deferred | None | Part 19 only after separate design/licensing |

## 13. Current Dashboard and Statistics

`app/(app)/dashboard/page.tsx` currently renders:

- the first Watch Next item by queue position;
- every movie scheduled for today in its saved timezone, with profile fallback;
- the four most recently added movies;
- the four most recently watched movies, sorted by `watched_at` then `updated_at`, with personal rating when available;
- signed-in email/profile connection state and quick actions.

Every summary has an empty state; missing profile/provider metadata has safe fallbacks.

Part 15.1 adds a separate protected `/statistics` page without turning the
dashboard into an analytics surface. It provides total, watched, unwatched,
Watch Next, favourite, valid scheduled, average personal rating, known watched
runtime, watched-this-month, and watched-this-year summary cards. Additional
sections show the current status distribution, up to eight normalized common
genres, a zero-filled 12-month watched timeline, five personal-rating ranges,
up to five top-rated watched movies, and up to five recently watched movies.

Definitions are explicit: watched is exact `watched`; unwatched is every other
status; a counted schedule requires exact `scheduled` plus a valid
`scheduled_for`; ratings include only valid 0-10 personal values; watched
runtime includes only watched movies with positive integer metadata; timeline
and recent activity require `watched_at` and never infer from relationship
creation/update time. Unknown stored statuses are labelled rather than silently
mapped to a valid status.

`lib/statistics/supabase-statistics.ts` calls fresh `auth.getUser()`, queries
the authenticated member's `user_movies` through both an explicit owner filter
and RLS, joins only required shared metadata, and processes at most 1,000 rows
with an exact total/partial-coverage notice. One small owner-filtered profile
query supplies a validated timezone. Raw library rows stay on the server; the
page calls Next.js `connection()` to establish an explicit request-time
boundary under Cache Components and uses no admin client, TMDB call, global
cache, static private output, public metadata, migration, RPC, new index,
dependency, or environment variable.

Private reads use request-scoped cookie clients. `getAuthContext()` uses React
`cache()` for render/request deduplication only; no private Statistics result
uses shared persistent caching. The visualizations use semantic HTML and CSS,
not a chart dependency, and retain visible text values and screen-reader
summaries.

## 14. CSV Import and Export

### CSV import

- Route/code: `/import`, `components/import/import-wizard.tsx`, `app/(app)/actions/import.ts`, `lib/import/*`.
- Accepts downloaded comma-delimited `.csv` as UTF-8 memory text; MIME may be CSV, Excel CSV, plain text, or empty browser type.
- Limits: 2 MiB, 500 non-empty rows, 100 reconstructed columns, 10,000 characters/cell, 20-row preview.
- Handles BOM, quoted/escaped cells, embedded newlines, CRLF, duplicate/unnamed headers, and empty rows.
- Seven steps: Upload, Map, Preview, Match, Review, Confirm, Results.
- Required mapping: title. Optional: year, director, cast, genres, rating, status, watched date, review, priority.
- Validates year 1888–current UTC year + 5, rating 0–10, integer priority 0–5, review length, and ISO/unambiguous slash dates.
- Status aliases map to the six non-scheduled statuses; `scheduled` and other
  unknown values require accepting `want_to_watch` because CSV has no schedule
  instant/timezone fields. Empty status defaults automatically.
- Matching scores title/original title/year, returns up to five candidates, caches lookups, and runs four searches maximum. Exact/probable may preselect; ambiguous requires choice. Director/cast/genres do not score.
- Confirmation refetches details. Admin upserts shared metadata; authenticated owner writes use unique guards. Watch Next preserves CSV order.
- Results: imported, already in library, skipped, invalid, unmatched, failed; partial success, retry, copy, and failure download exist.
- Limitations: no live Sheets connection or persisted wizard, comma only, and default TMDB preferences.

### CSV export

- Route: `/settings/data/export/csv`.
- Fields: Title, Original Title, Release Year, Director, Cast, Genres, Public Rating, Personal Rating, Status, Favourite, Priority, Review, Watched Date, Scheduled Date, Schedule Timezone, Would Watch Again, Date Added, TMDB ID.
- Requires fresh authenticated identity and an explicit owner filter.
- Generated in memory with private no-store/nosniff attachment headers.
- Standard quoting applies; cells beginning (even after whitespace) with `=`, `+`, `-`, `@`, or `*` receive an apostrophe.
- Filename: `watchflow-library-YYYY-MM-DD.csv`.

### JSON export

- Route: `/settings/data/export/json`.
- Includes export time, email/profile, preferences, movie metadata, personal fields including favourite, queue positions, and derived schedules.
- Excludes raw Auth records, relationship UUIDs, tokens, passwords, keys, and other users' data.
- `metadata.formatVersion` is `2`.
- Filename: `watchflow-account-data-YYYY-MM-DD.json`.

## 15. Settings Architecture

Profile settings use `profiles`: editable `full_name`, optional `country`, validated IANA `timezone`; Auth email/created time are read-only. `avatar_url` is read/exported, but upload awaits private Storage policies.

Application preferences use `user_preferences`:

- default movie status and priority;
- grid/list default and page size 12/24/48/96;
- date formats `DD/MM/YYYY`, `MM/DD/YYYY`, `YYYY-MM-DD`;
- time formats `12h` or `24h`;
- adult and unreleased search toggles;
- language `en`, `ur`, `es`, `fr`, or `de`.

Notification settings store email, reminder, offset, and weekly-summary choices; nothing is delivered.

Data and Privacy provides exports, `DELETE MOVIES` library deletion, and recent-login `DELETE` plus checkbox account deletion. Library deletion never removes shared `movies`.

## 16. Date, Time, and Timezone Rules

- Scheduled instants are stored in `scheduled_for` as `timestamptz`.
- Local date/time plus validated IANA zone becomes a server-side ISO instant; nonexistent DST times and past times are rejected.
- The selected zone belongs in `schedule_timezone`; `schedule_note` is private.
- `profiles.timezone` is the preferred default, then a valid browser zone where used, then UTC.
- A scheduled row's saved zone precedes the profile zone for Today/Upcoming/Past grouping.
- Profile timezone changes do not rewrite timestamps or saved schedule zones.
- Date/time preferences affect settings/schedule displays; native HTML date inputs remain ISO.
- Watched dates normalize to UTC midnight; the dashboard sorts them, but has no month grouping.

Movie detail and the dedicated schedule route prefer the row's saved timezone,
persist timezone/note values, and use transactional RPCs so queue compaction
cannot fail after the primary schedule/status mutation commits.

## 17. Security Boundaries

The authenticated cookie-bound Supabase client is mandatory for user-owned:

- profile/preference/library reads;
- `user_movies` and preference inserts;
- owner-filtered updates;
- library/preference/data deletes allowed by RLS;
- exports and queue/schedule operations.

The secret/admin client is limited by call-site policy to:

- shared `movies` metadata upserts after a verified user exists; and
- final deletion of that same freshly verified Auth user.

Sensitive provider/admin/adapters use `import "server-only"`. Never import them into Client Components, expose keys, or bypass RLS/privilege errors.

Server Actions validate untrusted input; verified sessions supply user IDs. Never log secrets/tokens/private rows. CSV uploads are memory-only and exports are on-demand private no-store responses.

Part 12 library reads call authenticated security-invoker functions that derive
`auth.uid()` and then apply count/order/range server-side. Favourite updates
filter by both `user_movies.id` and verified `user_id`. Bulk requests accept at
most 100 unique UUIDs, never a user ID; transactional RPCs reject a stale or
foreign mixed selection before mutation and normalize the caller's queue.

Part 13 list actions use the cookie-bound server client plus fresh
`auth.getUser()`. The browser submits list, `list_movies`, and `user_movies`
UUIDs only; it never submits a user ID. Every membership references
`public.user_movies.id`, and each RLS predicate proves both parent-list and
personal-library ownership. Mutations use security-invoker RPCs with a stable
user-movie-then-list lock order. Deleting a list cascades membership rows only;
deleting a library relationship cascades memberships and a statement trigger
compacts every surviving affected list. Shared `movies` rows are never deleted
or directly referenced by list membership.

## 18. Testing and Quality Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Next.js development server |
| `npm run lint` | ESLint over the repository |
| `npm run typecheck` | Scripted `tsc --noEmit` |
| `npx tsc --noEmit` | Required direct TypeScript check |
| `npm test` | All Vitest tests via `vitest run` |
| `npm run test:integration` | Guarded real-development-Supabase RLS suite |
| `npx vitest run <path>` | Focused Vitest file(s) |
| `npm run test:e2e` | All Playwright specs via headless Chrome |
| `npx playwright test <path>` | Focused Playwright spec(s) |
| `npm run scan:client-secrets` | Scan browser/rendered build artifacts for server-secret patterns |
| `npm run build` | Production Next.js build |
| `npm start` | Serve a completed production build |

`vitest.config.ts` includes `lib/**/*.test.ts` in Node. Those tests are unit,
mocked-adapter, server-markup, route/source, and migration contracts; none use
live Supabase. The separate integration config is opt-in, read-only, and
requires a confirmed development target and two QA identities.
`playwright.config.ts` runs Chrome against an existing or auto-started local
server. Authenticated specs create isolated in-memory contexts and never write
storage state; they remain skipped until the development/credential guards are
satisfied.

The 2026-07-28 Playwright MCP pass exercised `/`, all public auth/error routes,
and logged-out redirects for dashboard, search, library, Watch Next, schedule,
import, and every settings page. After clean server/browser restarts,
`/auth/sign-up` returned 200, `/library` redirected to login, the 390x844 auth
page had no horizontal overflow, and no unexpected console or local-request
failure occurred. `/statistics` correctly exposed the repository's known 404.
The generated signup fallback could not yield a confirmed QA session, so no
authenticated or destructive library flow was attempted.

That 2026-07-28 Statistics result is retained as historical evidence only. The
new Part 15.1 route supersedes the known 404; local route/build verification
passed, while guarded authenticated verification remains blocked.

The 2026-07-29 Part 13 Playwright MCP pass confirmed that anonymous `/lists`
and a UUID `/lists/[listId]` redirect to `/auth/login`, while
`/auth/sign-up` remains public and loads. Its development-server console
reported repeated blocked HMR WebSocket handshakes for the `127.0.0.1` origin;
no failed non-static application request was reported. The repository
Playwright run supplies the reliable five-viewport public sign-up result. Authenticated list
screenshots and mutation/isolation flows remain blocked by the unapplied
migration and absence of two confirmed QA sessions.

The 2026-07-29 Part 14 Playwright MCP pass confirmed anonymous `/picker` and
`/recommendations` redirect to `/auth/login`; `/auth/sign-up` remained public,
rendered its `Sign up` heading at 390x844, matched the 390px document width, and
kept inspected controls inside the viewport. No non-static failed request or
application/hydration error was observed. The MCP development connection again
reported only its repeated HMR WebSocket handshake failure. The repository has
no QA credentials or authenticated storage states, so none of the requested
authenticated picker/recommendation/two-user flows or discovery screenshots
were run.

The 2026-07-30 Part 15 production-server run passed 35 public/protection/auth/
responsive tests with automatic safe console/network assertions and skipped 6
credential-gated authenticated/destructive tests. A clean-restart Playwright
MCP pass found zero public warnings/errors, no failed application request, no
inline secret pattern, and no storage/cookie residue. It did not authenticate
or mutate data.

### Last verified

| Check | Status | Latest evidence |
|---|---|---|
| GitHub Release Quality | Passed | Run `33268937218` passed every step for exact current code SHA `2bb576a` |
| From-zero migrations/SQL audits | Passed | Current-HEAD Ubuntu PostgreSQL 18 applied all 11 migrations and both verification files |
| Hosted readiness/security | Passed | Backfill gaps zero, hardened profile ACL exact, hosted security findings zero |
| Lint | Passed | Current local command and exact current-HEAD Ubuntu workflow |
| TypeScript | Passed | Current local direct command and exact current-HEAD Ubuntu workflow |
| Unit/source tests | Passed | Exact `npm test` in Ubuntu; Windows fallback 73 files/727 tests |
| Focused ownership tests | Passed | 7 files/77 tests plus hosted RLS 1 file/5 tests |
| Live limiter | Passed | 10/10 including user/operation isolation, limits, expiry, and concurrency |
| Authentication/deletion | Manual pass | Fresh signup, six-digit OTP, onboarding, login/session, link recovery, and disposable account deletion |
| Authenticated core workflow | Manual pass | Major protected product routes/workflows exercised in development |
| Two-user isolation | Passed | QA A to B and B to A private reads/mutations/routes/exports |
| Production build | Passed | Exact current-HEAD Ubuntu build, including fixed public-auth prerendering |
| Client secret scan | Passed | Exact current-HEAD post-build scan |
| Public responsive Playwright | Passed | Exact current-HEAD Ubuntu Chrome run |
| Local authenticated Playwright | Windows environment blocked | `spawn EPERM` before worker/browser; no local browser PASS claimed |

Mark Passed only after that exact command succeeds.

## 19. Historical Regression Ledger and Current Limitations

Resolved milestone evidence below is historical. Current release status is the
2026-08-30 section and `docs/RELEASE_EVIDENCE.md`.

| State | Issue or lesson |
|---|---|
| Resolved/guarded | `/auth/sign-up` was accidentally removed and returned 404; it now exists with a route-contract test |
| Resolved/guarded | `CardTitle` rendered a `div` and auth errors rendered plain paragraphs; page titles are now `h1` and auth errors use `role="alert"` |
| Resolved/verified | The repository now has 11 migrations, rebuilds from zero, and hosted readiness/security verifies the intended final development state |
| Resolved locally | `user_preferences` had RLS but insufficient INSERT/UPDATE privileges; the latest patch grants SELECT/INSERT/UPDATE, no DELETE |
| Resolved/verified | Hosted profile/preference backfills report zero missing rows and onboarding release smoke passes |
| Preserved boundary | Shared movie writes require the authenticated-first, server-only admin path; never weaken this to solve RLS errors |
| Resolved/guarded | Empty FormData values previously caused numeric/date update errors; current validators map optional rating/date/text values safely |
| Resolved locally | Individual removal called the undeployed legacy `watchflow_remove_library_movie(p_library_id)` RPC and failed with `PGRST202`; it now submits one validated `user_movies.id` UUID through the working Part 12 removal RPC shared with bulk deletion |
| Migration-dependent | Queue reordering requires `move_watch_queue_item`; missing RPC errors are mapped to a migration message |
| Resolved/verified | The narrow scheduling profile permission is hosted; schedule/settings smoke, manual workflow, and two-user verification pass |
| Resolved/verified | Hosted catalog/readiness and security SQL now attest the final RLS/ACL/constraint/function contract; limiter behavior passes 10/10 |
| Reviewed/preserved | Duplicate ownership-equivalent `user_movies` SELECT/UPDATE policies remain deliberately; the reconstructed baseline and hosted audits preserve the verified behavior |
| Resolved/guarded | Detail-form schedule editing now defaults to its saved schedule zone and persists/clears zone and note through the dedicated contract |
| Resolved/documented | The preference privilege patch is table-level; architecture/database/security verification now use that source-of-truth contract |
| Resolved/verified | Auth-delete cascades are versioned in the reconstructed baseline and the dedicated disposable application deletion flow passes |
| Resolved locally | `.env.example` lists server/test variable names without real secret values |
| Resolved locally | `README.md` is WatchFlow-specific and documents guarded setup/migration/testing steps |
| Resolved locally | `/protected` redirects to the dashboard and no longer renders claims JSON |
| Historical mismatch preserved | `statistics-v1` points to `8f92cbe`, the same settings commit/tree as `settings-v1`; investigation found no Part 11 implementation in normal history, reflog, or alternate route. The tag is not moved; Part 15.1 is a new implementation |
| Resolved/verified | `/statistics` has complete source coverage, manual authenticated workflow evidence, and two-user private-scope evidence |
| Resolved/guarded | Shared CSV escaping neutralizes formula-leading values, including after whitespace or line breaks, in exports and import failure reports |
| Resolved locally | `/library` previously fetched every row before filtering/slicing; Part 12 now filters, counts, sorts, and ranges through a private database function |
| Migration-dependent | Part 12 requires `202607280001_part_12_library_improvements.sql`; without it `/library` and favourite/bulk actions show a safe migration-required error |
| Migration-dependent | Part 13 requires `202607290001_part_13_private_custom_lists.sql`; missing table, column/schema-cache, RPC, permission, validation, constraint, and generic database failures have distinct safe handling |
| Active limitation | Part 12 literal substring search scans the authenticated member's joined library; it targets several hundred to about 1,000 movies and has no trigram/full-text index |
| Active limitation | Selection is intentionally current-page only and clears on search/filter/sort/view/page changes; bulk `scheduled` is excluded because no date may be invented |
| Resolved/verified | Part 12 is installed; manual core-library evidence and QA A/B ownership/mutation verification pass. Fresh online responsive/dialog QA remains Preview work |
| Resolved/verified | Part 13 is installed; manual list workflow plus live two-way list/membership/order isolation passes |
| Active limitation | The Add Movies picker returns at most 50 owner-scoped results per search and movie-detail membership reconciliation accepts at most 500 desired list UUIDs; list summaries are not paginated |
| Active limitation | Part 13 membership writes share the Part 12 per-user advisory lock and row order, but the legacy full-library settings DELETE does not take that advisory lock; concurrent full-library deletion versus a list batch remains a live stress-test item |
| Active limitation | Part 14 processes at most the 1,000 most recently added `user_movies` relationships per request, keeps at most 50 recent picker IDs in component memory, and renders at most 16 recommendations |
| Resolved/verified | Part 14 manual authenticated workflow and private ownership-scope evidence pass; fresh online responsive screenshots remain Preview work |
| Browser tooling note | Playwright MCP reports repeated development HMR WebSocket handshake failures for its `127.0.0.1` origin; the repository Playwright run completed without application request failures |
| Resolved locally | Next `16.2.12`, aligned ESLint config, and compatible internal PostCSS/sharp overrides produce zero-vulnerability production-only and full audits |
| Later public-production gate | No TMDB attribution UI or resolved commercial movie-data licensing; this does not block an access-limited Preview |
| Resolved/guarded | Browser auth configuration/network failures map to controlled messages; source contracts guard the mapping, while the real invalid-provider Playwright case remains development-gated and was skipped in the final run |
| Resolved/guarded | Credentialed QA previously trusted a loopback app URL without pinning its Supabase backend; authenticated/integration suites now require an exact expected-project URL match and credentialed Playwright never reuses an unknown listener |
| Resolved/guarded | ASCII-only CSV title normalization collapsed distinct Urdu titles in matching and duplicate detection; shared Unicode normalization and regressions preserve letters/numbers |
| Resolved/guarded | CSV accepted `scheduled` without an instant/timezone; it now requires explicit fallback to an unscheduled status |
| Resolved locally | Per-user detail locales could churn the one-row-per-TMDB shared cache and expose preference-derived shared state; detail metadata is canonical English and preferred language remains search-only |
| Resolved locally | Status/schedule updates could commit before a separate queue-normalization call failed; the Part 15 patch and application now use transactional owner-derived RPCs |
| Resolved locally | The concise SQL security result could miss required policy operations or column-level privilege leaks; it now includes both checks |

Migrations 1 and parts of 2 are not safely repeatable; never rerun old SQL blindly.

## 20. Current Project State

- Current v1 candidate: see the top checkpoint and
  `docs/WATCHFLOW_V1_RELEASE_CHECKLIST.md`. The following is the historical
  Part 15.5G baseline, not the current branch, migration inventory or release gate.

- Branch and code HEAD: `master` at `2bb576a` (`fix: harden authenticated
  profile privileges`), matching `origin/master` and the latest successful
  Release Quality run.
- The complete feature set through Part 15.5G is committed. The only current
  working-tree changes are final Part 15.5E release-evidence documentation.
- Latest migration:
  `202608290001_profiles_privilege_hardening.sql`; all 11 migrations rebuild
  from zero and hosted development has the intended final hardening.
- Hosted readiness/security, fresh Auth/OTP/onboarding/recovery, account
  deletion, authenticated core workflow, and QA A/B isolation evidence pass.
- Automated authenticated Playwright remains blocked only on this Windows host
  by process-spawn denial. Current manual browser evidence passes for core
  workflows; a fresh mobile/tablet/export-download sweep is deferred to
  Preview and is not mislabeled as local automation.
- Current decision: **READY TO BEGIN PART 16 PREVIEW DEPLOYMENT**, not public
  production. Preview must use a new production Supabase project and never
  `watchflow-dev`.

## 21. Next Development Queue

Current authorized direction supersedes the historical Part 16–19 queue:

1. Finalize the movies-only v1 release gates in the release checklist.
2. Complete production/device validation and Android Play packaging/submission
   through the prepared runbook when its operator inputs are settled.
3. Series/TV is post-v1; payments remain out of scope.

Do not reopen completed Part 18/QStash/calendar work or the manually approved
list sorting, bulk list actions, password and artwork features. Do not push
GitHub or deploy without a subsequent instruction.

## 22. Part 12 Implementation Notes

Implemented contract:

- Main modules: `lib/library/{query,query-mapping,selection,mutations,supabase-query,supabase-mutations}.ts`; UI: `components/library/{library-controls,library-pagination,library-selection-workspace,library-item-actions}.tsx` and `components/movies/favourite-toggle-form.tsx`.
- `lib/library/query.ts` validates canonical URL state. Exact `year` overrides `yearFrom`/`yearTo`; invalid ranges are ignored with a warning.
- `watchflow_library_rows` searches title, original title, director, JSONB cast names, and genres literally. It has no user-ID parameter and ranges only after owner filters.
- Sorts cover title, added date, release year, personal rating, priority, watched date, and favourite in both requested directions. Nullable data is last; `user_movie_id` is the final tie.
- URL `view`/`perPage` override saved defaults. Sizes are 12/24/48/96; invalid pages redirect; selection covers only the visible page.
- Favourite belongs to `public.user_movies`; direct updates use the authenticated client plus relationship/owner filters.
- Bulk status excludes `scheduled`, appends new Watch Next rows in display order, compacts departures, never invents `watched_at`, and preserves latent schedules.
- Bulk deletion removes only selected owned `user_movies`, never `movies`, and compacts the queue transactionally; mixed stale/foreign selections cause no mutation.
- Individual removal validates `userMovieId` as a UUID and passes a one-item selection through that same authenticated bulk-removal RPC. The RPC derives `auth.uid()`, rejects a stale or foreign ID without mutation, deletes only `user_movies`, and deliberately normalizes the queue after every successful removal.
- Five indexes support added-date, status, favourite, personal-rating, and watched-date queries; shared title/genre/trigram indexes are deferred.

## 23. Part 13 Implementation Notes

Implemented contract:

- Routes: protected `/lists` summaries/CRUD and `/lists/[listId]` detail; the
  stored-movie detail page now includes a private Custom Lists membership
  editor. `My Lists` is in the authenticated shell and `/lists` is a protected
  proxy prefix.
- Main module: `lib/lists/{types,validation,errors,mapping,supabase-lists}.ts`;
  Server Actions: `app/(app)/actions/lists.ts`; UI:
  `components/lists/*`.
- `lists` owns private name/description metadata. The normalized
  case/whitespace-insensitive name index is unique per user. Visibility is
  constrained to `private`.
- `list_movies.user_movie_id` references the UUID `user_movies.id`. A movie can
  be in multiple lists but only once per list. Deleting a list removes only its
  memberships; deleting a personal-library row cascades memberships and
  compacts surviving lists.
- One owner-scoped summary RPC returns counts and at most four posters per list.
  Detail rows use one joined request. The Add Movies picker reuses the Part 12
  library query, caps results at 50, labels existing memberships, and submits
  one ordered batch of at most 100 UUIDs.
- Ordering uses a unique `(list_id, position)` constraint, the Part 12 per-user
  advisory lock for cross-feature membership writes, per-list advisory locks,
  Part 12's queue/creation/UUID relationship-row order, and deferred two-stage
  positive positions. First-up and last-down are successful no-ops. Multi-list
  movie-detail saves lock lists in stable order, preserve existing positions,
  append new memberships, and compact removed lists atomically.
- All list reads/mutations use the authenticated SSR client and fresh
  `auth.getUser()` where required. No list operation imports the admin client,
  accepts a browser user ID, exposes raw Postgres errors, caches private data
  globally, or writes public metadata.
- Tests:
  `lib/lists/{validation,mapping,supabase-lists,actions,migration-contract,ui}.test.ts`;
  route-protection coverage also includes `/lists` and one UUID detail URL.
- Migration:
  `supabase/migrations/202607290001_part_13_private_custom_lists.sql`. It is
  part of the passing from-zero chain and the hosted list/RLS behavior is
  verified.
- Scaling limits: summaries are currently unpaginated, picker results are
  capped at 50, movie batches at 100, and the movie-detail desired-list set at
  500. Source/mocked tests do not prove live PostgreSQL RLS, privileges,
  cascades, or concurrency.

## 24. Part 14 Implementation Notes

Implemented contract:

- Routes: protected `/picker` and `/recommendations`; both appear in the
  authenticated shell and proxy prefix set. Anonymous requests redirect to
  `/auth/login`. The private pages remain request-scoped Server Components
  under Suspense and expose neither private metadata nor user IDs through
  public route metadata.
- Main module:
  `lib/discovery/{types,moods,picker,recommendations,mapping,errors,supabase-discovery}.ts`;
  picker Server Action: `app/(app)/actions/discovery.ts`; UI:
  `components/discovery/*`.
- Dataset: one exact-column `user_movies -> movies!inner` query through the
  normal cookie-bound SSR client after fresh `auth.getUser()`. RLS and an
  explicit verified-user filter both apply. The query is stable, bounded to
  rows 0-999, returns an exact count/truncation flag, calls neither TMDB nor an
  admin client, and never selects or returns `user_id`. The picker action
  projects out recommendation-only `personal_rating` before its one selected
  movie crosses the Client Component boundary.
- Picker filters: represented genre; maximum runtime 90/120/150/180; minimum
  **public** rating from `movies.public_rating`; eight explicit moods; decade
  period; watched/unwatched/any; Watch Next only; and favourite only. Runtime,
  public-rating, and year nulls remain eligible with no corresponding filter
  and are excluded when that filter is active. Default Unwatched follows the
  requested `status !== "watched"` definition, including Dropped; Watch Next
  requires the exact `watch_next` status and overrides watched-state display.
- Mood rules: Exciting = Action/Adventure; Relaxing =
  Animation/Comedy/Romance plus runtime <=130; Funny = Comedy; Emotional =
  Drama/Romance; Dark = Crime/Horror/Thriller; Intense =
  Action/Crime/Thriller/War; Mind-Bending =
  Mystery/Science Fiction/Thriller; Family-oriented =
  Adventure/Animation/Family. Family-oriented copy explicitly states that
  incomplete certification metadata cannot establish child suitability.
- Picker selection: all filters apply before secure server randomness.
  Excluded values must be at most 50 valid `user_movies.id` UUIDs and only
  subtract from the newly authenticated owned candidate set. The Client
  Component keeps exclusions in memory only, avoids repeats while alternatives
  remain, resets after exhausting the eligible pool, and preserves validated
  filters—not private IDs—in the URL.
- Recommendation seeds: personal rating >=8 first, then watched favourites,
  then watched rating >=7; at most five seeds and three rendered seed groups.
  Rated-genre weights are divided across a movie's genres. A director pattern
  needs at least two ratings averaging >=7.
- Recommendation candidates: only `want_to_watch`, `watch_next`, `scheduled`,
  and `on_hold`; `currently_watching`, `watched`, and `dropped` are excluded.
  Seeds are excluded from output. Recommendations are globally deduplicated
  and capped at 16.
- Score weights: +4 per shared genre capped at +12, +3 same director, +1
  release years within 10, +1 runtime within 30 minutes, +1 favourite, +1
  Watch Next, +1 public rating >=7 or +2 >=8, and seed weight +1 at rating 9
  or +2 at 10. Missing metadata adds no quality penalty. Stable ties use public
  rating, title, and relationship UUID. Soft genre/director diversity may
  select within two points of the current best; refresh only changes
  equal-score presentation after the diversity penalty.
- Every displayed item has a concrete stored-signal reason. Cold starts
  distinguish empty library, no eligible candidates, no ratings, and no
  suitable recommendations. The UI says Rule-based recommendations and makes
  no AI, prediction, psychological, or family-safety claim.
- Integration: result cards reuse Part 12 favourite and one-item Watch Next
  mutations and link to the Part 13 movie-detail membership editor. Viewing or
  picking is read-only. Library/management/import/full-library deletion paths
  revalidate both discovery routes.
- Database: no Part 14 migration, index, table, RPC, policy, grant, trigger, or
  stored recommendation result. No dependency or environment variable was
  added.
- Tests:
  `lib/discovery/{moods,picker,recommendations,mapping,supabase-discovery,actions,ui}.test.ts`;
  logged-out E2E route protection also covers both routes.
- Browser evidence: authenticated Picker and Recommendations have current
  manual workflow evidence, and private dataset/two-user ownership checks pass.
  A fresh post-hardening automated mobile/tablet sweep remains deferred to
  Preview because local Windows Playwright cannot start its worker.

## 25. Part 15 Testing and Production-Hardening Notes

### Local hardening and test architecture

Part 15 hardening and test architecture are committed at `f6b15d4`. The required
authenticated workflow matrix and live Preview verification are incomplete;
this is not a production-readiness claim.

- Unit/contract tests use typed Supabase/provider mocks and source/migration
  contracts; they never connect to the configured project.
- `integration/supabase-rls.integration.test.ts` is a read-only, two-user,
  real-development-project suite. It requires
  `RUN_SUPABASE_INTEGRATION_TESTS=true`, `E2E_TARGET_ENV=development`, the
  public Supabase names, an exact `E2E_EXPECTED_SUPABASE_URL` match, and QA A/B
  credentials. It creates no records, signs out locally, and performs no data
  cleanup; the operator must still confirm the pinned project is disposable
  development infrastructure.
- Playwright creates fresh in-memory browser contexts and never serializes
  cookies or auth state. Public tests always run. Authenticated mutations
  require the same development/loopback guard, an exact expected Supabase URL
  pin, and QA A/B credentials. Credentialed runs start the configured server
  rather than reusing an unknown loopback listener; helpers remove only the
  exact TMDB/list records they created. Account deletion additionally requires
  a distinct dedicated account and `E2E_RUN_ACCOUNT_DELETION=true`.
- CSV browser fixtures are generated in memory, capped, and are not confirmed
  unless a test explicitly owns the cleanup. QA artifacts and auth state are
  ignored by Git.
- Required environment-variable names and destructive/non-destructive
  boundaries are documented in `docs/TESTING.md` and `.env.example`; no values
  are committed.

Final local results on 2026-07-30:

- `npm run lint`: passed with the Next 16 native flat configuration and no
  rule suppressions.
- `npx tsc --noEmit`: passed.
- `npm test`: 55 files, 534 tests passed.
- `npm run test:integration`: runner passed, but 1 file/5 tests were skipped
  because the live-development guard and QA credentials were absent. Live RLS
  is therefore unverified.
- `npx playwright test --workers=1` against a managed production server: 35
  passed, 6 credential-gated tests skipped, 0 failed. The passing suite covers
  public auth semantics, callback/reset failure handling, `/auth/sign-up`
  non-404, all logged-out protected-route redirects, no redirect loops,
  automatic safe console/network diagnostics, keyboard focus, and the five
  requested public viewports.
- Playwright MCP restarted the production server, opened a clean context with
  zero cookies/storage entries, verified canonical signup, controlled auth
  errors, protected redirects, mobile overflow/touch size, and a friendly
  not-found page. It found no unexpected public console warning/error, failed
  application request, or inline secret pattern. Safe screenshots exist only
  under ignored `qa-artifacts/`.
- `npm run scan:client-secrets`: 462 built artifacts checked, passed. One
  Supabase SDK `sb_secret_` sentinel in a client chunk was reviewed; no
  configured secret value leaked.
- `npm audit --omit=dev` and full `npm audit`: zero vulnerabilities.
- `npm run build`: passed on Next `16.2.12`, including TypeScript and all 34
  static page generations. That historical Part 15 baseline route output
  confirmed `/statistics` was absent before the current Part 15.1 work.

### Security, RLS, and database readiness

- `docs/SECURITY_AUDIT.md` records the Server Action, Route Handler,
  admin-client, upload, export, authentication, logging, and browser-boundary
  review. User identity comes from fresh `auth.getUser()` at mutation/export/
  provider boundaries; browser user IDs are not accepted; normal user-owned
  operations use the cookie-bound client so RLS remains final enforcement.
- The server-only admin client is imported only by shared movie metadata
  upsert logic and final deletion of the same freshly verified Auth user. It
  disables persistence, refresh, and URL session detection. No Client
  Component or client-safe barrel imports it.
- Auth callback/confirmation inputs are allowlisted, redirect targets remain
  internal-only, auth/configuration errors are controlled, Supabase diagnostic
  logs contain only sanitized code/category, and logout is cookie aware.
- CSV input is authenticated before parsing, limited to 2 MB/500 rows/100
  columns/10,000 characters per cell, validates temporary JSON at 4 MiB before
  returning it to the browser, and uses a 6 MiB Server Action transport ceiling.
  Decision batches are capped, matching concurrency is four, and uploaded
  content is neither stored nor logged. CSV exports neutralize formula prefixes
  including leading whitespace or line breaks. CSV/JSON responses are private,
  `no-store`, `nosniff` attachments.
- Static migration inspection found no unrestricted `true` policy in the
  versioned user-owned tables. `user_preferences` includes authenticated
  SELECT/INSERT/UPDATE grants and owner policies; list tables have owner RLS;
  the limiter table has RLS, no policies, and no direct browser-role grants.
  The base schema for `profiles`, `movies`, and `user_movies` is not
  version-controlled, so its live policies, privileges, and cascades cannot be
  certified from the repository.
- `supabase/verification/production_security_audit.sql` reports table RLS,
  policies, expected policy operations, effective/raw authenticated and anon
  privileges, limiter isolation, and missing protections without mutation.
- `supabase/verification/development_readiness.sql` reports required tables,
  columns, RLS/policies, privileges, functions/grants, constraints/cascades,
  triggers, indexes, backfills, queue normalization, scheduling, favourites,
  lists, exact profile UPDATE-column exposure, and Part 15 objects as
  `INSTALLED` or `MISSING`. Database objects, not migration-history rows, are
  the source of truth.

### TMDB limits, caching, duplicate prevention, and performance

- Migration
  `supabase/migrations/202607300001_part_15_tmdb_rate_limits.sql` is the single
  Part 15 patch. The confirmed target contains its scheduling RPC, authenticated
  EXECUTE grant, and queue-normalization dependency, although that selected
  object evidence does not prove full migration parity or ledger state. Do not
  rerun this existing migration on the inspected target. It adds nullable
  `movies.tmdb_adult`/`metadata_language`, repairs the impossible `scheduled`
  preference default, makes shared `movies` authenticated-read/server-write-
  only at table and column privilege levels, replaces management/schedule RPCs
  so mutation and queue normalization are transactional, creates the private
  `watchflow_tmdb_rate_limits` counter table, and grants authenticated callers
  only the hardened `watchflow_take_tmdb_rate_limit(text, integer)` RPC.
- The durable PostgreSQL fixed windows are per authenticated user and
  operation: search 30/60 seconds; details 20/60 seconds; import search and
  import details each 120/600 seconds. Advisory plus row locks serialize a
  bucket across server instances. No unauthenticated route calls TMDB, so no
  public fallback bucket exists; one is required before adding such a route.
- `public.movies` is the only persistent shared metadata cache. Its one row per
  `tmdb_id` uses canonical English, while preferred language remains
  request-scoped to search. A row is fresh for 30 days only when timestamp,
  canonical language, and adult classification are safe for the request.
  Stale/missing rows refresh through authenticated, rate-limited, server-only
  logic and upsert on unique `tmdb_id`. Private `user_movies`, profiles,
  preferences, lists, picker state, and exports are never globally cached.
- Per-process in-flight maps deduplicate identical search, detail, import, and
  provider URL requests. Database uniqueness remains authoritative for
  `movies.tmdb_id`, `(user_id,movie_id)`, normalized list names, memberships,
  queue positions, and list positions. Pending controls cover repeat form
  submission.
- Watch Next now queries only the ordered owner queue, selects explicit fields,
  detects truncation at 500, and normalizes inside transactional RPCs rather
  than an N+1 update loop or a post-commit second call. Import matching is
  concurrency-limited, Unicode-safe, and reuses title/detail promises within a
  batch. Client logout no longer ships the browser Supabase SDK in the
  authenticated shell.
- The final build contains 47 static JS chunks totaling 1,746,342 raw bytes.
  The largest route entry is `/library` at 486,629 raw bytes; auth signup/login
  are about 333 KB, import 218,819 bytes, list detail 214,464 bytes, and picker
  214,351 bytes. These are uncompressed build-artifact measurements, not
  network timings. Library remains the first bundle-splitting candidate.
- Existing indexes match the inspected owner/status/time/order query patterns.
  No speculative workload index was added; only the limiter primary key on
  `(user_id, operation)` creates a new index. Live `EXPLAIN ANALYZE` evidence
  is still needed before adding text/facet indexes.

### Reliability and UI hardening

- TMDB requests have an eight-second abort timeout, provider 429 handling,
  friendly retry text, stable input normalization/limits, and server-only
  credentials.
- Movie posters and list collages use `next/image`, reserve aspect ratio,
  validate fixed TMDB paths, use `w342`/`w500` sources and `sizes`, lazy-load by
  default, prioritize only explicit detail art, and fall back after missing or
  failed images. The only remote image pattern is HTTPS
  `image.tmdb.org/t/p/**`.
- A shared authenticated loading skeleton covers all implemented protected
  routes; import/lists/picker/recommendations retain focused loaders and
  long-running controls expose pending status. Route error boundaries now
  cover the authenticated shell, library, search, import, lists, picker,
  recommendations, and settings. Root/list/movie not-found states are
  controlled and contain no raw errors.
- Dashboard, library, Watch Next, schedule, import, lists, picker, and
  recommendations expose contextual empty/limited states and a relevant next
  action. Part 15.1 Statistics adds distinct empty-library, no-watched,
  no-rating, missing-metadata, and partial-coverage states without false values.
- Native Next 16 linting exposed render-inside-catch and synchronous
  effect-state patterns. They were refactored through data result objects,
  keyed state scopes, derived selections, input refs, and
  `useSyncExternalStore`; no lint rule was disabled.
- Security headers now include a scoped CSP, `nosniff`, frame denial,
  referrer policy, and a restrictive permissions policy.

### Current readiness after historical Part 15 blockers

- Migration parity, hosted catalog/security, scheduling permission, fresh Auth
  delivery, disposable deletion, core authenticated workflows, and QA A/B
  isolation now pass the final Part 15.5E evidence gate.
- Remaining online work is Preview-scoped: create the separate production
  Supabase/Vercel environment, repeat SQL verification, run current
  authenticated mobile/tablet/export-download QA, and record operational
  backup/monitoring/rollback evidence.
- Public-production gates such as legal pages and TMDB attribution/licensing do
  not block beginning an access-limited Preview.

Current milestone: final Part 15.5E rerun complete.
Next milestone: Part 16 Preview Deployment.

## 26. Part 15.1 Statistics Implementation Notes

Committed contract (`0c05fc8`):

- Routes: protected `app/(app)/statistics/{page,loading,error}.tsx` with a
  request-time `connection()` boundary compatible with Cache Components, a
  structure-matched announced skeleton, and shared safe retry/dashboard error
  UI. Authenticated navigation contains one active-state Statistics item and
  preserves mobile/keyboard behavior.
- Main module:
  `lib/statistics/{types,mapping,calculations,formatting,errors,supabase-statistics}.ts`;
  presentation: `components/statistics/*`. Database retrieval, untrusted-row
  normalization, pure aggregation, formatting, empty-state flags, and UI are
  separate.
- Authentication/isolation: fresh `auth.getUser()`, normal cookie-bound SSR
  client, explicit `user_movies.user_id = verified user`, existing RLS, and an
  owner-filtered profile timezone read. No input accepts `user_id`; no admin
  client, TMDB request, public metadata, static private generation, or global
  private cache is used.
- Query: one exact-column `user_movies -> movies!inner` read selects only IDs,
  status, favourite, personal rating, watched/scheduled dates, title, poster,
  release year, runtime, and genres. It is ordered by creation/relationship ID,
  ranges 0-999, obtains an exact total, and exposes honest coverage state.
- Summary: total, exact watched, all non-watched, exact Watch Next, favourites,
  valid scheduled, average valid personal rating, known watched runtime,
  watched this month, and watched this year. Missing rating/runtime/date values
  are excluded and shown as unavailable where appropriate.
- Distributions/activity: current valid statuses plus an explicit nonzero
  unknown fallback; top eight normalized library genres; zero-filled last 12
  months; five personal-rating buckets (`0-2`, `>2-4`, `>4-6`, `>6-8`,
  `>8-10`); top five personally rated watched movies; and five most recent
  watched-date records with stable title/movie/relationship tie-breaks.
- Genre normalization accepts JSON strings or objects with `name`, collapses
  whitespace, ignores blank/malformed entries, deduplicates case-insensitively
  within a movie, and counts one movie once per label. Watched activity never
  substitutes `created_at` or `updated_at`.
- Empty/accessibility/responsive behavior: separate empty-library,
  no-watched, no-rating, missing-genre/runtime, and partial-coverage copy;
  Search/Import/Library/Watch Next actions; semantic headings/definition lists;
  visible counts/percentages and screen-reader summaries; CSS bars that do not
  rely on color; wrapped responsive grids; poster fallbacks and focus-visible
  movie links.
- Database: no Part 15.1 migration, table, RPC, index, trigger, policy, grant,
  dependency, or environment variable. Existing Part 12 owner/status/
  favourite/rating/watched indexes and the schedule index are sufficient for
  the documented several-hundred-to-1,000-row target.
- Tests: focused calculation/mapping/formatting/adapter/safe-error and
  route/navigation/protection/rendering coverage plus guarded Statistics
  Playwright coverage are committed. Current manual authenticated workflow and
  two-user private-scope evidence pass; automated Windows browser execution
  remains environment-blocked and is deferred to Preview.
- History: investigation found no prior implementation in reachable Git,
  reflog-only commits, deleted paths, or another route. `statistics-v1` and
  `settings-v1` both point to commit `8f92cbe` and tree `38b1e70`; the tag is
  deliberately not moved. Part 15.1 was built on the committed Part 15 baseline
  `f6b15d4` and committed as `0c05fc8` with tag `statistics-v2`.

## 27. Agent Handoff Protocol

Before starting any task, every coding agent must:

1. Read `AGENTS.md`.
2. Read `docs/PROJECT_CONTEXT.md`.
3. Inspect files relevant to the requested feature.
4. Check the current Git diff.
5. Check existing migration files.
6. Present a short plan.
7. Preserve working routes and features, especially critical auth routes.

After completing any task, update `docs/PROJECT_CONTEXT.md` with only relevant:

- new or changed features and routes;
- database fields, migrations, policies, grants, and application status;
- dependencies and environment-variable **names only**;
- tests and latest actual verification results;
- known/resolved issues;
- current milestone and next milestone.

Do not rewrite unrelated sections, erase useful history, duplicate the full
context elsewhere, or add secrets/actual environment values. Keep this document
concise, internally consistent, and grounded in repository evidence.

## Context Change Log

### 2026-08-04 - Codex live Part 15 TMDB limiter verification

- Safety guards passed before any allowance was consumed: the target was
  explicitly `development`, the application and expected Supabase URLs matched
  exactly without being printed, QA A/B were configured and distinct, and the
  existing loopback app's CSP matched the same development project at runtime.
- Live effective-access preflight passed: the limiter table was readable only
  through the scoped privileged diagnostic, the named RPC executed for an
  authenticated QA client, anonymous RPC access failed, and authenticated and
  anonymous direct table reads failed. Invalid operation/cost probes and the
  missing-RPC control did not consume valid allowance. Exact PostgreSQL catalog
  ACL/RLS/PK/CHECK/function-definition checks remain blocked because no direct
  database URL, CLI link, or management/catalog runner is configured.
- All ten guarded limiter integration tests passed: search 30/31, details
  20/21, RPC-only import search/details 120/121, batched costs, user and
  operation isolation, natural expiry/restart, invalid input, unauthenticated
  and expired sessions, ten concurrent accepts, and exactly 30 accepted/five
  denied out of 35 concurrent search calls with final accepted cost 30.
- The focused real-browser search limiter test passed with one worker and no
  retries: request 31 showed the friendly rate-limit copy via the documented
  application-level HTTP 200 response, QA B remained available, click/double-
  click/Enter each emitted one search navigation, query edits emitted none,
  browser/network diagnostics were clean apart from the specifically classified
  Next development cache diagnostic, and search recovered after the UI-reported
  retry interval. Poster optimization was locally fulfilled to avoid unrelated
  image-provider traffic.
- Final exact-user diagnostics found four valid operation rows per QA user,
  expected counts, valid timestamp ordering, no duplicates/unknown operations/
  negative counts, and then removed exactly the eight disposable QA limiter
  rows. No QA account or normal user data was deleted.
- Final repository checks passed: lint, direct TypeScript, 59 files/611 unit
  tests, the 10-test live limiter integration suite, one focused live
  Playwright test, the Next 16.2.12 build with 35 generated shells, and the
  post-build 478-artifact client-secret scan. The five unrelated integration
  tests remained explicitly skipped and are not counted as passing.

### 2026-08-04 - Codex Part 15 TMDB limiter verification harness

- Safety gate: the local application URL is loopback and application Supabase/
  TMDB variable names are present, but `E2E_TARGET_ENV=development`, the exact
  `E2E_EXPECTED_SUPABASE_URL` pin, disposable QA A/B credentials, and a direct
  catalog connection are absent. No login, limiter RPC, TMDB request, remote
  schema read/write, or QA-row cleanup was attempted.
- Static verification: the unchanged Part 15 migration defines the four exact
  per-user/operation buckets, private counter table, RLS, composite primary
  key, operation/nonnegative checks, authenticated-only SECURITY DEFINER RPC,
  fixed empty search path, advisory/row locking, natural window reset, and
  denial-without-increment behavior. Migration text is not claimed as live
  installation evidence.
- Added separately guarded `integration/rate-limit.integration.test.ts` and
  `e2e/tmdb-rate-limit.spec.ts`. The integration harness calls the limiter only
  through normal authenticated clients and reserves the server-secret client
  for exact read-only QA-row diagnostics. The browser suite uses sequential
  unique searches, in-memory QA contexts, safe response checks, and no
  trace/video. Neither suite can run live without its explicit traffic/fresh-
  bucket opt-in in addition to the existing development pin.
- Added import bucket-routing assertions and focused failure-classification/
  invalid-cost regressions. Permission failures that name the limiter are no
  longer classified as a missing RPC; true PostgREST schema-cache/missing-
  function responses remain distinct.
- Executed local evidence: lint and direct TypeScript passed; 7 focused files/
  65 tests and the full 59-file/611-test Vitest suite passed; the full live
  integration selection loaded 2 files/15 tests and skipped all 15; the focused
  limiter Playwright selection loaded one test and skipped it; the production
  build generated 35 static shells; and the fresh 478-artifact secret scan
  passed. Skipped live cases are not counted as passing.
- Live database object, ACL/RLS/constraint, threshold, expiry, concurrency,
  two-user, UI denial, cache, final-row, and cleanup results remain blocked,
  not passed. Run both read-only SQL audits in the confirmed development SQL
  editor before enabling the new live suites.

### 2026-08-03 - Codex scheduling profile-permission patch

- Root cause: the confirmed `SECURITY INVOKER`
  `watchflow_schedule_movie(uuid,timestamptz,text,text)` updates the owned
  profile's `timezone` and `updated_at`, but authenticated had UPDATE only on
  the first column. PostgreSQL permission denial prevented the schedule
  transaction from committing even though the RPC, EXECUTE privilege,
  `user_movies` privileges/RLS, profile ownership RLS, and queue normalizer
  were present.
- Added `202608030001_schedule_profile_permissions.sql` with only
  `UPDATE (timezone, updated_at)` on `public.profiles` to `authenticated`. No
  table-level UPDATE, `PUBLIC`/`anon` grant, RLS/policy change, or Part 15
  function recreation was added; the existing Part 15 migration was not changed
  or rerun.
- Tests/readiness: exact grant and effective-column contracts, strict ownership
  policy auditing, owner/foreign scheduling, timezone persistence, queue
  normalization, and `42501` permission-vs-missing-RPC mapping are covered.
  Focused Vitest passed 3 files/45 tests; full Vitest passed 59 files/601 tests;
  lint, direct TypeScript, the 478-artifact client-secret scan, and the Next
  16.2.12 production build with 35 static shells passed.
- Policy review: duplicate ownership-equivalent `user_movies` SELECT/UPDATE
  policies were retained because the base migration is absent and no regression
  evidence proves removal safe.
- Manual status: the new patch was not applied to Supabase, and post-patch live
  owner/cross-user scheduling, timezone persistence, and queue normalization
  were not retested.

### 2026-08-02 - Codex Part 15.1 personal viewing Statistics

- Historical audit: no Statistics implementation existed in reachable Git,
  reflog-only history, deleted paths, or an alternate route. The misleading
  `statistics-v1` tag remains unchanged on the Part 10B settings commit/tree.
- Baseline correction: Part 15 is committed at `f6b15d4`; the Part 15.1 work is
  the current uncommitted diff and does not rewrite prior history.
- Added protected `/statistics`, authenticated navigation, focused loading and
  safe error boundaries, server-only owner-scoped retrieval, defensive mapping,
  pure metrics/distributions/timeline calculations, lightweight accessible
  visualizations, watched-movie lists, coverage reporting, and distinct empty
  states.
- Security/data: fresh `auth.getUser()`, explicit owner filter plus RLS, no
  browser user ID, admin client, TMDB call, full-library Client Component
  payload, global cache, static private data, or public metadata.
- Database: no migration, RPC, index, table, policy, grant, dependency, or
  environment variable. The query analyzes at most 1,000 owned relationships
  and reports an exact-total/partial-coverage state.
- Tests/verification: lint and direct TypeScript passed; Statistics focused
  tests passed (4 files, 62 tests); full Vitest passed (59 files, 596 tests);
  the safe Playwright selection passed 35 and guarded/skipped 15; the
  post-build secret scan passed across 478 browser artifacts; and the Next.js
  16.2.12 build completed 35 static shells with `◐ /statistics` in its route
  table. All 10 authenticated Statistics browser cases were skipped by the
  unavailable development QA guard and are not claimed as passing.

### 2026-07-30 - Codex Part 15 testing and production hardening

- Added guarded public/authenticated/two-user/disposable-account Playwright
  architecture, a read-only live-Supabase integration suite, automatic
  redacted console/network diagnostics, two read-only SQL verification
  reports, post-build secret scanning, and testing/security/readiness
  documentation.
- Hardened auth callbacks/errors/logout, Supabase logging, private exports, CSV
  validation/formula protection, Server Action inputs, shared metadata
  ingestion, queue normalization/reads, scheduling fields/defaults, route
  errors/loading/empty states, poster fallbacks, accessibility semantics,
  security headers, and Next 16 lint compatibility.
- Added unapplied migration
  `202607300001_part_15_tmdb_rate_limits.sql`: durable per-user TMDB fixed
  windows, private limiter storage/RPC, canonical shared-cache markers,
  authenticated-read/server-write-only `movies` privileges, transactional
  movie-management/schedule RPC replacements, and preference-default repair.
  No speculative query index was added; the only new index is the limiter
  primary key.
- Final local verification: lint and direct TypeScript passed; 55 files/534
  unit tests passed; guarded integration loaded with 5 tests skipped;
  Playwright passed 35 and skipped 6 credential-gated cases; public clean
  Playwright MCP passed; both npm audits reported zero vulnerabilities; 462
  built artifacts passed the secret scan; and the Next `16.2.12` production
  build passed with 34 static page generations.
- Live limitations: no migration was applied, no real QA account/data was
  mutated, password email delivery and account deletion were not tested, live
  RLS/privileges/cascades remain unverified, protected screenshots/responsive
  QA remain blocked, and `/statistics` remains absent.
- Milestone: Part 15 hardening/test architecture is locally implemented; the
  required authenticated matrix and live Preview gates remain incomplete. Part
  16 Preview Deployment is next.

### 2026-07-29 - Codex Part 14 picker and rule-based recommendations

- Added protected `/picker` and `/recommendations`, authenticated navigation,
  URL-backed picker filters, eight documented moods, server random selection,
  in-memory repeat avoidance, transparent seed/scoring/diversity rules,
  concrete recommendation reasons, cold starts, refresh ordering, and safe
  favourite/Watch Next/custom-list integrations.
- Security/data: one fresh-`getUser`, owner-filtered, RLS-protected,
  exact-column dataset query handles at most 1,000 relationships. No browser
  user ID, full-library Client Component payload, admin client, TMDB/AI call,
  global cache, public metadata, or stored result was added.
- Database: no Part 14 migration, table, index, RPC, policy, privilege, trigger,
  dependency, or environment variable.
- Tests: seven focused Part 14 files/113 tests and the full 48-file/469-test
  Vitest suite passed. Logged-out/public Playwright passed 26 tests, including
  both new redirects and the sign-up regression at five public viewports.
  Lint, direct TypeScript, and production build passed.
- Browser limitation: MCP confirmed logged-out protection and the public
  390x844 sign-up layout only. Authenticated discovery flows, two-user
  isolation, mutation shortcuts, discovery-responsive screenshots, and live
  database behavior remain unverified because no confirmed QA sessions exist.
- Milestone: Part 14 is implemented locally; Part 15 Testing and Production
  Hardening is next.

### 2026-07-29 - Codex Part 13 private custom movie lists

- Added: protected `/lists` and `/lists/[listId]`, authenticated navigation,
  private list create/edit/delete dialogs, one-query count/poster summaries,
  personal-library search/filter/multi-add, accessible persisted up/down order,
  confirmed membership-only removal, and movie-detail multi-list membership.
- Database:
  `supabase/migrations/202607290001_part_13_private_custom_lists.sql` creates
  `lists`/`list_movies`, five justified index/index-backed structures, updated
  timestamp triggers, eight RLS policies, scoped authenticated privileges, six
  callable security-invoker functions, and statement-level cascade
  compaction. The migration was created only, not applied remotely.
- Security: membership always references `user_movies.id`; `auth.getUser()`
  supplies identity; no browser user ID or admin client is used. Missing
  table/column/RPC/schema cache, permission, validation, constraint, stale, and
  generic database failures have distinct safe handling and logging remains
  limited to `message`, `code`, `details`, and `hint`.
- Preservation: Part 12 relationship deletions now revalidate list routes, and
  the database membership-delete trigger keeps surviving list positions
  sequential without modifying Part 12 queue RPCs or shared `movies`.
- Tests: Part 13 focused 6 files/75 tests passed; focused Part 13 plus Part 12
  deletion/query regressions 13 files/184 tests passed; full Vitest 41
  files/356 tests, logged-out Playwright 24 tests, lint, direct TypeScript, and
  production build passed.
- Browser limitation: Playwright MCP verified logged-out list protection and
  public sign-up only. The requested authenticated screenshots, CRUD/order,
  two-user isolation, and live database/concurrency checks were not run because
  the migration is intentionally unapplied and no QA credentials/storage
  states exist.
- Milestone: Part 13 is implemented locally; Part 14 Movie Picker and
  Recommendations is next.

### 2026-07-29 - Codex single-movie removal fix

- Diagnosed: the card already submitted `user_movies.id`; the original deployed error was `PGRST202` because `watchflow_remove_library_movie(p_library_id)` was absent from the PostgREST schema cache, whose hint named the available Part 12 bulk-removal function.
- Changed: retired the legacy single-delete adapter, renamed the browser boundary to `userMovieId`, routed one-item removal through the shared authenticated Part 12 helper, added specific safe messages, exact affected-route revalidation, refresh/success behavior, and persisted safe Supabase error fields only.
- Database/queue: no migration or target-data change; deletion remains `user_movies`-only and the existing transactional Part 12 RPC deliberately normalizes the caller's queue after all removals.
- Tests: focused deletion/Part 12 tests passed (7 files, 113 tests); full Vitest passed (35 files, 281 tests); logged-out/public Playwright passed (22 tests); lint, direct TypeScript, and production build passed.
- Browser limitation: Playwright MCP had no authenticated session or QA credentials, so the requested destructive status/queue/two-user/filter/pagination matrix was not executed and is not claimed as passed.
- Part 12 status: local implementation and automated regression coverage are complete; authenticated destructive QA remains before final live sign-off.

### 2026-07-28 - Codex browser QA hardening

- Added: Playwright 1.62.0 configuration plus 22 logged-out auth, route-protection, keyboard, and responsive tests.
- Changed: Auth card titles are semantic headings; auth errors and recovery success are announced.
- Migration: No database change; Part 12 migration application remains unknown and manual.
- Tests: Lint, TypeScript, 271 Vitest tests, 119 focused Part 12 tests, 22 Playwright tests, and production build passed.
- Known issue: Authenticated Part 12/two-user QA is blocked by missing QA credentials/confirmation and unapplied-migration evidence; three high transitive production audit findings remain.
- Next: Apply/verify the Part 12 migration in development, supply two confirmed QA users, complete authenticated browser QA, then proceed to Part 13.

### 2026-07-28 — Codex Part 12

- Added: Private search/facets, filters, twelve sorts, ranged pagination, favourites, current-page selection, and confirmed bulk status/deletion.
- Changed: `/library`, stored-movie detail, CSV/JSON exports, library query/mutation modules, and milestone documentation.
- Migration: `202607280001_part_12_library_improvements.sql`; manual application and live privilege/RLS verification required.
- Tests: Lint, TypeScript, 270 Vitest cases, build, and logged-out route smoke passed; no live Supabase/Playwright test.
- Known issue: Part 11 `/statistics` remains absent; Part 12 search is a bounded literal scan and selection is page-local.
- Next: Part 13 custom lists.

### 2026-07-28 — Codex context-system audit

- Added: Canonical repository-wide project context and mandatory handoff protocol.
- Migration/tests: No schema change; inventoried four migrations; lint, TypeScript, 155 tests, and build passed.
- Known issue: Part 11/statistics is absent despite the `statistics-v1` tag.
- Next: Part 12 search and library improvements; do not implement it during this task.

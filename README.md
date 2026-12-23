# WatchFlow

WatchFlow is a private, multi-user movie-management web application. Each member
builds a personal movie library from TMDB search, records their own status,
rating, review and watched date, orders a Watch Next queue, schedules viewings
in their own timezone, groups movies into private custom lists, and receives
scheduled reminders in-app and through browser push.

Everything a member stores is private to their account. There are no public
profiles, shared lists, social feeds or cross-user analytics.

v1 is live. WatchFlow installs to a phone or desktop from the browser — there
is no app store build — and runs as a standalone app with its own icon,
offline shell and push reminders.

## Scope

**v1 is movies only.** Series/TV support and payments are out of scope and
deferred to post-v1. See [Post-v1 roadmap](#post-v1-roadmap).

## Features

**Library and movies**
- Server-side TMDB search with duplicate prevention
- Statuses: Saved, Watch Next, Scheduled, Watched (plus legacy Currently
  Watching, On Hold and Dropped values retained for imported data)
- Personal rating, private review, watched date, "would watch again" and
  favourites
- Filtering by status, genre, director, actor, year and watched state; sorting
  by title, date added, release year, rating, priority and recent activity;
  grid and list views with pagination
- Bulk selection for status changes, list membership and removal

**Watch Next** — an ordered queue with priorities 0–5 and manual reordering
within a priority.

**Schedule** — plan a movie for a local date and time in any IANA timezone.
Instants are stored as `timestamptz` with the chosen timezone preserved, and
grouped into Today, Upcoming and Past.

**Custom lists** — private collections with an optional cover image,
description, membership management, five sort modes and saved manual ordering.

**Discovery** — a filtered random Movie Picker and transparent rule-based
recommendations drawn only from the member's own library. No AI or predictive
modelling is involved; each suggestion states the rule that produced it.

**Statistics** — private counts, status and genre distribution, watched history
over time, rating distribution and top-rated movies.

**Notifications** — a private notification centre with per-category
preferences, browser push subscriptions and scheduled movie reminders with a
configurable lead time (15 minutes, 30 minutes, 1 hour, 3 hours or 1 day).

**Installable app (PWA)** — installs from the browser to a phone or desktop
home screen and runs standalone. On phones the interface drops to a bottom tab
bar for the four main destinations with the rest behind a drawer; safe-area
insets are honoured, so the app sits correctly around a notch and home
indicator. `/install` is a shareable page that detects the visitor's platform
and gives the one instruction that applies to it.

**First-run walkthrough** — a five-step introduction on first open, ending
with an offer to turn on reminders. The permission request is fired from that
tap and no other way, because iOS only honours it from a user gesture and a
refusal is permanent. It can be replayed from Settings.

**Data controls** — CSV import, CSV and JSON export, library deletion and
account deletion.

## Interface

The application screens share one material rather than a set of per-page
styles. Surfaces sit on a four-step elevation ramp — chrome, page, panel,
raised — so depth comes from layering instead of borders or drop shadows,
which is what makes it hold up on a dark theme. The accent is the gold from
the logo and is already the palette's `--ring`, so nothing needed recolouring.

Pages are poster-led: the dashboard, library, queue and schedule show real
artwork rather than text lists. Motion is used to explain state and nothing
else — an entrance stagger, a hover lift, a count-up on the stat row. There is
no scroll-jacking, parallax or animated gradient, and `prefers-reduced-motion`
resolves animations to their final state rather than skipping them, so content
is never left invisible.

On phones the shell is different rather than merely narrower: a bottom tab bar
carries the four main destinations, a drawer holds the rest, and there is no
top title bar — the page's own heading already names the screen. Library
filters and sorting live behind a button and sheet at the top of the page, so
the movies are the first thing on screen.

## Tech stack

| Area | Choice |
|---|---|
| Framework | Next.js 16 (App Router, React 19, Server Components) |
| Language | TypeScript |
| Styling | Tailwind CSS 3, Radix primitives, `lucide-react` icons |
| Database and auth | Supabase (PostgreSQL, Auth, Storage, Row Level Security) |
| Supabase clients | `@supabase/ssr`, `@supabase/supabase-js` |
| Movie data | TMDB, accessed server-side only |
| Push delivery | `web-push` (VAPID) |
| Background triggers | Upstash QStash |
| Image processing | `sharp` |
| Validation | `zod` |
| Tests | Vitest (unit and contract), Playwright (browser) |

Fonts are self-hosted (Geist WOFF2 in `app/fonts`); there is no Google Fonts
request at build or runtime.

## Architecture

- **Server Components by default.** `"use client"` is added only where browser
  state or event handlers are required.
- **Mutations are Server Actions** that re-validate the session and input.
- **Row Level Security is the authorization boundary.** User-owned reads and
  writes use the signed-in member's SSR client so RLS applies. Application code
  never bypasses it.
- **Identity comes from the server.** `supabase.auth.getClaims()` (or
  `getUser()` where fresh Auth-server data is needed) establishes the user; a
  browser-supplied user ID is never trusted. `proxy.ts` refreshes auth cookies.
- **The secret-key admin client is narrow**, restricted to shared `movies`
  metadata and fixed-payload trusted system producers, plus final deletion of a
  freshly verified Auth user.
- **TMDB and admin modules are marked `import "server-only"`** so secrets cannot
  reach browser bundles.

Deeper detail lives in `docs/ARCHITECTURE.md`, `docs/DATABASE.md` and
`docs/SECURITY.md`.

### Route groups

| Path | Contents |
|---|---|
| `app/(public)` | Privacy, terms, data deletion, support, about |
| `app/auth` | Login, sign-up, verification, password reset and callbacks |
| `app/(app)` | Dashboard, library, watch-next, schedule, lists, search, picker, recommendations, statistics, notifications, import, settings |
| `app/api/internal` | Scheduler-authenticated reminder and calendar-sync executors |
| `app/api/artwork` | Owner-scoped private artwork delivery |
| `app/api/calendar/google` | Google OAuth start and callback |

## Local development

Requirements: a Node.js version supported by Next.js 16, npm with the committed
lockfile, a non-production Supabase project, a TMDB read-access token, and
Chrome for Playwright.

```bash
npm ci
```

```bash
npm run dev
```

The default origin is `http://localhost:3000`. The Supabase Auth Site URL and
allowed redirect URLs must include the local callback and recovery routes
described in `docs/ARCHITECTURE.md`.

## Environment variables

Copy `.env.example` to an ignored `.env.local`. **Names only are listed here;
never commit values.**

**Required**

| Name | Exposure |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Browser-safe |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Browser-safe |
| `SUPABASE_SECRET_KEY` | Server-only secret |
| `TMDB_READ_ACCESS_TOKEN` | Server-only secret |

**Scheduled reminders and push**

| Name | Exposure |
|---|---|
| `WATCHFLOW_SCHEDULER_SECRET` | Server-only secret (bearer for internal executors) |
| `WATCHFLOW_EXPECTED_SUPABASE_PROJECT_REF` | Server-only configuration (executor target guard) |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Browser-safe |
| `VAPID_PRIVATE_KEY` | Server-only secret |
| `VAPID_SUBJECT` | Server-only configuration (`mailto:` address or HTTPS URL) |

**Google Calendar**

| Name | Exposure |
|---|---|
| `GOOGLE_CALENDAR_CLIENT_ID` | Server-only configuration |
| `GOOGLE_CALENDAR_CLIENT_SECRET` | Server-only secret |
| `GOOGLE_CALENDAR_REDIRECT_URI` | Server-only configuration (ends in `/api/calendar/google/callback`) |
| `CALENDAR_TOKEN_ENCRYPTION_KEY` | Server-only secret (base64 32-byte AES key) |
| `CALENDAR_TOKEN_ENCRYPTION_KEY_VERSION` | Server-only configuration |

**Optional**

| Name | Purpose |
|---|---|
| `NEXT_PUBLIC_APP_URL` | Application origin used in calendar event links |

Test-only names (`RUN_*_INTEGRATION_TESTS`, `PLAYWRIGHT_BASE_URL` and the E2E
guards) are documented in `.env.example` and `docs/TESTING.md`.

## Database and Supabase setup

Schema lives in `supabase/migrations` as an ordered, incremental sequence.
Migrations create tables, RLS policies, database functions and RPCs, and the
private artwork Storage bucket.

Core tables:

| Table | Holds |
|---|---|
| `profiles` | Application profile data for an Auth user |
| `movies` | Shared movie catalogue records |
| `user_movies` | Per-user movie state, queue position, personal metadata and scheduling |
| `user_preferences` | Private application, display, search and notification choices |
| `lists`, `list_movies` | Private custom lists and membership |
| `notifications`, `push_subscriptions` | Notification centre and browser subscriptions |
| `scheduled_notification_jobs`, `scheduled_notification_deliveries` | Reminder jobs and per-subscription delivery ledger |
| `calendar_connections` | Encrypted Google Calendar credentials and sync state |

Rules that apply to every environment:

- RLS is enabled on all application tables and must stay enabled.
- Apply migrations in filename order against a known target. Never apply them
  blindly to an unknown or production database.
- Verify afterwards with the read-only scripts in `supabase/verification`
  (`development_readiness.sql`, `production_security_audit.sql`) and investigate
  every `MISSING` or `REVIEW_*` result.
- Use disposable accounts for destructive QA.

See `docs/DATABASE.md` for the full contract.

## Authentication

Supabase Auth with cookie-based SSR sessions. Sign-up, email verification,
login, password reset, password change and account deletion are implemented.
`proxy.ts` refreshes auth cookies and preserves every cookie Supabase writes.
Protected routes redirect unauthenticated visitors to `/auth/login`, and
callback redirect parameters are restricted to internal application paths.

## Notifications and Web Push

In-app notifications are created for watch status changes, Watch Next
additions, custom list additions, CSV import completion and scheduled movie
reminders, each gated by the member's category preferences.

Browser push uses VAPID. A subscription is stored per browser and is owned by
the member who created it. Delivery is idempotent: one deterministic
notification per reminder, one ledger row per subscription and schedule
version, bounded retries, and automatic cleanup of subscriptions the push
service reports as gone. Push-service acceptance is recorded as acceptance, not
as proof the OS displayed the notification.

Reminders are on by default, 15 minutes ahead. Preference rows are created by
a database trigger supplying only the user ID, so defaults are set on the
columns themselves; before this they defaulted to off with a 60-minute lead,
which meant the feature was dormant for anyone who never opened Settings.
`push_notifications_enabled` is deliberately left defaulting to false, because
it records that a real browser subscription exists.

Scheduling is timezone-aware, and a profile with no timezone falls back to
UTC — which silently shifts every reminder for anyone who never set one. The
app therefore adopts the device's timezone once, and only when no timezone was
ever chosen, so a deliberate choice is never overwritten.

Email and weekly summaries are not delivered; those preferences are stored for
future use and labelled as such in the UI.

## Background jobs (QStash)

Two internal endpoints perform the scheduled work:

- `/api/internal/notifications/scheduled-reminders`
- `/api/internal/calendar/sync`

Both require a bearer matching `WATCHFLOW_SCHEDULER_SECRET` and verify that the
configured Supabase project matches `WATCHFLOW_EXPECTED_SUPABASE_PROJECT_REF`
before doing any work. They return aggregate counters only.

Upstash QStash is the automatic trigger: it calls each endpoint on a cron
schedule. Work is claimed in bounded batches with row locks and leases, so
overlapping ticks cannot double-process a job. A repository GitHub Actions
workflow can invoke the same endpoints, but it is gated behind repository
variables and stays disabled; running two triggers at once is not supported.

**The reminder schedule runs every five minutes, not every minute**, and the
difference matters. QStash's free tier allows 1,000 messages a day; a
per-minute cron attempts 1,440, so it exhausted the allowance roughly
16.7 hours into every day and then stopped firing — silently, because the
schedule still reported itself as unpaused. Five minutes is 288 messages a
day. The reminder lead time is 15 minutes, so a reminder now arrives 10–15
minutes ahead rather than exactly 15.

A reminder whose film has already started is never delivered: the claim
function's eligibility join requires `scheduled_for > now()`, so a job that
missed its window is marked skipped rather than sent late.

Vercel Cron entries were removed from `vercel.json` during release
preparation. Only one trigger should ever be active per environment.

## Google Calendar

Optional, per-member, and outbound only. A connected member's scheduled movies
are written to their primary Google Calendar. WatchFlow does not read calendar
events back and does not support other providers.

Refresh tokens are encrypted at rest with `CALENDAR_TOKEN_ENCRYPTION_KEY` and a
stored key version. Reauthorization is restricted to the same Google subject,
and disconnecting runs a reconciliation that cleans up previously written
events. Sync can be paused without disconnecting.

## CSV import

A guided wizard: upload, map columns, preview and validate, match against TMDB,
review matches, confirm, results.

- Limits: 2 MB, 500 movie rows, 100 columns, 10,000 characters per cell
- Column headers are auto-mapped from common aliases; title is required
- Duplicate rows, missing titles and invalid values are flagged before anything
  is written, and each row is processed independently
- An existing library movie receives the supplied metadata as an update instead
  of being added again
- Results report added, updated, skipped, invalid and failed counts with a
  downloadable failure report

Uploads stay in memory and bounded. CSV exports are generated on demand, sent
as no-store attachments, and protected against spreadsheet formula execution.

## Private artwork and storage

Profile pictures and custom list covers are stored in a private Supabase
Storage bucket and served through `/api/artwork`, which authorizes the request
against the signed-in owner and responds `private, no-store`. Uploads accept
JPEG, PNG and WebP up to 2 MiB and 20 megapixels; images are re-encoded to WebP
with `sharp`, which strips metadata. There are no public artwork URLs.

## Testing

```bash
npm test                  # Vitest unit and contract suites
npm run test:integration  # guarded Supabase/TMDB integration suites
npm run test:e2e          # Playwright
npm run test:release      # Playwright release profile
```

The unit suite covers validation, mapping, RPC and migration contracts,
security contracts, revalidation, and UI source contracts. Integration and
authenticated/destructive Playwright suites are deliberately guarded: they
require an explicitly pinned development Supabase target and disposable
credentials, and they skip rather than run against an unknown environment. A
skipped live test is not a passing workflow. See `docs/TESTING.md`.

## Build and quality commands

```bash
npm run lint
npm run typecheck
npm test
npm run build
npm run scan:client-secrets
```

Run the client-secret scan after a successful production build; it checks built
browser chunks and rendered payloads for forbidden secret names and values
without printing them.

## Deployment notes

- Deploy targets are Vercel projects; development and production use separate
  Vercel projects and separate Supabase projects.
- **Functions must run in the same region as the database.** `vercel.json`
  pins `regions: ["bom1"]` to sit alongside the production Supabase project in
  `ap-south-1`. Before this, functions ran in Washington and queried Mumbai on
  every request: average page response was 3.3s. Co-locating them brought it
  to 735ms warm.
- A Supabase free project is paused after roughly a week without database
  activity. The reminder schedule's own queries keep production awake while it
  runs; `.github/workflows/keep-supabase-awake.yml` is an unconditional daily
  backstop and needs its repository secrets set to do anything.
- Every required environment variable must exist in the target's own scope
  before deploying. Preview deployments must never receive production database
  credentials.
- Apply the pending migrations to the target database, in order, before the
  application build that depends on them.
- Background schedulers are created per environment and should stay paused
  until that environment's scheduler acceptance check has passed.
- Google OAuth requires the target's exact redirect URI registered in the
  Google console.
- `docs/BACKGROUND_EXECUTORS.md` describes the executor contract and the
  deployment method used for the development project.

## Project status

**v1 is released and running in production.** All 30 migrations are applied,
the reminder scheduler is live, and scheduled push delivery has been confirmed
end to end by the owner on a real device.

The latest full gate passed: 150 Vitest files / 1,262 tests, TypeScript,
ESLint, the post-build client-secret scan and a successful production build.

Since the release the work has been interface and correctness rather than new
features: the dashboard material described above, the mobile shell, the
first-run walkthrough, and a run of fixes found by testing on a real phone —
server actions that changed data without refreshing any view of it, a
notification badge that rendered as a blank square because Android draws it
from the alpha channel alone, a reminder tap that did nothing because a
rejected `WindowClient.navigate()` was awaited without a catch, and the
reminder and timezone defaults described under Notifications.

`docs/PROJECT_CONTEXT.md` is the canonical handoff document and records each
of these with its cause.

## Post-v1 roadmap

- **Series / TV integration** — deliberately excluded from v1
- **Android / Play distribution** — the PWA is implemented and polished for
  phones; packaging, signing and store submission remain a separate phase
  (`docs/ANDROID_PLAY_RELEASE.md`). A custom domain is the more useful next
  step, since the install link is currently a `vercel.app` address
- **UI and UX polish** — nine deferred low-severity findings covering date
  format consistency, CSV status naming, import step messaging, empty-state
  tidying, form control styling, accessible names and post-login deep links
- **Delivery channels** — email and weekly summaries, currently stored as
  preferences only
- **Payments** — out of scope for v1

## Repository orientation

Read before changing the application:

1. `AGENTS.md`
2. `docs/PROJECT_CONTEXT.md`
3. The relevant architecture, database and security documents

| Document | Covers |
|---|---|
| `docs/ARCHITECTURE.md` | Application and data-flow boundaries |
| `docs/DATABASE.md` | Tables, RLS, RPCs, migrations, indexes |
| `docs/SECURITY.md` | Permanent security rules |
| `docs/TESTING.md` | Unit, integration, database and Playwright architecture |
| `docs/BACKGROUND_EXECUTORS.md` | Scheduler endpoints and triggers |
| `docs/PRODUCT_SPEC.md` | Implemented product behaviour |
| `docs/WATCHFLOW_V1_RELEASE_CHECKLIST.md` | v1 release gate status |

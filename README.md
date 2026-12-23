# WatchFlow

**WatchFlow is a private, multi-user movie-management application built with Next.js App Router, TypeScript, Supabase PostgreSQL + RLS, Tailwind CSS, and TMDB.**

Live app: https://watchflow-movies.vercel.app
Install it: https://watchflow-movies.vercel.app/install

**v1 is released and running in production.** WatchFlow installs to a phone or desktop straight from the browser — there is no app store build — and runs standalone with its own icon, offline shell, and push reminders.

![WatchFlow Dashboard](docs/watchflow-dashboard.png)

## At a glance

**Stack:** Next.js · TypeScript · React · Tailwind CSS · Supabase · PostgreSQL · Row Level Security · TMDB · QStash · Web Push · Google Calendar · Vitest · Playwright · Vercel

### Key engineering decisions

- **Per-user isolation with PostgreSQL RLS** — libraries, lists, schedules, preferences, notifications, and private artwork are scoped to the authenticated user.
- **Flat user-movie state model** — Library, Watch Next, Scheduled, Watching, and Watched behavior centers around the user's movie record rather than duplicating movie data across separate systems.
- **Timezone-aware scheduling** — scheduled moments are handled consistently while preserving the user's timezone for correct display and reminder delivery.

---

## What WatchFlow does

WatchFlow gives each user a private workspace for discovering, organizing, scheduling, and tracking movies.

The movies-only v1 includes:

- Authentication and account management
- User profiles and preferences
- TMDB-powered movie search
- Private movie library
- Ratings, reviews, favourites, and watched dates
- Watch Next queue with priority and manual ordering
- Timezone-aware movie scheduling
- Scheduled browser push reminders
- Private custom lists
- Custom list cover artwork
- Private profile artwork
- Movie Picker
- Rule-based recommendations
- Personal statistics
- Notification center
- CSV import
- CSV and JSON exports
- Google Calendar integration
- Password changes
- Account and movie-data deletion
- Privacy, Terms, Support, About, and data-deletion pages
- Installable PWA with a phone-native shell
- First-run walkthrough with an opt-in reminder prompt
- Shareable `/install` page that adapts to the visitor's platform

WatchFlow v1 currently focuses on **movies only**. Series and TV support are intentionally deferred to a later release.

---

## Interface

The application screens share **one material** rather than per-page styling.

- **Four-step elevation ramp** — chrome, page, panel, raised. Depth comes from layering rather than borders or drop shadows, which is what makes it hold up on a dark theme.
- **Accent from the logo** — the gold was already the palette's `--ring`, so nothing needed recolouring.
- **Poster-led pages** — the dashboard, library, queue, and schedule show real artwork instead of text lists.
- **Motion explains state, nothing else** — an entrance stagger, a hover lift, a count-up on the stat row. No scroll-jacking, parallax, or animated gradients. `prefers-reduced-motion` resolves animations to their final state rather than skipping them, so content is never left invisible.

On phones the shell is genuinely different rather than merely narrower:

- a bottom tab bar carries the four main destinations, with the rest behind a drawer
- there is no top title bar — the page's own heading already names the screen
- library filters and sorting sit behind a button and sheet at the top, so the movies come first
- safe-area insets are honoured, so the app sits correctly around a notch and home indicator

---

## Tech stack

### Frontend

- Next.js App Router
- React
- TypeScript
- Tailwind CSS
- Self-hosted Geist fonts

### Backend and data

- Supabase
- PostgreSQL
- Supabase Auth
- PostgreSQL Row Level Security
- Supabase Storage
- Server Actions
- Server-side TMDB integration

### Background processing

- QStash
- Authenticated internal executor routes
- Web Push / VAPID
- Google Calendar API

### Testing and deployment

- Vitest
- Playwright
- ESLint
- TypeScript
- Vercel
- Supabase migrations and verification scripts

---

## Architecture

WatchFlow uses Supabase as the primary backend platform.

PostgreSQL stores application data, Supabase Auth manages user identity, Row Level Security protects user-owned records, and Supabase Storage handles private profile and list artwork.

Movie metadata is shared where appropriate, while personal data stays scoped to the authenticated user.

Examples of private user-owned data include:

- library state
- ratings and reviews
- favourites
- watched dates
- Watch Next ordering
- schedules
- custom lists
- preferences
- notifications
- push subscriptions
- profile artwork
- list artwork
- Google Calendar connection state

Sensitive service operations stay server-side.

---

## Movie state model

WatchFlow does not create completely separate copies of a movie for every application feature.

A user's movie relationship is centered around their user-movie record, with state and supporting fields determining how that movie appears throughout the application.

This allows the application to support states and workflows such as:

- Saved
- Watch Next
- Scheduled
- Watching
- Watched

Additional fields support things such as:

- priority
- manual ordering
- scheduled time
- timezone
- rating
- review
- favourite state
- watched date

Custom-list membership and background jobs use their own related tables where separate relationships are appropriate.

---

## Authentication and authorization

Authentication is handled by Supabase Auth.

WatchFlow supports:

- sign up
- login
- email verification
- password reset
- password change
- session persistence
- protected application routes
- authenticated account deletion

User-owned database operations rely on PostgreSQL Row Level Security rather than trusting browser-supplied user identifiers.

Administrative/server credentials are restricted to server-side use.

---

## Scheduling and reminders

Movies can be scheduled for a specific time while preserving the user's timezone.

Scheduled reminders use background execution rather than depending on an open browser session.

The reminder system includes:

- configurable reminder lead times
- timezone-aware scheduling
- in-app notifications
- browser push notifications
- authenticated scheduler endpoints
- reminder jobs and delivery records
- duplicate-delivery protection
- retry-safe execution

**Reminders are on by default, 15 minutes ahead.** Preference rows are created by a database trigger supplying only the user ID, so the defaults live on the columns themselves. Previously they defaulted to off with a 60-minute lead, which left the feature dormant for anyone who never opened Settings.

**The timezone is adopted from the device**, once, and only when no timezone was ever chosen. A profile with no timezone falls back to UTC, which silently shifts every reminder for a user who never set one.

**A reminder whose film has already started is never delivered.** The claim function requires `scheduled_for > now()`, so a job that missed its window is marked skipped rather than sent late.

QStash runs the scheduler on a **five-minute** cadence. The free tier allows 1,000 messages a day; a per-minute cron attempts 1,440, so it exhausted the allowance roughly 16.7 hours into each day and then stopped firing — silently, because the schedule still reported itself as unpaused.

---

## Google Calendar integration

WatchFlow can synchronize scheduled movies with a user's Google Calendar.

The integration includes:

- Google OAuth
- encrypted token storage
- credential rotation support
- calendar connection management
- event creation and reconciliation
- duplicate-event protection
- disconnect handling
- scheduled synchronization

Calendar synchronization is outbound and operates against the user's primary calendar.

---

## Notifications and Web Push

WatchFlow supports private in-app notifications and browser push delivery.

Notification features include:

- notification categories
- unread state
- notification center
- browser push subscriptions
- scheduled reminder notifications
- status-related notifications
- delivery tracking

Web Push uses VAPID credentials stored only in server-side environment configuration.

The notification **badge** is a dedicated monochrome silhouette. Android renders the badge from its alpha channel alone, so a full-colour icon flattens to a featureless square in the status bar.

---

## CSV import and exports

Users can import movie data from CSV.

The import flow supports:

- column mapping
- validation
- row-level decisions
- matching existing movies
- updating existing library records
- import summaries
- invalid/skipped row handling
- failure reporting

Current import safety limits include:

- 2 MB maximum file size
- 500 rows
- 100 columns
- 10,000 characters per field

WatchFlow also supports private CSV and JSON exports.

---

## Private artwork

Users can upload:

- profile artwork
- custom-list cover artwork

Uploads are validated and re-encoded before private storage.

Supported image formats include:

- JPEG
- PNG
- WebP

Artwork validation includes file-size and image-dimension limits.

Private artwork is owner-scoped and is not exposed as a public profile or shared-list feature.

---

## Repository orientation

Important project references include:

- `AGENTS.md`
- `docs/PROJECT_CONTEXT.md`
- `docs/ARCHITECTURE.md`
- `docs/DATABASE.md`
- `docs/SECURITY.md`
- `docs/TESTING.md`
- `docs/WATCHFLOW_V1_RELEASE_CHECKLIST.md`
- `docs/V1_REMINDER_RELEASE_ACCEPTANCE.md`
- `docs/BACKGROUND_EXECUTORS.md`

The `supabase/migrations` directory contains the database migration history.

The `supabase/verification` directory contains database verification scripts used during development and release checks.

---

## Requirements

- Node.js version supported by the current Next.js release
- npm
- Supabase project
- TMDB API read-access token
- PostgreSQL/Supabase database
- Browser with Web Push support for push testing
- Google OAuth credentials for Calendar integration

Install dependencies:

```bash
npm ci
```

---

## Environment variables

Create an ignored local environment file such as `.env.local`.

Never commit real secret values.

Core environment variable names include:

```text
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
SUPABASE_SECRET_KEY

TMDB_READ_ACCESS_TOKEN

NEXT_PUBLIC_APP_URL

WATCHFLOW_SCHEDULER_SECRET
WATCHFLOW_EXPECTED_SUPABASE_PROJECT_REF

NEXT_PUBLIC_VAPID_PUBLIC_KEY
VAPID_PRIVATE_KEY
VAPID_SUBJECT

GOOGLE_CALENDAR_CLIENT_ID
GOOGLE_CALENDAR_CLIENT_SECRET
GOOGLE_CALENDAR_REDIRECT_URI

CALENDAR_TOKEN_ENCRYPTION_KEY
CALENDAR_TOKEN_ENCRYPTION_KEY_VERSION
```

Testing environments use additional guarded variables documented in `.env.example` and the testing documentation.

Real passwords, tokens, cookies, Auth state, database credentials, private exports, and service secrets must never be committed.

---

## Database setup

Database changes are managed through the migrations under:

```text
supabase/migrations
```

Before applying migrations to an existing environment:

1. Confirm the target Supabase project.
2. Read the existing migration ledger.
3. Compare it with the repository migration sequence.
4. Apply only confirmed pending migrations in order.
5. Run the repository's verification scripts.
6. Verify RLS and private-data behavior.

Never blindly apply migrations to an unknown or Production database.

---

## Local development

Start the development server:

```bash
npm run dev
```

The default local address is:

```text
http://localhost:3000
```

Supabase Auth redirect URLs must include the appropriate local authentication and recovery routes.

---

## Testing

WatchFlow has automated coverage across application logic, security-sensitive workflows, forms, background execution, and UI behavior.

The current v1 release validation passed:

- **150 test files**
- **1,260 automated tests**
- TypeScript validation
- ESLint
- live development deployment verification
- responsive UI checks
- scheduled reminder end-to-end acceptance
- production-build verification through Vercel

Common quality commands include:

```bash
npm run lint
npm run typecheck
npm test
npm run test:integration
npm run test:e2e
npm run build
npm run scan:client-secrets
```

Some integration and E2E suites intentionally require disposable test users and explicitly configured development environments.

---

## Security

Important security boundaries include:

- PostgreSQL Row Level Security for user-owned records
- server-only Supabase secret credentials
- server-only TMDB credentials
- owner-scoped private Storage
- authenticated background executor routes
- expected-project guards for scheduler execution
- protected OAuth token storage
- bounded CSV processing
- private/no-store exports
- server-side validation for sensitive mutations

The application never relies solely on client-side checks for user-data isolation.

See:

- `docs/SECURITY.md`
- `docs/DATABASE.md`
- `docs/ARCHITECTURE.md`

for more detail.

---

## Deployment

WatchFlow is deployed through Vercel with Supabase providing the backend infrastructure.

Production deployment requires:

- correct Production-only environment variables
- confirmed Supabase migration state
- correct authentication redirect configuration
- Google Calendar OAuth configuration
- VAPID configuration
- scheduler credentials
- isolated Production and Preview environments

QStash is the intended v1 scheduler for reminders and calendar execution.

Production migrations and scheduler activation should be handled as explicit release steps rather than automatically during application startup.

---

## Current project status

**WatchFlow v1 is released and running in production.** All 30 migrations are applied, the reminder scheduler is live, and scheduled push delivery has been confirmed end to end on a real device.

Current gate: **150 test files / 1,262 tests passing**, plus TypeScript, ESLint, a post-build client-secret scan, and a successful production build.

Work since the release has been interface and correctness rather than new features:

- the dashboard material described under [Interface](#interface), rolled across every screen
- a phone-native shell, installable walkthrough, and `/install` page
- **region co-location** — functions were running in Washington while the database sits in Mumbai, so every request crossed the world. Pinning `regions: ["bom1"]` took average page response from **3.3s to 735ms** warm.
- a run of fixes found by testing on a real phone: server actions that changed data without refreshing any view of it, a notification badge that rendered as a blank square, a reminder tap that did nothing because a rejected `WindowClient.navigate()` was awaited without a catch, and the reminder and timezone defaults above

`docs/PROJECT_CONTEXT.md` is the canonical handoff document and records each of these with its cause.

---

## Post-v1 roadmap

Potential follow-up work includes:

- Series / TV support
- a custom domain — the install link is currently a `vercel.app` address
- Play Store packaging and submission, which is a separate phase from the PWA itself
- email delivery and weekly summaries, currently stored as preferences only
- improved import UX
- standardized date formatting
- deeper accessibility labeling
- Movie Picker empty-state polish
- expanded recommendation systems

---

## Author

**Hashim Javed**

Full-stack developer focused on web applications, automation, and AI-powered systems.

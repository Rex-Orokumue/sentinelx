# Sentinel X Command Centre: one admin console for everything

**Date:** 2027-01-02
**Status:** draft for review, revision 2 (nothing built; docs only). Supersedes the first draft of this file, which was a set of extra health and customer pages beside today's `/admin`.
**Requested by:** Rex, 2027-01-02. First ask: pages that measure site, database and services health, a way to handle customers and see the operations "in a professional way". Second message: the first plan "does not match what is in my mind"; the console and `/admin` should be **fused into one powerhouse of control**, possibly on its own address such as `admin.sentinelxesports.com.ng`.
**Prototype:** a clickable desktop and phone prototype (made-up data, marked SAMPLE) is linked from PR 22 and the thread. It is the reference for layout and feel; this file is the reference for scope and safety.

Open questions got the defaults in section 10; Rex can overturn any of them.

---

## 1. Direction

One console replaces today's `/admin`. It is not a new set of pages next to the old ones. Every existing admin page moves inside it, keeps working while it moves, and gains a way in from the command-centre home. The goal is that a person who opens it on a phone at 8 pm sees **what needs them, what is live, and whether the platform is healthy**, and each item leads to the page that fixes it.

Principles, borrowed from how tournament tools and operations consoles are usually organised and trimmed for a three-to-four-person team working mostly on phones:

1. **Queue first, menus second.** The home is a list of things waiting on a person, most urgent first, each with one button that goes straight to the fix. Menus are for the rest.
2. **Organised by job, not by database table.** Areas are named for what staff are doing (run a cup, help a player, pay someone), not for the tables behind them.
3. **Search and quick actions everywhere.** One search box (players, cups, payment references, pages, actions) and three or four always-visible quick actions.
4. **Status is always visible.** A system strip on the home and a small status dot in the header on every page.
5. **Phones are the main device.** Bottom tabs, thumb-sized buttons, one column, queue cards instead of tables. Desktop adds a sidebar and side-by-side panels, nothing else.
6. **Everything that matters leaves a trace.** Revealing private details and every console action are written to a staff log.
7. **Existing rules stay.** Money, login and permission actions that exist today keep their current rules; the console only gives them a better home.

## 2. Map: where every existing page goes

Routes stay where they are in release 1 (so nothing breaks and bookmarks keep working). Only the shell, the home and the navigation change. Areas in the prototype's sidebar:

| Area | Pages that move in (today's route) | New in this spec |
|------|-------------------------------------|------------------|
| **Command centre** (home) | Overview (`/admin`), notification bell and queue | Needs-action queue, KPI strip, live now, cups filling, system strip |
| **Live operations** | Results (`/admin/results`), match review (`/admin/matches/[id]/review`), no-show decisions; from Spec 1c: Today (`/admin/today`), Calendar (`/admin/calendar`); Specs 1a and 1b change these existing match and registration pages (agreed times, walkovers, confirm-to-play, waitlist) rather than adding routes | Today's matches in time order with a fix button per row |
| **Cups** | Tournaments list, new, edit, registrations, invitations, stages, bracket, lobbies, squads, matches, results; 1c: Templates, cup Finance, Promote, Poster | One page per cup that links its tabs |
| **Players and support** | Players, player page, Game Interest, Account recovery, Messages | Customer search and 360 timeline, support notes, problem finders |
| **Money** | Wallet (`/admin/wallet`), withdrawals; 1c: Finance (`/admin/finance`), payout watch, `/admin/settings` money settings | Withdrawal queue with the 24-hour promise, payment mismatch finder |
| **Community and content** | Community, Challenges, TV, Banner, Games | none |
| **Store and exchange** | Store, Exchange, Buy requests, Referrals, Friendlies | none |
| **Growth** | Growth and its Data checks (`/admin/growth`) | none |
| **System** | none today | Health board, jobs, database, services, errors |
| **Staff and activity** | none today | Staff action log, reveal log |

Spec 1c's `/admin/settings` keeps its content; it is shown under Money (payout settings) and System (general) once the shell lands. If 1c merges first, the home queue **reuses 1c's Today queue** (`getTodayQueue`) instead of building a second one; if this console lands first, 1c's Today page is slotted into Live operations without change.

## 3. The command-centre home

Top to bottom on a phone, side by side on desktop (see prototype):

- **Greeting and quick actions:** New cup, Pay a withdrawal, Message players, Search.
- **KPI strip:** registered accounts, entered a cup, active this week, entry income this week. Definitions are the ones on the rebuilt growth page (`v_user_totals`), so the numbers agree.
- **Needs action now:** one ranked list. Sources that exist today: results needing review or disputed, no-shows needing a decision, pending withdrawals (admin only), pending exchange listings, account recovery requests, payments with no matching entry. Each row shows a tag, the one-line reason, the age, and a button that opens the exact screen. Urgency order: money over the 24-hour promise, disputes, no-shows, then the rest by age.
- **Live now and Cups filling:** matches in progress with a stream link, and registration progress per cup with "closes in N days".
- **Systems strip:** green, amber or red for Site, Database, Jobs, Paystack, WhatsApp, with a link to the System area.

Moderators see the same home without money rows, money KPIs or the money area.

## 4. Global search and quick actions

- One search box in the header on every page (and a Search tab on phones). It finds: players (username, and after release 4 email, phone and payment reference), cups, pages, and actions ("Pay a withdrawal", "Create cup", "Re-run a job").
- Results are typed and capped at 20. A player result opens the player 360 page. An action result opens the screen that performs it; it never performs it directly from the search box.
- Private columns are never searched or returned before the staff log exists (release 4). Search uses the service role only after the caller is verified as staff.

## 5. Player 360 and support

`/admin/players/[id]` grows into one page: status, SX Score and tier, KYC state, and a timeline built from tables that already exist (sign-up, entries and payment references, matches and disputes, SX Score events, wallet lines, withdrawals, notifications sent, recovery and deletion requests, referrals, support notes). Buttons link to the existing tools (wallet, recovery, message, flag conduct). Phone and email are masked; **Reveal** (admin only) shows them and writes a log row. **Support notes** are staff-only free text.

Problem finders (read-only lists with a link to the fix): paid entry with no registration, registration with no payment reference, withdrawal waiting over 24 hours, recovery requests waiting, suspect cup dates (from the growth Data checks).

## 6. System health

Same checks as revision 1, now one area of the console (registry in `lib/ops/checks.ts`, 3-second timeout each, 30-second cache, read-only calls only, secrets never shown):

- **Site:** uptime since the last restart, Node version, memory, build id, server clock against the database clock.
- **Database:** round-trip time, size against the free plan's 500 MB, largest tables, `analytics_events` fullness, days since the last recorded manual copy.
- **Jobs:** all 12 scheduled jobs from `lib/ops/cron-jobs.ts` with last success, using `jobStatuses()`.
- **Outside services:** Supabase Auth health endpoint, Paystack (a read-only bank-list call), email, WhatsApp and SMS (failure rate from existing notification rows), push (configured or not).
- **History and errors (later release):** a stored check every 10 minutes for a 24-hour strip and 7-day availability, a redacted server-error list (no bodies, cookies, query strings or personal data), and a manual-database-copy log with an amber reminder at 14 days (the free plan has no automatic backups).

The database-size number needs one new read-only function callable by the service role only. That is a grants change, so it is listed in section 8 and ships only with Rex's yes; before that the page shows latency and row counts.

## 7. Its own address: admin.sentinelxesports.com.ng

**Recommendation: build the console at `/admin` first, then move it to its own address as a later, separate release.** Reasons: the build is one upload either way; moving is mostly configuration, and is easier to test once the console exists; and it keeps the existing `/admin` working during the build. The console is written so it does not care which address serves it (relative links, no hard-coded host).

**How it would run on the current cPanel setup** (to confirm with a test on Rex's hosting before relying on it):
- Create the subdomain in cPanel and point it at the **same app folder** (`sentinelxesports`), so there is still one build and one upload. cPanel's Node.js app screen normally binds one address to one app; serving two addresses from one app is done with Passenger directives in the subdomain's `.htaccess`, or failing that a second app entry that points at the same folder. Either may use a second Node process (more memory). A throwaway page on the subdomain proves which works before anything else depends on it.
- The app's middleware looks at the host: on the admin host it serves only the console routes, the sign-in page and the auth routes; everything else returns 404. On the public host `/admin` redirects to the admin address once the move is done.
- AutoSSL normally issues the certificate for a new subdomain; DNS is wherever the domain's records live.

**Sign-in across the two addresses (default: separate sign-in, no shared cookie).** Supabase session cookies belong to the host that set them, so staff sign in once on the admin address with the same email and password (same Supabase project, same `user_roles`). The alternative is a cookie shared across `.sentinelxesports.com.ng`, which means one sign-in but sends the staff session to the public site too, where JavaScript and user content run; that removes most of the safety gain, so it is not recommended. Two practical points: the new address must be added to Supabase Auth's allowed redirect URLs, and the confirmation and reset emails use `{{ .SiteURL }}`, so a staff password reset lands on the public site and staff then sign in on the admin address.

**What it gains:**
- **A separate session.** A script injected into a public page (community posts and profiles carry user content) cannot reach the admin session.
- **A stricter page policy.** The admin host loads none of the public site's third-party scripts (Paystack, analytics, push), so its content security policy can be tight.
- **Staff-only by construction:** no public pages, no sign-up, no indexing, and a login page that looks different from the player one (harder to phish).
- **Room for more:** an extra step for admins (app-based two-factor sign-in, if Supabase's free plan supports it; to confirm), shorter sessions, separate rate limits, a log stream that is only staff traffic.

**What it costs:** push notifications and the offline cache are tied to an address, so staff re-enable push once on the new host; a one-time redirect period; one more thing to configure on the host.

**What Rex would do (one step at a time, when we reach that release):** create the subdomain in cPanel, confirm the test page loads over https, add the address to Supabase's redirect list, and sign in once.

## 8. New powers: options, not assumptions

Existing money, login and permission actions (wallet adjustments, withdrawal resolution, account recovery, suspensions, role-based access) **move in with their current rules and are not changed**. Anything below is new, is **off by default**, and needs Rex's explicit yes per item.

| Option | What it would allow | Risk | Default |
|--------|---------------------|------|---------|
| A. Database-size function | Service-role-only read function for the size card | A grants change; read-only, no personal data | Ask; page works without it |
| B. Low-risk typed edits | Mark a cup as test, fix a cup's date or status, add support notes, re-run one named job (never a money job), record a manual database copy; each logged | Wrong date on a public page; guarded (no edit of a cup with paid entries unless completed) | On, one at a time, each approved when built |
| C. Read-only saved lookups | Named, capped, audited queries (for example "paid but not registered") | Low; private columns masked | On |
| D. Read-only SQL box | A SELECT-only query box using a separate read-only database role, one statement, row cap, timeout, every query logged | Can read private columns; needs a new database role, which is a grants change | Off. Rex's decision |
| E. Write SQL box | Free SQL that changes data | Can break money, auth and security rules in one typo | Never recommended |
| F. Change a player's email, password or sessions | Support without the player's help | Account takeover if a staff account is stolen | Off. Rex's decision |
| G. Grant or remove staff roles | Manage moderators in the console | Privilege escalation | Off. Rex's decision; needs two-factor first |
| H. Pay withdrawals through Paystack Transfer | Click to pay instead of paying by hand | Money out of the account by one click | Off. Rex's decision; payouts stay manual |
| I. New refunds or balance changes beyond today's forms | Bulk or faster money fixes | Money | Off. Rex's decision |
| J. Run migrations | none | Unrecoverable on a database with no backups | Not offered; stays in the Supabase dashboard |

## 9. Release plan (small steps; `/admin` keeps working throughout)

Each release is its own pull request, follows the repo routine (staging migration first with project id stated, assertions and advisors, regenerate `types.ts` from staging, full tests, lint, staging build), and gets a doc in `docs/ops` with migrations in order, rollbacks and post-deploy checks. Rex applies production migrations and uploads the build.

1. **Shell and home (no migration).** New header, sidebar and phone bottom tabs around every existing admin page; command-centre home built from the existing notification queue and existing counts; nothing else changes. Old routes all still work. Reversible by a flag.
2. **Search and quick actions (no migration).** Global search over usernames, cups, pages and actions; quick action buttons.
3. **System area, live checks (no migration).** Health board, jobs, services, using the existing heartbeats and `/api/health`.
4. **Staff log, Player 360, support notes (one migration).** `admin_audit_log` (service role only, append-only), Reveal, search by email, phone and payment reference, problem finders.
5. **History, errors, backup reminder (migrations).** Stored checks, redacted error list, manual-copy log, the size function if Rex approved option A.
6. **Fold in Spec 1c and 1a/1b screens.** Today, Calendar, Finance, Templates and Promote shown in their areas; whichever of 1c and this console lands second adjusts the other (nav file and `types.ts` conflicts are expected and small).
7. **Own address.** Host test page, middleware host rule, redirect from `/admin`, Supabase redirect URL, push re-enable.
8. **Typed edits (option B), then anything Rex approves from section 8,** one at a time.

Each release should be usable on its own and worth having: release 1 alone already gives the new home and phone layout.

## 10. Assumptions (defaults written in)

- Rex, the admin, is the main user; moderators (for example Samuel) get a reduced view: no money, no private details, no log, no system detail.
- English only for admin pages; times in Africa/Lagos using existing helpers; no `messages/` changes.
- The existing admin notification queue is the source for the home queue until 1c's Today queue is merged.
- Free-plan limits: 500 MB database; confirm on the Supabase dashboard before thresholds are fixed.
- The prototype's numbers, names and amounts are made up. Colours and the name "Command Centre" are placeholders for Rex's taste.
- Mobile app endpoints, the public site and every player screen are untouched.
- Hosting details in section 7 are unverified until the test page; this spec does not depend on them for releases 1 to 6.

## 11. Decisions made by Rex (2027-01-02, evening)

- **Build order:** operations first (merge Specs 1a, 1b, 1c; then shell, home and division switcher; then roles and audit log; then finance after the free daily backup runs and a restore is tested; then the rest).
- **Staff roles:** six, as proposed: admin, division manager, tournament admin, finance officer, moderator, support. Division scope is optional per assignment.
- **Withdrawals:** a second, different admin must approve at N20,000 and above. Payouts stay manual with a transfer reference or screenshot as proof; Paystack transfers are designed later, as their own reviewed spec.
- **Video evidence:** stays as pasted links for now; uploads with a retention period are designed later.
- **Player ID:** `SX-000123` format, visible to the player and staff only (no new public profile column).
- **Support Centre:** full ticket system, scheduled later in the order.
- **New tables:** audit log, staff assignments and finance ledger may be planned (service role only, staging first, Rex applies production after a database copy).
- **SX gems:** earned, very rare and expensive; all currency including gems can also be bought. Needs its own spec; not in the first phases.
- **Own address:** after the main build, with a throwaway test page on the host first.
- **Backups:** no paid plan; the free daily backup (PR 26) must be running before any finance table ships.
- **Not decided:** the visual system. The next prototype waits for the site-wide design Rex is commissioning.

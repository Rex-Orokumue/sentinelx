# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What is Sentinel X?

Sentinel X is a **mobile esports platform** based in Nigeria. It is NOT a Dream League Soccer website — DLS is just the first game supported. The platform is built to support multiple games (EA FC Mobile, eFootball, PUBG Mobile, Free Fire, COD Mobile, Mortal Kombat) without rebuilding anything. Every system — tournaments, rankings, profiles — must be designed for multi-game from day one.

**Tagline:** "Nigeria's Home of Mobile Esports"
**Mission:** Build the most trusted and exciting mobile esports platform in Africa, where gamers compete, connect, and transact safely.

---

## Tech Stack

- **Framework:** Next.js 14 (App Router), TypeScript
- **Styling:** Tailwind CSS, shadcn/ui
- **Backend/DB:** Supabase (PostgreSQL, Auth, Storage, Realtime)
- **Payments:** Paystack (registration fees + prize withdrawals)
- **Video:** YouTube embed (live streams + replays — no native video hosting)
- **Notifications (v2):** WhatsApp Business API via Termii
- **Deployment:** cPanel (LiteSpeed, Passenger) through the manually run "Build for cPanel" GitHub workflow (`.github/workflows/build-cpanel.yml`)

**Design rule:** Mobile-first always. Users are mobile gamers on phones.

---

## Development Commands

```bash
# Generate Supabase TypeScript types (requires SUPABASE_URL + SUPABASE_ANON_KEY)
npx supabase gen types typescript --project-id <project-id> > lib/supabase/types.ts
```

---

## Four Pillars — Every Feature Maps to One

| Pillar | What it does |
|--------|-------------|
| 🎮 Compete | Tournaments, brackets, matches |
| 📺 Watch | Sentinel X TV — live streams, replays, highlights |
| 🤝 Community | Posts, discussions, announcements |
| 🔒 Trade | Gaming Exchange powered by Zolarux escrow |

---

## Pages / Routes

| Route | Description |
|-------|-------------|
| `/` | Home — hero, live tournament, upcoming events, leaderboard, CTA |
| `/tournaments` | All tournaments — current, upcoming, past |
| `/tournaments/[slug]` | Tournament details — prize pool, format, bracket, registration |
| `/tournaments/[slug]/bracket` | Interactive bracket page |
| `/matches/[id]` | Match Centre — Player A vs B, live stream embed, replay, stats |
| `/tv` | Sentinel X TV — live, highlights, finals, replays |
| `/rankings` | Overall, season, game-specific leaderboards |
| `/players/[username]` | Player profile — stats, achievements, SX Score, match history |
| `/hall-of-fame` | Season champions, MVP, Golden Boot, Best Goal |
| `/exchange` | Gaming Exchange (Zolarux integration) |
| `/community` | Posts, announcements, discussions |
| `/about` | Story, mission, partners, contact |
| `/dashboard` | Player dashboard — fixtures, stats, prize withdrawal, listings |
| `/admin` | Admin dashboard — protected, Admin/Moderator roles only |

---

## Database Schema (Supabase)

Full schema lives in `supabase/migrations/*.sql`; generated types in `lib/supabase/types.ts`.

**Name new migrations with a UTC timestamp prefix, not the next sequential number** —
`20260907143000_add_thing.sql`. Sequential numbers collide whenever two people (or two
agent sessions) are working at once: `078` and `079` were each claimed twice on
2026-09-06, and `080`/`081` twice again the next day. Timestamps cannot collide, and
they match what Supabase records in `supabase_migrations.schema_migrations` — the
remote history stores a timestamp version regardless of what the local file is called,
so timestamped filenames keep local and remote readable as the same thing. Existing
numbered files stay as they are; this applies to new ones.

---

## Tournament Logic — How Grouping Works

Brackets are NEVER generated before registration closes. When admin closes registration, the system auto-calculates groups:

| Players registered | Groups | Players per group | Who advances |
|-------------------|--------|-------------------|--------------|
| ≤ 8 | None — straight knockout | — | All |
| 9–16 | 2 | 4–8 | Top 2 per group |
| 17–32 | 4 | 4–8 | Top 2 per group |
| 33–64 | 8 | 4–8 | Top 2 per group |

Admin can override the group count before publishing, choosing any value that keeps every group between 2 and 8 players (`validGroupCounts()` in `lib/tournaments/draw.ts`) — e.g. 18 players can be split into 6 groups of 3, not just the default 3 or 4. Uneven splits are distributed one-per-group via a snake draft (`snakeDistribute()`), so group sizes never differ by more than 1.

While the bracket is generated but not yet published (`registration_closed`), admin can also manually move an individual player to a different group from the bracket page — the round-robin matches for both the group they left and the one they joined are regenerated. A move is blocked if it would drop a group below 2 players or push one above 8. After groups, it's single elimination knockout.

---

## SX Score System

Every player starts at **700**. Open-ended — no upper cap, floored at 0. (Phase 2 rename + ×10 rescale of the original 0–100 "Sentinel Score" — see `docs/superpowers/specs/2026-08-05-phase2-economy-design.md` §2.)

**Points earned:**
- Complete a match (showed up + finished): +10
- Win with no dispute (bonus, stacks with the above — a win totals 100): +90
- Receive 5-star opponent rating: +20
- Receive 4-star opponent rating: +10

**Points lost:**
- No-show: −100
- Abandoned / rage-quit: −80
- Lost a dispute (false result): −150
- Receive 1–2 star rating: −20
- Admin flag (conduct): −50
- Admin flag (cheating): −200 + suspension

**Tiers displayed on profile** (unchanged concept, thresholds rescaled ×10 — this is `sentinel_tier`, a *different* stat from the new XP-based `membership_tier`, see "Membership / Level System" below):
- ≥900 → 🟢 Elite
- 750–899 → 🔵 Trusted
- 600–749 → 🟡 Developing
- <600 → 🔴 At Risk

Every score change must be logged in `sx_score_events`.

---

## Match Result Verification Flow

1. Match is played
2. Winner submits screenshot + screen recording via Player Dashboard
3. Admin reviews submission in Admin Dashboard
4. Admin confirms or disputes result
5. Bracket / group table updates only after admin confirms
6. If disputed: admin reviews both players' recordings → rules → SX Scores update accordingly

---

## Authentication

- Email + password via Supabase Auth. All auth mutations are **Server Actions** in `lib/auth/actions.ts` (login, signup, requestReset, resetPassword, signOut); validation uses shared `zod` schemas in `lib/auth/schema.ts`.
- Signup is a multi-step wizard; the username is passed as signup metadata and written into `profiles` by the `handle_new_user()` trigger (`raw_user_meta_data->>'username'` → `username` + `display_name`). Uniqueness is enforced by the DB `UNIQUE` constraint; a collision surfaces as Postgres `23505`, which the signup action maps to a friendly "username taken" message.
- **Email links use the `token_hash` + `verifyOtp` flow, NOT `exchangeCodeForSession`.** The route `app/auth/confirm/route.ts` reads `token_hash` + `type` from the query string and calls `supabase.auth.verifyOtp(...)`, which establishes the session via cookies entirely server-side. Do NOT reintroduce a `?code=`/`exchangeCodeForSession` callback — the verify/implicit flow returns tokens in the URL fragment, which a server route cannot read, and it breaks the password-reset flow.
- After verification, `resolveCallbackRedirect({ type, next })` decides the destination: `type=recovery` → `/reset-password`; `type=email_change` → `/dashboard/settings?email=changed`; otherwise the `next` param (default `/dashboard`).
- The Supabase **email templates** (Confirm signup, Reset password, Change Email Address) must point at `{{ .SiteURL }}/auth/confirm` with `token_hash={{ .TokenHash }}&type={{ .Type }}&next=…`. This is dashboard configuration, not code. The `{{ .SiteURL }}` prefix is required — a relative `href` cannot be resolved by an email client, and the stock `{{ .ConfirmationURL }}` is the fragment-based flow that breaks here.
- **Changing an email address** (`changeEmail()` in `lib/auth/actions.ts`) requires the current password, re-checked by `verifyPassword()` in `lib/auth/reauth.ts` through a `persistSession: false` client so the live session's cookies aren't rotated mid-request. Supabase's **"Secure email change" is deliberately OFF**: one link goes to the *new* address only, because the usual reason to change an address is that the old one is unreachable — the password is what replaces the old inbox as proof of ownership. Google-only accounts (no `email` identity) are told to set a password first via the existing reset flow, whose link lands in the *current* inbox. New addresses are checked against `banned_identifiers`, the same blocklist signup enforces. Nothing changes until the link is opened; until then Supabase holds the address in `user.new_email`.
- `middleware.ts` refreshes the session on every request and guards `/dashboard` + `/admin` (redirect to `/login?next=…`); authenticated users are bounced away from `/login` and `/signup`.

## Payments — Paystack

- Registration fee: **₦500** per tournament
- Player pays at registration via Paystack inline/popup
- Store `paystack_reference` on `tournament_registrations`
- Verify payment via Paystack webhook before confirming registration
- Prize withdrawal: player requests from Dashboard → Paystack Transfer API → bank account
- KYC required before first withdrawal — **BVN identification is currently disabled** (most players are minors without a BVN, and Paystack's identification API has no NIN alternative). Verification is synchronous and payout-account-only: a Paystack-resolved bank account is enough to mark a player verified. Withdrawals are paid out manually by admin regardless, so this doesn't remove the check that actually matters. A guardian/NIN-based redesign is a known future need — see `lib/kyc/actions.ts` for what's disabled vs. what remains.

---

## Live Streaming

- Players stream to **Sentinel X YouTube channel** via YouTube Go Live or Streamlabs Mobile
- Admin pastes the YouTube URL into the match page in Admin Dashboard
- Frontend embeds it as `<iframe>` on the Match Centre page
- No native streaming infrastructure needed

---

## WhatsApp Integration

**v1.0 — Share buttons only (zero infrastructure):**
- "Share on WhatsApp" button on: tournament pages, match win, bracket updates
- Uses `https://wa.me/?text=` prefilled message with page URL
- "Join our WhatsApp Community" link pinned in site header

**v2.0 — Automated notifications via Termii:**
- Registration confirmation
- Fixture reminders (1 hour before match)
- Result confirmed
- Prize credited

---

## Admin Dashboard — What Samuel Can Do

- Create / edit / delete tournaments
- Close registration and generate brackets
- Assign matches to time slots
- Add YouTube stream URL to match pages
- Review and confirm match results
- Flag players (conduct / cheating)
- Approve / remove Gaming Exchange listings
- Manage disputes
- View all financials

**Roles:** `admin` (full access) | `moderator` (no financial actions, no player bans)

---

## SEO Rules

- All tournament, match, and player pages use Next.js `generateMetadata()`
- Open Graph tags on every page (for WhatsApp link previews)
- Tournament result pages stay live permanently after tournaments end
- Structured data (JSON-LD) on tournament and player pages

---

## v1.0 Scope — Build This First

These are the only things needed to run the next tournament:

1. Home page
2. Tournament listing page
3. Tournament detail + registration (Paystack)
4. Bracket page (interactive, updates as results confirmed)
5. Match Centre page (with YouTube embed + replay)
6. Leaderboard
7. Hall of Fame
8. Basic Admin Dashboard (Samuel only — tournament management, result verification)
9. Player Dashboard (register, pay, submit results, view fixtures)
10. WhatsApp share buttons on all pages
11. Mobile-first throughout

**Not in v1.0:** Player profiles, SX Score display, Sentinel X TV, Gaming Exchange, notifications, multi-game support.

---

## v2.0 Scope
- Player profiles with full stats and SX Score
- Sentinel X TV page
- Full YouTube streaming workflow
- WhatsApp Business API notifications (Termii)

## v3.0 Scope
- Gaming Exchange (Zolarux escrow integration)
- KYC for prize withdrawals

## v4.0 Scope
- Multi-game support
- Team leagues — schools, universities, state/national championships

---

## Key Rules When Coding

1. Always mobile-first — design for 375px width, scale up
2. Use Supabase Row Level Security (RLS) on every table
3. Never expose admin routes to non-admin users — check role server-side
4. All Paystack payment verification must happen server-side (webhook or API route) — never trust the client
5. Bracket updates only happen after admin confirms a result — never auto-update from player submissions
6. Every SX Score change must write a row to `sx_score_events` — never update the score directly without logging
7. Tournament slug must be URL-safe and unique — used in all public URLs
8. Use Next.js Server Components by default; only use `"use client"` when you need interactivity
9. **Sensitive tables are written only by the service role.** `profiles`, `tournament_registrations`, `withdrawal_requests`, `match_results`, `friendly_matches` and `friendly_match_results` have no INSERT/UPDATE/DELETE grant for `anon`/`authenticated` — use `createAdminClient()` after verifying the caller with `getUser()`. `lib/security/write-paths.test.ts` enforces it.
10. **Profile columns are private by default.** `anon`/`authenticated` can SELECT only the allow-listed columns in `20260918200000_lock_down_profiles_and_write_paths.sql`. Private: `phone, whatsapp_number, notification_prefs, referred_by, deletion_requested_at` — read them with the service role for the caller's own row, or for staff/counterpart flows after an explicit authorisation check. Adding a public column needs `GRANT SELECT (col)`. Never `select('*')` on `profiles`.
11. **Mobile API endpoints live under `/api/mobile/v1` and are defined with `defineEndpoint()`** (`lib/mobile-api/define-endpoint.ts`) — bearer auth, `{data}`/`{error}` envelope, min-app-version gate, and OpenAPI metadata come for free. Never write a route handler under `app/api/mobile/v1/**` by hand. Conventions and how to add an endpoint: `docs/superpowers/specs/2026-09-18-mobile-api-v1-conventions.md`. After adding/changing an endpoint, run `npm run openapi` and commit `openapi/mobile-v1.json` — the Flutter mobile repo (`sentinelx_mobile`) builds against that contract.
12. **Money/score/state-creating mobile POSTs require `idempotent: true`** on their `defineEndpoint()` call, backed by `api_idempotency_keys` and `runIdempotent()` (`lib/mobile-api/idempotency.ts`) — Stripe-style claim/fill/reclaim, same key always replays the same stored response (success or error). Full design and the generation-gated race fix: `docs/superpowers/specs/2026-09-22-mobile-phase2a-tournaments-registration-design.md` §4. Don't reimplement this per-endpoint — every future money-creating write (deposit, withdraw, escrow, wager, stake, submit result) reuses the same primitive.

## Mobile Phase 6d referrals

`GET /api/mobile/v1/me/referrals` is a signed-in, read-only view of the same referral overview as `/dashboard/referrals`. `lib/referrals/overview.ts` scopes each service-role player query to the authenticated user ID; the endpoint never accepts another player ID and never settles or awards coins. Conversion and rewards remain in `lib/referrals/credit.ts` / `actions.ts` after a paid, non-waived entry. The share code is the player's current username, so a username change invalidates earlier links. The Android install-referrer reader is app-side only; the public web signup link remains the usable path until a Play listing exists.

# The face and growth loops — design

**Date:** 2026-12-29
**Status:** draft for review (nothing built)
**Part of:** rebuild plan, Phase 2. Depends on Spec 0 (events and the growth dashboard prove it works); Specs 1a–1c make what players see on these pages true (agreed times, deadlines, waitlist, payout promise). Spec 3 (hosts) and Spec 4 (sponsors) reuse the cup page and design kit.

---

## 1. The problem

The user's own verdict: the current product doesn't communicate "the biggest mobile esports platform in Africa". It feels small, Nigeria-only, not alive, and not clearly trustworthy. Verified in the repo:

1. **The homepage leads with small, static totals.** `components/home/Hero.tsx` counts up `playerCount`, `tournamentCount` and `prizesPaidOut` (204 players, 11–12 cups, ₦24,000+): honest, but small numbers read as small. The H1 is "Nigeria's Home of Mobile Esports" with a badge "🇳🇬 Nigeria's #1 Mobile Esports Platform" — a claim, not proof, and not the search phrase people use ("mobile esports tournaments Nigeria").
2. **Nothing on the page shows life.** `app/[locale]/page.tsx` renders a featured cup strip, upcoming cups, a top-players teaser, a hall-of-fame teaser and FAQs, but no live feed: no matches in play, no results just confirmed, no winners, no countdown to the next cup.
3. **The cup page hides its crowd.** `app/[locale]/(public)/tournaments/[slug]/page.tsx` counts paid entries with the service role because `tournament_registrations` is own-row/staff only; visitors never see who has joined, which is the strongest "join me" signal.
4. **Sharing exists but doesn't recruit.** There is a match-result card (`app/api/matches/[id]/card`, `components/match/ShareCardButton.tsx`, `lib/og/match-card.tsx`) and a referral program (`?ref=<username>` captured into `raw_user_meta_data->>'ref'` and consumed by `handle_new_user`, `019_referral_program.sql`/`063_referral_coin_economy.sql`), but shared cards don't carry the sharer's referral link, there is no "I'm in" card, and nothing records which source a player came from.
5. **The data we need isn't collected.** Onboarding (`components/onboarding/OnboardingProfileForm.tsx`) asks for country, WhatsApp, game interests and WhatsApp-updates consent. There is no age band (needed for safety and sponsor data) and no campus/school field (needed for the campus wedge).
6. **Search sees one generic page.** There is a `/games` listing but no page per game, so "DLS tournaments Nigeria" or "EA FC Mobile tournament Nigeria" has nothing to rank. The homepage description helper and JSON-LD exist (`lib/seo/*`), and sitemaps are per-locale.
7. **Mobile-first, low-end phones, cPanel:** the production build can't rely on Vercel's image optimizer; images need to be small by construction. The plan sets a ~300 KB first-load budget for the homepage.

## 2. Goals

- A first-time visitor on a mid-range Android, arriving from a WhatsApp link, understands in five seconds: *real tournaments run every week, results are verified, winners get paid, people like me are in it*.
- The site looks and feels like an Africa-wide platform without lying about size: weekly activity, countries actually playing, live matches, recent winners.
- Every share (cup, "I'm in", result, win) carries the sharer's referral link and a source tag, and we can tell which sources produce players who enter a cup.
- New players give us age band and (optionally) campus; legacy players are nudged, not blocked.
- Each game has a crawlable landing page; the homepage H1 targets the real search phrase.
- Weekly clips become a repeatable content habit with one admin hour a week.

## 3. Non-goals

- A rewrite or new framework: same Next.js stack, rebuilt route by route (strangler) behind a staff-preview flag, with the engine untouched.
- Player dashboard/Today redesign beyond what Specs 1a–1b need (a later "Today" polish can follow; this spec delivers the shell components it will use).
- Sponsor page, media kit, public sponsor placements (Spec 4); host pages (Spec 3); Exchange/Wallet screens beyond token/restyle fixes.
- Multi-currency or non-Nigerian payment methods (Phase 4); the site still shows ₦ in this spec, but components go through `formatNaira()` only so Phase 4 can swap one function.
- Real-money claims we can't prove: no "#1" badge until the numbers support it.

## 4. Design

### A. Design kit (first, small, reusable)

Keep the identity: black/near-black background, violet `#7C3AED` primary (`tailwind.config.ts`), the SX shield and the "Sentinel" mascot, Rajdhani display + Geist body (the fonts already loaded). Modernise the layout, not the brand:

- **Tokens** consolidated in `tailwind.config.ts`/`globals.css` (surface levels, borders, one accent, success/warn/danger, a gold for prizes), documented in `docs/ops/design-kit.md`.
- **Components** (`components/ui/` alongside the existing `button`, `input`, `label`): `Card`, `StatusChip` (open / live / full / closed / won), `Countdown`, `AvatarStack`, `StatTile`, `LiveRow`, `SectionHeader`, `Skeleton`, `EmptyState` (the existing shared one is wrapped), `ShareSheetButton`. All server-renderable by default; only `Countdown` and share buttons are client components.
- **Rules:** one primary action per screen; ≥ 44 px tap targets; no heavy hero video; images ≤ 60 KB each, pre-compressed (WebP) in the repo since the Next image optimiser is off on cPanel; motion limited to the live strip and count transitions, disabled under `prefers-reduced-motion`.
- A **preview flag** (`?preview=1` for staff, or a `NEXT_PUBLIC_NEW_FACE` env switch used only in staging) lets new routes ship dark and be compared against the old ones.

### B. Visitor homepage

Top to bottom (each block independently shippable):

1. **Hero:** H1 **"Mobile esports tournaments in Nigeria and Africa"**; brand tagline **"Prove it. Get paid."**; sub-line "Play DLS, FC Mobile and Free Fire leagues. Verified results. Bank payouts within 24 hours of your withdrawal request." (wording must match what Spec 1c lets us promise). Two buttons: **Join the next cup** (links to the cup page of the soonest open cup, or `/tournaments`) and **See how it works** (anchor). Remove the "#1" badge; replace with a truthful chip such as "This week: 5 cups open".
2. **Live strip** (new, server-rendered, revalidated every 60 s): matches live now, results confirmed in the last 24 h, the last three confirmed winners ("Dayo won FC Mobile League 3"), "prize paid 2h ago" items (only for payouts the winner agreed to show, see §E), and the next kick-off countdown. Backed by one small read-only function, `getLiveActivity()`, over `matches`, `tournaments` and `wallet_transactions`/prize records through the admin client, returning **only public fields** (username, display name, game, cup title, time).
3. **This week's numbers** replacing cumulative totals: players active this week (Spec 0's strict definition), matches played this week, cups open now, prizes paid this month. Totals appear only below the fold.
4. **Open cups** (existing `TournamentCard` list restyled) with spots left and the joined-avatars stack.
5. **Countries playing:** flags and counts for countries with ≥ 3 players (from `profiles.country`, aggregated; no individual data), so "Africa" is shown honestly as it grows.
6. **How it works** in three steps, **Trust** (verified results, 24-hour payout rule, rules link), **Top players** (existing leaderboard teaser), **This week's clip** (§H), **FAQ** (existing `HOMEPAGE_FAQS` with JSON-LD retained and extended).
7. Existing promo banner and final CTA kept.

SEO: `generateMetadata` title "Mobile Esports Tournaments in Nigeria & Africa | DLS, FC Mobile, Free Fire | Sentinel X"; description from the existing `homepageDescription()` extended; Open Graph image unchanged.

### C. Cup page

On `/tournaments/[slug]` (the page WhatsApp links land on):

- Header: cup name, game, **status chip**, prize (with funder if sponsored), fee, spots left, **countdown** to registration close / first fixture, and the **Join** button (sticky at the bottom on mobile).
- **Who's in** (new): an avatar stack plus a list of usernames/avatars of paid, active entrants. Source: a new server function `getPublicEntrants(tournamentId)` using the admin client and returning **only `username`, `display_name`, avatar and join order** (no WhatsApp, real name, country, age, payment details), capped at the first 60 with "+N more". Decided with the user: public to anyone.
- **Waitlist block** when full (Spec 1b): "Cup full — join the waitlist (position #3)".
- 3-line "How it works" and a rules summary (existing rules text collapsed), the bracket/table (existing), and a **Share** row: WhatsApp link share (existing pattern), **"I'm in" card** (§F) after registering, copy-link.
- WhatsApp link preview: the existing per-cup `opengraph-image` route is kept, restyled with prize and spots left.
- Events (Spec 0): `cup_page_view` with `src`, `join_click`.

### D. Sign-up and onboarding shell

Keep every step (the data matters). Changes:

- **Preserve intent:** the cup the visitor came from travels as `next` through sign-up, email confirmation and onboarding (the `resolveCallbackRedirect()` / onboarding `next` handling already exists; extend and test it) so a new player lands back on the cup, not the dashboard.
- **Progress honesty:** a consistent "Step 1 of 3 / 2 of 3 / 3 of 3" through username → account → confirm email → profile, with one sentence on why each step asks what it asks.
- **Email friction:** a clear "check your inbox" screen with a resend button (rate-limited by the existing mechanism) and an "Use Google instead" option; the existing `GoogleSignInButton` stays first-class.
- **Profile step additions** (see §E): required age band; optional campus.
- Measurement through Spec 0's `signup_start`/`signup_step` events.

### E. New profile data: age band and campus

- **Columns on `profiles`** (private by default, per CLAUDE.md rule 10 — not added to the public allow-list): `age_band text CHECK (age_band IN ('under_16','16_17','18_plus'))`, `campus text` (≤ 80 chars, trimmed), `show_campus boolean NOT NULL DEFAULT false`, `signup_source text` (≤ 40 chars, from the `src` tag), `signup_source_at`.
- **New sign-ups:** age band is **required** on the profile step; campus optional with suggestions (from a small seeded list of the most common universities and polytechnics the team supplies, plus free text; normalised by lowercase+trim for aggregation). Campus is **not shown publicly** unless the player ticks "Show my campus on my profile".
- **Legacy accounts (~143 without a completed profile and the rest without an age band):** **not blocked**. The dashboard shows a dismissible card ("Add your age band so we can keep you safe — takes 5 seconds") and, separately, the existing onboarding gate keeps handling incomplete profiles as today. A hard requirement for everyone is deferred until the legal review answers the minors questions.
- **Guardian notice:** selecting `under_16` shows a short, plain guardian-consent notice (text supplied by the lawyer later; placeholder copy now) and sets a flag the Match Room's `canShowOpponentNumber()` (Spec 1a) can read to hide WhatsApp numbers; the default behavior stays as decided (numbers visible) until the lawyer says otherwise.
- Reads/writes go through server code with the service role after `getUser()`; never `select('*')` on `profiles`.

### F. Share cards and the referral loop

- **New cards** built with the existing OG machinery (`lib/og/template.tsx`, `match-card.tsx`): **"I'm in"** (after a paid or free registration: cup name, game, date, "Join me" and the sharer's username), **Result/Win** (extend the existing match card with the winner's cup and prize if any and the sharer's link), and **Challenge** (a link-only card: "Beat me on Sentinel X"). Two sizes per card: 1:1 (feed) and 9:16 (WhatsApp Status/Stories). Rendered on demand by `app/api/cards/[type]/route.tsx` with short caching; no personal data beyond username, display name and cup.
- **Every shared link** is `{SITE_URL}/{path}?ref={username}&src={card_type}` (the existing `ref` field feeds the referral program; `src` is new, allow-listed to `i_am_in | result | win | challenge | banner | wa | campus`).
- **Attribution:** `src` is captured by the signup flow into `raw_user_meta_data` next to `ref`, and `handle_new_user()` copies it into `profiles.signup_source` (one migration touching the trigger function; the trigger is security-sensitive, so the change is the smallest possible: read one more metadata key, validate against the allow-list, default null). Spec 0's `card_link_visit` event fires when a page loads with `src` in the URL.
- **ShareSheetButton** uses the Web Share API with the file when available (as `ShareCardButton` already does), falling back to download, and always offers "Share on WhatsApp" with a prefilled message.
- **Rewards:** unchanged. The existing referral economy already converts a referral on the referred player's first paid, non-waived entry (`lib/referrals/credit.ts`); this spec adds only the link tagging.

### G. Campus wedge

- A **`/join`** landing page that accepts `?src=banner&campus=<slug>` (what the printed banner's QR points to): one screen "Join {campus} on Sentinel X — weekly cups, real prizes" with the top open cup and a Join button; the campus value is carried into sign-up and pre-fills the optional field. QR codes are generated offline by the team (documented in `docs/ops/campus-banner.md` with a how-to and an A3 layout checklist).
- **Campus leaderboard:** `/rankings?campus=<slug>` shows players who opted to show their campus, plus an aggregate "campus table" (total wins, entrants) on `/rankings/campuses` for campuses with ≥ 5 opted-in players. No individual data from players who didn't opt in.
- Student ambassadors need no new software: they use their existing referral link and `src=campus`.

### H. Clips

- **`clip_submissions`** (`id`, `submitted_by`, `url`, `platform` (`youtube|tiktok|instagram`), `match_id` nullable, `status` (`pending|approved|rejected`), `featured_week date`, `created_at`, `reviewed_by`). Players submit a link from their profile or a result page; URL validated server-side against the three platforms (reusing the YouTube helper `lib/matches/youtube.ts`).
- Admin queue item "Clips to review" (Spec 1c's Today list) and a **Feature this week** toggle; the homepage shows the featured clip (YouTube embed lazy-loaded behind a poster so it costs no first-load bytes) and `/tv` lists approved clips.
- The weekly clip *edit* is made outside the platform by one admin (about an hour a week), posted to YouTube/TikTok; the platform only stores and surfaces the links.

### I. SEO landing pages per game

- **`/games/[slug]`** for each active game: H1 "{Game} tournaments in Nigeria", a 150-word intro written by the team, **open and upcoming cups** for that game, **how to enter**, **rules summary**, **recent winners**, an FAQ with JSON-LD (`FAQPage` + `SportsEvent` for each open cup where valid), and a "Join the next {game} cup" CTA. Per-locale metadata via `buildMetadata()`; entries added to `staticSitemapEntries()`/the dynamic sitemap; `llms.txt` updated.
- Copy lives in the database (`games.seo_intro`, `games.seo_faq jsonb`, new nullable columns) so the team can edit it without a deploy.
- Result pages (`/tournaments/[slug]` after the cup ends, `/matches/[id]`) stay live permanently (existing rule); internal links from game pages to past cups strengthen them.

## 5. Security, privacy and compatibility

- Public data functions (`getLiveActivity`, `getPublicEntrants`, countries, campus aggregates) return **only an allow-listed shape** and are covered by tests that assert no private column appears (WhatsApp, phone, age band, campus unless opted in, payment info).
- New `profiles` columns are not added to the public SELECT allow-list; reads of them go through service-role server code. `lib/security/write-paths.test.ts` stays green; a test asserts the new columns are in the private list.
- The `handle_new_user()` change is minimal and migration-tested on staging with a normal signup, a Google signup, a signup with and without `ref`/`src`, and a hostile `src` value.
- Cards are generated server-side from DB data only; query parameters select a card by id and never render user-supplied text beyond the stored username/display name.
- Under-16 handling is **configuration**, not enforcement, until legal input arrives.
- Mobile app: no mobile endpoint changes are required; if age band/campus/signup source appear in mobile profile payloads later, that is an additive change with `npm run openapi`.

## 6. Testing

- Unit: live-activity assembly and privacy shape; entrants function privacy shape and ordering/cap; weekly metrics; `src` allow-list and URL builder; `next` preservation through sign-up and confirmation; age-band validation and guardian-flag derivation; campus normalisation and opt-in rules; clip URL validation per platform; game-page data and JSON-LD validity (schema checks); card route parameter validation.
- SQL (staging): `handle_new_user()` variants; `profiles` privacy grants unchanged for new columns; `clip_submissions` RLS (submitter reads own; staff all; public approved-only through the server function).
- Component tests for the new kit pieces and each homepage block's empty/loading/error states.
- Manual: 375 px review on a throwaway account; throttled-3G page weight check (homepage first-load ≤ ~300 KB target, recorded in the PR); WhatsApp link preview check on a real phone; Lighthouse mobile pass.
- `npx vitest run`, `npm run lint`, `npm run build`; `npm run openapi` only if a mobile file changes.

## 7. Rollout (three releases, each shippable alone)

- **2a — Face:** design kit, new homepage blocks (hero copy, live strip, weekly numbers, countries), cup page with who's-in, sign-up/`next` preservation. Ship behind the staff preview flag, compare with Spec 0 funnel numbers for a week, then switch on.
- **2b — Data and loops:** profile fields (age band, campus, signup source), migration + trigger change, share cards, `src` tagging, dashboard card for legacy players.
- **2c — Reach:** `/join` + campus pages, per-game SEO pages, clips, sitemap/llms.txt updates.
- Each release: migration to staging then production (by the user), then a read of Spec 0's dashboard (sign-ups per week, entry within 7 days, sign-ups by source) before the next.

## 8. Risks

- **Copy claims:** "payouts within 24 hours" must stay true; the hero line references the request-to-bank clock decided in Spec 1c.
- **Privacy exposure** through the new public lists is the main risk; mitigated by allow-listed shapes and tests, and by never selecting from `profiles` with `*`.
- **Page weight creep** from the live strip and avatars; mitigated by the budget check in the release checklist and lazy loading.
- **Age band friction:** one more required field for new sign-ups could lower completion; measure the profile-step completion rate in Spec 0 and revisit.
- **Trigger change** in `handle_new_user()` is high-impact (it runs on every sign-up); the migration is minimal and rehearsed on staging, and a rollback script is included in the plan.

## 9. Measures (Spec 0 dashboard)

Sign-ups per week and by `signup_source`; visitors → sign-ups on cup pages; entry within 7 days; share clicks and `card_link_visit` per card type; profile-step completion rate; homepage first-load weight; organic landings on game pages (from search console, tracked by the user).

## 10. Open questions

1. **Homepage numbers:** show "this week" activity only, or also keep one cumulative line ("204 players · 12 cups · ₦24,000+ paid") for credibility?
2. **Winner visibility:** may "prize paid" items name the winner by username without asking (like the leaderboard does), or only with a per-win consent tick?
3. **Campus suggestion list:** which universities/polytechnics should be pre-seeded (your members' schools first)?
4. **Game page copy:** who writes the 150-word intro and FAQ for DLS, FC Mobile and Free Fire (draft by Claude, reviewed by your game admins)?
5. **Under-16 default:** keep showing WhatsApp numbers until the lawyer answers, or hide them for under-16s from day one?

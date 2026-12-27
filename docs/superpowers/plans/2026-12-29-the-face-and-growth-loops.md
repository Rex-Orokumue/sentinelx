# The Face and Growth Loops Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Spec:** `docs/superpowers/specs/2026-12-29-the-face-and-growth-loops-design.md` (read it first). **Prerequisites:** Spec 0 built (events, growth dashboard, `PLATFORM_TIMEZONE`, `docs/ops/`). Specs 1a–1c make the pages' claims true; if they are not built, omit the blocks marked "(needs 1b/1c)" and keep the rest.

**Goal:** Rebuild the visitor-facing site (homepage, cup page, sign-up shell) with a small design kit, add age band / campus / signup-source data, share cards that carry referral links, a campus landing, per-game SEO pages and weekly clips — without touching the engine.

**Architecture:** Strangler by route behind a staff preview flag. Public data is exposed only through allow-listed server functions (`getLiveActivity`, `getPublicEntrants`, country and campus aggregates) that use the admin client and return fixed shapes. One migration adds the new `profiles` columns (private by default), `clip_submissions`, game SEO columns and a minimal `handle_new_user()` change. Share cards are rendered by one OG route using the existing template helpers. Three releases: 2a face, 2b data and loops, 2c reach.

**Tech Stack:** Next.js 14 App Router Server Components (client only for countdown/share), Tailwind + shadcn primitives, next-intl (en/fr/pcm), PostgreSQL/Supabase, Zod, Vitest.

**Hard rules:** as in the 1a plan (session branch; worktree check; staging only; timestamped migrations; service-role writes for protected tables; never `select('*')` on `profiles`; unpiped `npx vitest run` + `npm run lint` + `npm run build`; no PR unless asked). The `handle_new_user()` trigger runs on every sign-up: change it minimally, rehearse on staging, keep a rollback script in the repo. **Stop and ask** if a named file/function/column is missing or differently shaped, or a step would touch production data, RLS/grants, auth or money in a way not described here. Pages must stay mobile-first at 375 px; images pre-compressed (≤ 60 KB each; the Next image optimiser is off on cPanel).

---

### Task 0: Preconditions and answers

- [ ] Branch/worktree check; confirm which of Specs 0, 1a–1c are on the branch.
- [ ] Confirm names: `app/[locale]/page.tsx`, `components/home/*` (Hero, LiveTournamentStrip, HowItWorks, FaqSection, PromoBanner, HomeFinalCta), `lib/home/summary.ts`, `app/[locale]/(public)/tournaments/[slug]/page.tsx` and `opengraph-image.tsx`, `components/tournament/{RegistrationPanel,TournamentCard}.tsx`, `components/auth/{SignupWizard,GoogleSignInButton}.tsx`, `lib/auth/redirect.ts` (`resolveCallbackRedirect`), `components/onboarding/OnboardingProfileForm.tsx`, `app/[locale]/(auth)/onboarding/profile/page.tsx`, `lib/onboarding/gate.ts`, `lib/og/{template,match-card,community-post-card}.tsx`, `app/api/matches/[id]/card/route.ts`, `components/match/ShareCardButton.tsx`, `lib/referrals/credit.ts`, `supabase/migrations/019_referral_program.sql` and `063_referral_coin_economy.sql` (current `handle_new_user()`), `lib/seo/{metadata,sitemap-entries,schema/*}`, `app/sitemap.ts`, `public/llms.txt`, `app/[locale]/(public)/games/page.tsx`, `lib/matches/youtube.ts`, `lib/security/write-paths.test.ts`. Stop and ask on any mismatch.
- [ ] Ask the user the five open questions (spec §10) and record the answers in the spec. Defaults if unanswered: cumulative line kept below the fold; winners shown by username only for confirmed prizes; campus list left free-text with suggestions from distinct entered values until the user supplies a seed list; game intros drafted by Claude for user review; WhatsApp numbers stay visible for under-16s pending the lawyer.
- [ ] Capture baselines before changing anything: homepage and cup page first-load weight (record in the PR), a Lighthouse mobile run, and Spec 0's funnel numbers for the previous 4 weeks.

## RELEASE 2a — THE FACE

### Task 1: Design kit

**Files:** Create `components/ui/{card,status-chip,countdown,avatar-stack,stat-tile,live-row,section-header,skeleton}.tsx`, tests, `docs/ops/design-kit.md`; Modify `tailwind.config.ts`, `app/globals.css` (tokens only)

- [ ] Component tests first (render states, a11y roles/labels, reduced-motion respect for `Countdown`, empty/loading variants). Implement server-renderable components; `Countdown` is the only new client component (uses `PLATFORM_TIMEZONE` for labels). Reuse existing `components/shared/{Avatar,EmptyState}`; do not fork them.
- [ ] Consolidate tokens without changing existing ones' values (additive: surface levels, success/warn/danger, gold). Document usage and the image/weight rules in `docs/ops/design-kit.md`. Commit.

### Task 2: Preview flag

**Files:** Create `lib/preview/flag.ts` (+ test); Modify the pages being rebuilt

- [ ] Failing tests first: flag true only for staff sessions with `?preview=1` (server-verified via `getStaffContext()`), or when `NEXT_PUBLIC_NEW_FACE=1` (staging/rollout switch); never trusts a client claim.
- [ ] Implement; each rebuilt route renders the new component tree when the flag is on and the old one otherwise. Commit.

### Task 3: Public data functions

**Files:** Create `lib/public/live-activity.ts`, `lib/public/entrants.ts`, `lib/public/weekly-numbers.ts`, `lib/public/countries.ts` and tests

- [ ] **Privacy tests first** for each function: returned objects contain only the allow-listed keys (assert with exact key lists); no WhatsApp/phone/real name/age band/campus (unless `show_campus`)/payment fields; cap/ordering rules; countries only with ≥ 3 players and no player ids.
- [ ] `getLiveActivity()` (matches live now; results confirmed in the last 24 h; last 3 winners; next kick-off) over `matches`, `tournaments`, `profiles` (explicit column lists) via `createAdminClient()`; `getPublicEntrants(tournamentId)` (paid, active, `username`, `display_name`, avatar, order, cap 60 + total); `getWeeklyNumbers()` (reads Spec 0's weekly-active definition, matches played this week, cups open now, prizes paid this month — read from existing tables/views); `getCountryCounts()`. Cache with `unstable_cache` or route `revalidate = 60` as sibling pages do (read `app/[locale]/page.tsx` and `lib/home/summary.ts` first).
- [ ] The prize-paid items need the winner's agreed visibility per open question 2; implement the default (username, confirmed prizes only). Commit.

### Task 4: Homepage

**Files:** Modify `app/[locale]/page.tsx`; Create `components/home/{HeroV2,LiveStrip,WeeklyNumbers,CountriesStrip,TrustBlock}.tsx` and tests; Modify `components/home/{HowItWorks,FaqSection}.tsx`, `lib/seo/homepage-description.ts` (+ test), `messages/{en,fr,pcm}.json`

- [ ] Failing tests first: hero copy/H1 per spec §4B in all three locales; live strip renders each state (none live, live, winners) and handles empty data without layout shift; weekly numbers render zero gracefully; metadata title/description match spec; homepage structured data still valid (existing FAQ JSON-LD tests).
- [ ] Build the blocks in the order of spec §4B, behind the preview flag; keep `PromoBanner`, `HomeFinalCta`, the FAQ and JSON-LD. Replace count-up cumulative stats with weekly numbers (cumulative line below the fold per Task 0's answer). Remove the "#1" badge.
- [ ] The payout sentence must match Spec 1c's final wording; if 1c isn't built, omit the payout sentence. Check first-load weight and Lighthouse against the Task 0 baselines (budget ~300 KB). Commit.

### Task 5: Cup page

**Files:** Modify `app/[locale]/(public)/tournaments/[slug]/page.tsx`, `opengraph-image.tsx`; Create `components/tournament/{CupHeader,WhosIn,StickyJoin}.tsx` and tests; Modify `components/tournament/RegistrationPanel.tsx` (layout only; keep logic and the Spec 0/1a additions)

- [ ] Failing tests first: who's-in list uses only `getPublicEntrants` (assert the page never queries `tournament_registrations` for names with a user client); empty and full states; waitlist block (needs 1b); countdown label in WAT; share row contains the cup link with `?src=wa`; OG image contains prize and spots-left.
- [ ] Build behind the preview flag; keep `generateMetadata`, JSON-LD (`lib/seo/schema/event.ts`) and the existing registration flow intact. 375 px check on staging. Commit.

### Task 6: Sign-up and onboarding shell

**Files:** Modify `components/auth/SignupWizard.tsx`, `lib/auth/redirect.ts` (+ tests), onboarding pages/forms, auth messages

- [ ] Failing tests first: `next` survives sign-up → email confirmation → username → profile and ends on the cup page; hostile `next` values (absolute URLs, `//host`) are rejected by the existing validator (extend its tests); resend is rate-limited; "Step n of 3" labels; Google path keeps `next`.
- [ ] Implement with the smallest diff to the existing flow; all three steps remain; add why-we-ask sentences (three locales). Commit.

### Task 7: Release 2a verification

- [ ] Unpiped `npx vitest run`, `npm run lint`, `npm run build`. Compare preview vs old pages at 375 px on staging with throwaway accounts. Record first-load weights.
- [ ] Update `ROADMAP.md`; push the session branch; no PR unless asked. Hand the user the switch-on steps: enable `NEXT_PUBLIC_NEW_FACE` after reviewing; watch Spec 0's dashboard a week (visitors → sign-ups, entry within 7 days).

## RELEASE 2b — DATA AND LOOPS

### Task 8: Migration — profile data, clips, game SEO, signup source

**Files:** Create `supabase/migrations/<UTC timestamp>_face_data_and_clips.sql`, `supabase/migrations/rollback/<same>_rollback_handle_new_user.sql` (stored for the user, **not** auto-applied), `supabase/tests/face_data.sql`; Modify `lib/security/write-paths.test.ts`

- [ ] SQL assertions first (staging, `ALL_PASSED_ROLLBACK`): normal sign-up, Google sign-up, sign-up with `ref`, with `ref`+`src`, with hostile `src` (stored null) — every case still creates exactly one profile and the referral row where applicable; new `profiles` columns not selectable by `anon`/`authenticated`; `clip_submissions` RLS (submitter reads own, staff read all, no anon); game SEO columns nullable; `age_band` CHECK works.
- [ ] Migration: `profiles.age_band`, `campus`, `show_campus` (default false), `signup_source`, `signup_source_at` (all private: do **not** add to the public SELECT allow-list from `20260918200000_lock_down_profiles_and_write_paths.sql`); `clip_submissions`; `games.seo_intro text`, `games.seo_faq jsonb`; replace `handle_new_user()` by copying its **current** definition (read the latest migration that defines it) and adding only the validated `src` capture. Add the new private column names to `PRIVATE_PROFILE_COLUMNS` in `write-paths.test.ts`.
- [ ] Apply to staging, run assertions and advisors, keep the rollback script in the repo. Commit.

### Task 9: Profile step, legacy card, signup source

**Files:** Modify `components/onboarding/OnboardingProfileForm.tsx`, the profile onboarding action and schema (find with `grep -rn "gameInterests" lib app`), `lib/auth/schema.ts`/signup action (capture `src`), `components/dashboard/*` (legacy card), settings (edit age band/campus/show_campus); Create `lib/profile/age-band.ts`, `campus.ts` (+ tests), `components/dashboard/CompleteProfileCard.tsx`

- [ ] Failing tests first: age band required for new profile completions; campus normalised and optional; `show_campus` default false; guardian notice appears for `under_16` (placeholder copy); legacy players (no age band) are **not** redirected — only shown the dismissible card; dismissal persists per session/localStorage; `src` allow-list enforced server-side and stored via the trigger path, never trusted from the client beyond the allow-list.
- [ ] Implement with service-role writes after `getUser()` and explicit column lists. Make `canShowOpponentNumber()` (Spec 1a) read `age_band === 'under_16'` through its existing `hideForMinors` input but keep the flag default **false**. Commit.

### Task 10: Share cards and attribution

**Files:** Create `app/api/cards/[type]/route.tsx` (+ test), `lib/og/cards/{i-am-in,win,challenge}.tsx`, `lib/share/links.ts` (+ test), `components/shared/ShareSheetButton.tsx` (+ test); Modify `components/match/ShareCardButton.tsx`, the registration success view, result pages, the dashboard referral panel

- [ ] Failing tests first: link builder always yields `…?ref={username}&src={type}` with only allow-listed `src`; card route validates `type`, size (`1x1|9x16`) and ids, renders only stored names/cup/prize, caches responses, returns 404 for unknown ids without leaking whether an id exists to anonymous callers beyond what the page already exposes; Web Share fallback to download and WhatsApp prefill.
- [ ] Implement the three cards in two sizes with the existing `lib/og` helpers (no custom variable fonts — see the comment in `lib/og/template.tsx`); wire "I'm in" after registration, the win/result card on result pages, and the challenge link on the profile. Fire Spec 0's `share_click` and `card_link_visit` events. Commit.

### Task 11: Release 2b verification

- [ ] Unpiped tests/lint/build; real-phone WhatsApp check that a shared link opens the cup page with the right preview and that sign-up through it records `signup_source`.
- [ ] Confirm the rollback script restores the previous `handle_new_user()` on staging. Update `ROADMAP.md`; push; hand the user the production steps (apply migration after staging passes, run a test sign-up in production immediately after, keep the rollback script at hand).

## RELEASE 2c — REACH

### Task 12: `/join` and campus pages

**Files:** Create `app/[locale]/(public)/join/page.tsx`, `lib/campus/{slug,aggregates}.ts` (+ tests), `app/[locale]/(public)/rankings/campuses/page.tsx`; Modify the rankings page filter; Create `docs/ops/campus-banner.md`

- [ ] Failing tests first: `/join?src=banner&campus=x` renders the soonest open cup, carries `campus` and `src` into sign-up, rejects unknown/hostile values; campus aggregates include only `show_campus = true` players and campuses with ≥ 5 opted-in players; the leaderboard filter never exposes non-opted-in campuses.
- [ ] Implement; write `docs/ops/campus-banner.md` (QR link format, A3 layout checklist, how to read campus results in Spec 0's dashboard). Commit.

### Task 13: Per-game SEO pages

**Files:** Create `app/[locale]/(public)/games/[slug]/page.tsx`, `opengraph-image.tsx`, `lib/games/seo-page.ts` (+ tests), editor fields in the admin games form (`lib/games/admin-actions.ts`, `schema.ts`, the games admin page); Modify `lib/seo/sitemap-entries.ts` (+ test), `app/sitemap.ts`, `public/llms.txt`

- [ ] Failing tests first: unknown/inactive slug → 404; metadata title/description keyword-led per game and locale; JSON-LD (`FAQPage`, `SportsEvent` via `lib/seo/schema/event.ts`) validates; open cups listed; sitemap includes one entry per active game per locale; admin can edit intro/FAQ (admin-only).
- [ ] Implement; seed intro/FAQ text via the admin UI after release (drafts from Claude reviewed by the user). Commit.

### Task 14: Clips

**Files:** Create `lib/clips/{validate,service,actions}.ts` (+ tests), `components/clips/{ClipSubmitForm,FeaturedClip}.tsx`, an admin review page/queue item; Modify the homepage and `/tv`

- [ ] Failing tests first: URL validation per platform (YouTube via `lib/matches/youtube.ts`, TikTok, Instagram); only signed-in players submit; one pending clip per player per match; staff approve/reject/feature; only `approved` clips appear publicly; featured clip lazy-loads behind a poster (no iframe in first-load HTML).
- [ ] Implement; add the "Clips to review" item to Spec 1c's Today queue if present. Commit.

### Task 15: Final verification and release

- [ ] Unpiped `npx vitest run`, `npm run lint`, `npm run build`; `npm run openapi` only if a mobile file changed.
- [ ] Diff review: no `select('*')` on `profiles`; every public data function passes its privacy test; new `profiles` columns private; no user-supplied text rendered on cards; trigger change minimal with a stored rollback.
- [ ] Update `ROADMAP.md` and `public/llms.txt`; push the session branch; no PR unless asked.
- [ ] Hand the user the production steps and the measurement plan: after each release read Spec 0's dashboard for two weeks (sign-ups/week and by source, entry within 7 days, profile-step completion, card visits) before the next release.

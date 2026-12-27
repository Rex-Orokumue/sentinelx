# Community host pilot — design

**Date:** 2026-12-30
**Status:** draft for review (nothing built)
**Part of:** rebuild plan, Phase 3. Depends on Specs 0, 1a–1c (fixtures that run themselves, the Today queue, templates, promo kit, payout timer) and Spec 2 (the cup page and design kit, referral-tagged shares). Spec 4 (sponsors) later funds host cups.

---

## 1. The problem

Distribution is the bottleneck: growth follows announcements, the team is three or four part-time people, and Nigerian gaming already lives in WhatsApp groups run by community admins who already run informal, unverified, sometimes unpaid cups. The plan's bet is to let a small number of **vetted group admins run cups on the platform**: they bring their players; Sentinel X brings the trust (league tables, verified results, held prize money, fast payouts).

Verified in the repo, the platform has no concept of this:

1. **Only two authority levels exist.** `user_roles.role` is `admin | moderator | player` (`supabase/migrations/001_initial_schema.sql`). `requireStaff()`/`requireAdmin()` (`lib/admin/auth.ts`) gate about two dozen server-action sites (tournament, bracket, registrations, matches, no-show, wallet…), and RLS policies use `is_staff()`/`is_admin()` (for example `tournaments_staff_insert`). Anyone who is "staff" can act on **every** cup.
2. **Tournaments have no owner.** `tournaments` has no creator or host column; `createTournament()` inserts through the RLS-bound client after `requireStaff()`.
3. **Registrations are private.** `tournament_registrations` is own-row/staff-only by RLS (`tr_select`), and it holds WhatsApp numbers and payment data — exactly what a third-party host must not freely read.
4. **Money is platform-held, per player.** Entry fees land through Paystack/wallet; prizes are credited to the winner's wallet at the final's confirmation (`lib/matches/verify-actions.ts`); withdrawals are manual (`lib/wallet/admin-actions.ts`). There is **no per-cup ledger** and no concept of money owed to someone other than winners (a host share, a sponsor deposit).
5. **Nothing measures a host.** There is no scorecard, no supervision state, no way to suspend one.

## 2. Goals

- A vetted community admin can **apply**, be **approved**, and **run cups** whose entrants come from their group, with the platform doing the trust-critical parts.
- **A host can never touch money, confirm their own players' results, or change the prize rule.** (Decisions from the plan.)
- New hosts are **supervised for two cups**; clean performance unlocks unsupervised cups within caps. Bad performance can be **suspended**.
- Hosts get a **share of entry fees** (negotiated per host), credited automatically and traceably after a cup is cleanly finished.
- Every host cup uses the same engine as Sentinel X's own cups (no fork), the same templates, promo kit, fixtures, payout timer and measures.
- A public **host directory/profile** gives hosts a reason to join and players a reason to trust them.

## 3. Non-goals

- Hosts holding, collecting or paying out money in any form (entry fees only ever flow through the platform's existing Paystack/wallet paths).
- Hosts as platform staff: no `moderator`/`admin` role, no loosening of RLS or `requireStaff()` — host powers are a **separate, narrower layer** (see §4B).
- Co-hosting, host teams, host-owned domains or branding beyond a name, logo and community link.
- Hosts outside Nigeria, non-naira cups, or host payouts to bank accounts (host share goes to the host's Sentinel X wallet and uses the normal withdrawal flow).
- New game formats; hosts use the formats the engine already supports.
- Automatic result confirmation by hosts or players (stays platform staff / admin-confirmed, per the platform rule).

## 4. Design

### A. Data model (one additive migration)

```sql
CREATE TABLE public.hosts (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id        uuid        NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  slug              text        NOT NULL UNIQUE,                 -- URL-safe, like tournaments
  group_name        text        NOT NULL,
  description       text,
  community_url     text,                                         -- the host's own WhatsApp/Telegram group link
  logo_url          text,
  games             uuid[]      NOT NULL DEFAULT '{}',
  status            text        NOT NULL DEFAULT 'applied'
                      CHECK (status IN ('applied','approved','supervised','trusted','suspended','rejected')),
  share_bps         integer     NOT NULL DEFAULT 1000 CHECK (share_bps BETWEEN 0 AND 3000),  -- host's share of gross entry fees, in basis points
  clean_cups        integer     NOT NULL DEFAULT 0,
  agreement_version text,
  agreement_at      timestamptz,
  reviewed_by       uuid        REFERENCES public.profiles(id),
  reviewed_at       timestamptz,
  review_note       text,
  created_at        timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.host_applications (   -- the evidence the team judged them on
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), host_id uuid NOT NULL REFERENCES public.hosts(id) ON DELETE CASCADE,
  group_size integer, platform text, cups_run_before integer, proof_url text, message text, created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.tournaments
  ADD COLUMN host_id uuid REFERENCES public.hosts(id),
  ADD COLUMN host_share_bps integer,          -- snapshot of the host's rate when the cup is published
  ADD COLUMN supervisor_id uuid REFERENCES public.profiles(id),
  ADD COLUMN supervised boolean NOT NULL DEFAULT false;
CREATE TABLE public.cup_ledger_entries (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id uuid        NOT NULL REFERENCES public.tournaments(id),
  kind          text        NOT NULL CHECK (kind IN
                  ('entry_fee','coin_discount','refund','sponsor_funding','prize_payout','host_share','platform_fee','adjustment')),
  amount        integer     NOT NULL,          -- whole naira; positive = money in to the cup, negative = out
  reference     text        NOT NULL,          -- idempotency key, e.g. host_share:{tournament_id}
  note          text,
  created_by    uuid        REFERENCES public.profiles(id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tournament_id, kind, reference)
);
CREATE TABLE public.host_reviews (        -- post-cup player ratings (1-5), one per player per cup
  tournament_id uuid REFERENCES public.tournaments(id), player_id uuid REFERENCES public.profiles(id),
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5), created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tournament_id, player_id)
);
```

- RLS on everywhere. **Hosts are not staff:** no policy is widened to include them. `hosts` is publicly readable only for `approved|supervised|trusted` rows' public fields via a server function; all writes are service-role Server Actions after a server-side authorization check (CLAUDE.md rule 9 pattern; `write-paths.test.ts` extended). `cup_ledger_entries` is staff-read, service-role-write, **append-only** (no UPDATE/DELETE grants even to the service role in application code; corrections are new `adjustment` rows).
- The `user_roles` table and `is_staff()`/`is_admin()` are **not** changed.
- `share_bps` is capped at 30% (a database CHECK); the default of 1000 (10%) is a starting offer, negotiated per host by staff.

### B. Authorization layer (the important design choice)

A new module `lib/hosts/access.ts` provides the **only** way hosts get power:

- `getHostContext()`: the signed-in user's `hosts` row (or null).
- `requireCupAccess(tournamentId, capability)`: loads the tournament, resolves the caller as **staff** (full access, as today), **or** as the cup's host (`tournaments.host_id` → `hosts.profile_id = user.id`, host not suspended), then checks the **capability** against a fixed matrix (below). Server actions that hosts may use call this instead of `requireStaff()`; every other action keeps `requireStaff()`/`requireAdmin()` untouched, so a host reaching any admin action fails closed.
- The matrix is a plain constant, one file, with a test that fails if any capability is added without a decision:

| Capability | Host (supervised) | Host (trusted) | Staff |
|---|---|---|---|
| Create a **draft** cup from an allowed template | yes | yes | yes |
| Edit draft fields within caps (title, dates, fee ≤ cap, max players ≤ cap) | yes | yes | yes |
| **Publish / open registration** | no (staff publishes) | yes within caps | yes |
| Change **prize pool or prize rule**, sponsor fields | **no** | **no** | yes |
| View entrants (username, avatar, join time, paid yes/no) | yes | yes | yes |
| See entrants' WhatsApp numbers or payment details | **no** (default) | **no** (default) | yes |
| Use promo kit and checklist (Spec 1c) | yes | yes | yes |
| Nudge players about fixtures/deadlines (a message through the platform, not raw numbers) | yes | yes | yes |
| Request an extension / flag a problem to staff | yes | yes | yes |
| **Confirm results, resolve disputes, declare walkovers** | **no** | **no** | yes |
| Touch money (wallet, refunds, payouts, ledger) | **no** | **no** | admin |
| Remove/disqualify a player | no (request to staff) | no (request to staff) | yes |
| Cancel a cup | no (request) | no (request) | yes |

- Caps for trusted hosts (fee ≤ ₦1,000, max players ≤ 64, **prize ≤ 75% of expected fee income and no sponsor money**) live in one constants file; exceeding any needs staff.
- Hosts act through service-role server code **after** `requireCupAccess` passes. They are never given database credentials, RLS grants, or admin UI routes: the host area is its own route group (`/host/**`), and **`/admin/**` stays staff-only** (already enforced in `middleware.ts` and page-level checks).

### C. Lifecycle

1. **Apply** (`/host/apply`, signed-in players): group name, community link, games, group size, cups run before, a proof link (screenshot of a past cup, group invite), and a short message; accepts the **host agreement** (versioned text; legal wording is a lawyer item, placeholder now). Creates `hosts` (`applied`) + `host_applications`.
2. **Review** (admin; a Today item from Spec 1c): approve (becomes `supervised`), reject (with note), request more info. On approval staff set `share_bps`, assign a **supervisor** (a moderator), and optionally a templates allow-list.
3. **Supervised cups (two):** the host creates a draft from an allowed template; **staff publish** it. The supervisor sees the cup on Today; **all results are confirmed by staff** (as always) and the supervisor watches fixtures, no-shows and promo steps. After each cup an admin marks it **clean** or **not clean** with notes; `clean_cups` increments only on clean.
4. **Trusted:** at `clean_cups >= 2` the host becomes `trusted` (an admin confirms the promotion; it is not automatic), can open registration within caps without staff publishing, and no supervisor is assigned. **Results are still confirmed by platform staff** for every host cup (decision); trust changes who publishes, not who confirms.
5. **Suspended:** an admin can suspend at any time (with a reason). Existing cups continue run by staff (the platform owns players' money and results); the host loses their host dashboard actions, public profile and ability to create cups. Reinstatement is an admin action.

**"Clean cup" definition** (a checklist an admin ticks, shown with the data): finished within the planned window (≤ 1 day overrun); ≥ 80% of fixtures played (not walkover); no unresolved dispute or report against the host; all payouts on time (Spec 1c timer); promo steps ≥ 80% on time; average player rating ≥ 4.0 where ≥ 5 ratings exist.

### D. Money: per-cup ledger, host share, escrow

- **Entry fees** keep flowing exactly as today (Paystack/wallet to the platform); a service-role writer appends an `entry_fee` ledger row per paid registration (and `coin_discount`, `refund` rows for refunds/releases) so the ledger always equals the registrations. A backfill is **not** done for old cups; the ledger starts for host cups and for any cup created after release.
- **Prizes:** the existing winner-wallet credits stay; the ledger records them as `prize_payout` rows (read from the same place the credit is made, idempotent by wallet reference). No change to how prizes are computed or credited.
- **Sponsor funding (escrow):** when staff record that a sponsor deposit has been **received** (outside the platform, e.g. a bank transfer), they add a `sponsor_funding` row and may then raise the prize pool above the fee rule (`sponsor_amount` from Spec 1c). A sponsored cup cannot be published unless `sponsor_funding` ≥ `sponsor_amount` (check in the publish path). The host sees only that the cup is "sponsored", not the figures.
- **Host share:** `share_bps` is **snapshotted onto the cup at publish** (`tournaments.host_share_bps`) so later renegotiation doesn't change a running cup. Gross entry fees `G` = sum of `entry_fee` rows; the host share is `floor(G × host_share_bps / 10000)`, **credited to the host's wallet** (naira, the existing `creditWallet()`, reference `host_share:{tournament_id}`, ledger row `host_share`) when **all** hold: the cup is `completed`; no open dispute or report; **48 hours** have passed since the final was confirmed; refunds are settled. A job in the existing Spec 1c cron family runs this daily, idempotently. A cancelled cup pays no share and refunds as today.
- **Platform fee:** the platform's keep is what remains of `G` after prizes and the host share (`platform_fee` is recorded as a computed ledger row at settlement, not moved anywhere). The sample split the team discussed (70% prizes, 15% host, 15% platform) is a *default offer*, not code: the prize rule check from Spec 1c continues to warn above 75% and the host share is capped at 30% in the schema.
- Admin-only **cup ledger view** (extends Spec 1c's finance page) showing every entry and the running balance.

### E. Running a cup (host dashboard `/host`)

- **My cups:** state, entries and fill, next deadline, what needs doing (reusing Spec 1c's checklist/promo kit and Spec 1b's confirm-to-play/waitlist screens in read-only form).
- **Nudge:** a button per fixture or round that sends the existing in-app/push reminder through the platform (never exposing numbers), rate-limited per fixture.
- **Flag to staff:** structured requests (extend deadline, remove a player, cancel) land as Today items for staff.
- **Earnings:** the host share per completed cup, status (pending/credited), link to their wallet.
- **Scorecard:** cups run, average fill, fixtures-on-time %, disputes per cup, payout timeliness, average rating, clean cups.

### F. Public pages and the cup page

- **`/hosts`** directory (approved/supervised/trusted hosts only): cards with logo, group name, games, cups run, a trust badge ("Supervised" / "Trusted"), average rating. **`/hosts/[slug]`**: description, community link (a "Join their WhatsApp group" button — their own link), upcoming and past cups, scorecard highlights. Indexable, with `generateMetadata`, JSON-LD (`Organization`), sitemap entries.
- **Cup page:** "Hosted by {group name}" badge linking to their profile (the slot reserved in Spec 2's cup header). WhatsApp share text mentions the host.
- **Post-cup rating:** after a host cup completes, each entrant gets one notification to rate the host (1–5 taps); one row per player per cup; aggregated only (no individual ratings shown).

### G. Notifications and events

New notification types (three locales): `host_application_received` (staff), `host_approved`/`host_rejected`/`host_suspended` (host), `host_cup_published`, `host_share_credited`, `rate_your_host` (players). Spec 0 events: `host_apply_start`, `host_apply_submit`, `cup_page_view` already carries host via props (`host_slug` added to the allow-list).

## 5. Security, privacy and compatibility

- **Never** reuse `requireStaff()` for hosts; hosts must not be able to reach any existing admin server action. A **regression test** enumerates every server action file under `lib/**/admin-actions.ts`, `lib/matches/*actions.ts` and `lib/wallet/admin-actions.ts`, and asserts that a host-only session is rejected by each (using the same mocking pattern as the existing admin action tests).
- RLS: new tables RLS-on; hosts' public data only through allow-listed server functions; `cup_ledger_entries` append-only; no new grants to `anon`/`authenticated` for writes.
- Hosts never see WhatsApp numbers, payment data, real names, countries or age bands of entrants (open question 2 asks whether to relax this for group coordination; default is no).
- Money touched: host share credit (idempotent by reference), ledger rows. Everything reuses `creditWallet()` and existing refund paths; AGENTS.md stop-and-ask applies to every step in the plan.
- The host agreement and any claim about "verified" or "protected" hosts need the lawyer (plan §8). Placeholder copy is marked as such in the UI and the plan.
- Mobile: no changes in this spec; a host's cup appears as any cup. If a `host` object is later added to mobile cup payloads, it is additive with `npm run openapi`.

## 6. Testing

- Unit: capability matrix (every capability × role × host status, including suspended and not-the-cup's-host); caps validation; share computation (rounding, cap, zero entries, refunds); settlement eligibility (completed, no open disputes/reports, 48 h, refunds settled); clean-cup checklist evaluation; scorecard maths; slug rules; host-application validation; rating uniqueness.
- Service tests with mocked clients: approval → supervised → trusted flow requires admin; suspension blocks host actions immediately; host cannot change prize fields even via crafted form data (server ignores them); host share credit exactly once under retries; cancelled cup pays nothing; sponsored cup cannot publish without funding.
- **Regression sweep:** the admin-action rejection test in §5.
- SQL assertions on staging (`supabase/tests/hosts.sql`): `hosts`/ledger not writable by `anon`/`authenticated`; ledger unique and append-only; `share_bps` CHECK; `tournaments.host_id` FK behaves; RLS on `host_reviews`.
- Rehearsal on staging: apply as a host → approve → supervised cup end-to-end with throwaway players → host share credit after the 48-hour rule (clock faked through a test hook) → scorecard shows.
- `npx vitest run`, `npm run lint`, `npm run build`.

## 7. Rollout (the pilot)

1. Migration to staging, then production by the user. Ship the admin side and the authorization layer first, dark (no host can exist until an admin approves one).
2. Recruit **three** hosts from the founders' existing contacts (open question 3). Agree `share_bps` per host individually and have them accept the agreement.
3. Each host runs **two supervised cups**. A named moderator supervises; the admin rates each cup clean/not clean with notes.
4. Review at the end: pilot success = 3 hosts × 2 clean cups, new players per host cup, host-cup fill rate, admin minutes per host cup, payout timeliness, ratings. Decide whether to open applications publicly.
5. Public `/hosts` pages go live only after at least one host has a clean supervised cup.

## 8. Risks

- **Reputation:** a host cup that goes wrong (unpaid winner, cheating, harassment) lands on Sentinel X. Mitigations: platform holds the money, staff confirm results, supervised start, suspension, and ratings.
- **Admin hours:** hosts add supervision work for a part-time team. Mitigation: only three hosts in the pilot, each cup's work flows through the existing Today queue and fast lanes; measure admin minutes.
- **Authorization bugs** are the highest technical risk (a host reaching an admin action). Mitigation: capability matrix as one constant, fail-closed default, and the enumerating regression test.
- **Money mistakes** (double host share, wrong split). Mitigation: append-only ledger, idempotent references, staging rehearsal, a daily reconciliation view for admins.
- **Minors:** hosts coordinating players, many of them minors, off-platform. Mitigation: hosts never get numbers by default, the host agreement's conduct clause, and report/suspend paths.
- **Legal:** host share could look like commission/partnership; the agreement and tax treatment are lawyer/accountant items (plan §8 items 7–9).

## 9. Measures

New players attributed to host cups (`ref`/`src` and host tag); entries per host cup and fill rate; fixtures played on time; disputes per host cup; payout speed; ratings; admin minutes per host cup (informal at first); host retention (cups run in the next 30 days).

## 10. Open questions

1. **Default host share:** 10% of gross entry fees as the starting offer (negotiated per host) — right starting point? Cap at 30%?
2. **Entrant numbers:** may hosts see entrants' WhatsApp numbers (it helps coordination but exposes minors), or only usernames with platform-mediated nudges? (Default: usernames only.)
3. **Who are the first three hosts**, and who is the supervising moderator?
4. **Trusted caps:** fee ≤ ₦1,000, max players ≤ 64, prize ≤ 75% of expected fees — right?
5. **Public directory:** show `/hosts` from day one, or only after the first clean cup (as drafted)?
6. **Ratings:** keep anonymous 1–5 ratings after each host cup, or skip until there is volume?

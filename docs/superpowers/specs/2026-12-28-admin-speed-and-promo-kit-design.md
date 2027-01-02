# Admin speed, cup templates, promo kit and payout timer — design

**Date:** 2026-12-28
**Status:** draft for review (nothing built)
**Part of:** rebuild plan, Phase 1, spec 1c of 1a/1b/1c. Depends on Spec 0 (growth dashboard, heartbeats) and Specs 1a/1b (new queue item types).

---

## 1. The problem

The platform is run by three or four part-time people. Every cup needs the same repeated work: set it up, promote it, run rounds, confirm results, pay winners. Today:

1. **The admin home is a list of counters, not a to-do list.** `app/[locale]/admin/page.tsx` shows `StatCard`s fed by `getAdminNotificationQueue()` (`lib/admin/notification-queue.ts`), which returns exchange listings, results needing review, disputes, no-submissions and pending withdrawals, newest first. Nothing says what is overdue, nothing is ranked by urgency, and new work from Specs 1a/1b (walkover proposals, no-show reports) has no place yet.
2. **Setting up a cup is a long form every time.** `components/admin/TournamentForm.tsx` has no templates or clone: weekly cups are re-entered by hand, the prize rule (prizes ≤ ~70–75% of fee income unless a sponsor funds the rest) is only a convention, and the round length/confirmation settings from Specs 1a/1b would add yet more fields.
3. **Promotion is ad hoc.** The current FC Mobile cup has one registration because it was "announced and not promoted properly". The only built-in announcement is a push/in-app `tournament_announced` broadcast (`lib/tournaments/admin-actions.ts`); WhatsApp posts, statuses and group shares are done from memory, and nothing reminds anyone.
4. **The 24-hour payout promise has no timer.** Winners' prizes are credited to the wallet at final confirmation (`lib/matches/verify-actions.ts`); the bank payout is a withdrawal request that an admin resolves by hand (`resolveWalletWithdrawal()` in `lib/wallet/admin-actions.ts`, table `withdrawal_requests`, `requested_at`/`resolved_at`). There is no age shown against a deadline, no backup payer, and no consequence for a late payout.
5. **No view of what a cup earned.** Entries, fees, coin discounts, prize pool and refunds are scattered across tables; nobody can see a cup's margin before deciding the next one.
6. **No rhythm tool.** The plan depends on a new announcement every week; nothing shows gaps.

## 2. Goals

- One **Today** screen for staff: what needs doing now, ranked by how overdue it is, with one-tap actions where that is safe.
- Create a weekly cup in under a minute from a **template**, with the prize rule checked as you type.
- A **promo checklist and ready-made announcement text** for every cup, with overdue steps and under-filled cups surfacing on Today.
- A visible **payout timer** against the 24-hour promise, a backup payer, and an automatic make-good when it's missed.
- A per-cup **finance summary** and a simple **calendar** of upcoming cups per game.

## 3. Non-goals

- Automating payouts (stays manual until volume forces it; per the plan).
- Sponsor management, packages, public sponsor page (Spec 4); this spec only adds a small `sponsor_name`/`sponsor_amount` on a cup for the prize-rule math.
- Host (non-staff) permissions (Spec 3). All new screens are staff-only; money items are admin-only (moderators don't see them, as today).
- Redesigning the admin visual style (the face spec covers the player-facing site; admin pages keep their current look).
- WhatsApp Business API sending (v2 in CLAUDE.md); the kit produces copy-and-share text only.

## 4. Design

### A. Today queue (`/admin/today`, and the top of `/admin`)

A server-rendered list built from a single function `getTodayQueue(role)` that extends the existing queue fetchers rather than replacing them (`fetchResultItems`, `fetchWithdrawalItems`, `fetchExchangeItems` stay as they are). Each item has: `kind`, `title`, `subtitle` (cup/player), `ageLabel`, `dueAt` (nullable), `severity` (`overdue | due_soon | normal`), `href`, and an optional **one-tap action**.

Item kinds:

| Kind | Source | Due rule | One-tap action |
|---|---|---|---|
| Walkover proposal | `matches.walkover_proposed_*` (1b) | deadline passed | Confirm walkover / mutual no-show (calls existing logic) |
| Result needs review / dispute / no submission | existing queue | disputes first, then oldest | open review |
| Withdrawal | `withdrawal_requests` pending | `requested_at + 24 h` | open the wallet payout page (admins only) |
| Open no-show report | `match_noshow_reports`, `match_reports` (1a/1b) | 12 h | open |
| Cup to close registration / generate bracket | `tournaments.registration_end` passed, status `registration_open` | immediately overdue | open bracket page |
| Promo step overdue | promo checklist (§C) | step due date | mark done / open kit |
| Under-filled cup | cup with registration open, `< 50%` of `max_players` and `< 3 days` to `registration_end` | now | open kit |
| Cadence gap | Spec 0 `v_cup_cadence`: no cup open and none announced for ≥ 7 days | now | open templates |
| Exchange listing | existing | oldest | open |

- Severity colours: overdue = red, due within 6 h = amber, otherwise neutral. Sorted overdue → due soon → oldest.
- **Roles:** moderators never see withdrawal/finance items (same rule as `getAdminNotificationQueue('moderator')` today).
- The home page keeps its `StatCard` counters (so nothing is lost) but leads with the top five Today items. Counters link to the same lists.
- Empty state: "Nothing overdue — next cup closes Friday" (from the calendar, §F).

### B. Payout timer, backup payer, make-good

- **Timer:** Today and the wallet payout page show, for every pending withdrawal, remaining time against `requested_at + 24 h` (red once overdue). A public promise **precisely stated** on the site: "Your prize is credited to your wallet when the final is confirmed. Bank withdrawals are paid within 24 hours of your request." (This corrects the shorthand "prizes paid within 24 hours" — the clock the platform can control is request → bank, as that is when an admin acts. Flagged in open question 1.)
- **Alerts:** a pending withdrawal ≥ 12 h old sends an in-app/push alert to all admins; at ≥ 20 h to the **backup payer** (and again to all admins). Dedupe keys `payout12:{withdrawal_id}` and `payout20:{withdrawal_id}`. Implemented as a pass in a new `payout-watch` cron route (heartbeat from Spec 0).
- **Backup payer:** a single staff member id stored in a new tiny table `platform_settings (key text PRIMARY KEY, value jsonb, updated_by, updated_at)`, service-role/admin-only, key `payout_backup_admin_id`. Editable from an admin page by admins only. (No settings table exists today; this one is deliberately generic and small.)
- **Make-good:** if a withdrawal is resolved `paid` more than 24 h after `requested_at`, the player gets **200 SX Coins** (= ₦100 at the platform's 1 coin = ₦0.50; coins are virtual and never cashable) with an apology notification, exactly once (`recordCoinTransaction`, source `payout_make_good`, reference `withdrawal_id`). Triggered inside the existing resolve action after the status change. The amount is a constant in one file so it can be changed.
- The withdrawal flows themselves (debit at request, refund on rejection) are **not changed**.

### C. Cup templates and clone

- **`tournament_templates`** (`id`, `name`, `game_id`, `config jsonb`, `created_by`, `created_at`, `archived_at`). `config` holds only fields the cup form already sets: format and mode identifiers, `registration_fee`, `max_players`, `entry_unit`/`squad_size`, prize split (`prize_pool`, `prize_second`, `prize_third`), `round_gap_days`, `requires_confirmation`, rules text, and **day offsets** instead of dates (registration opens D+0, closes D+n, round start D+m). Admin-only; service-role writes; validated by the same zod schema as the cup form (`lib/tournaments/admin-schema.ts`) minus dates.
- **Create from template:** pick a template and a **start date** → the form opens prefilled with computed dates (all in `PLATFORM_TIMEZONE`), editable before saving as a **draft**. A **Duplicate this cup** button on the tournament admin page does the same from an existing cup (titles get "{n+1}").
- Seed templates provided in the plan (not hard-coded in code): *Weekly DLS Community Cup* (free, 24 players, 3-day rounds), *FC Mobile League* (₦500), *Masters Cup* (invitation, ₦500, confirm-to-play on), *Free Fire Clash Squad* — fields set to current practice, to be tuned by the team.
- **Prize rule check** (new pure function, shown live in the form, a warning not a block): `expectedIncome = registration_fee × max_players`; `fundedByFees = prize_pool − sponsor_amount`; warn when `fundedByFees > 0.75 × expectedIncome`, show the projected margin, and require a `sponsor_name` when `sponsor_amount > 0`. New nullable columns on `tournaments`: `sponsor_name text`, `sponsor_amount integer NOT NULL DEFAULT 0` (whole naira, matching the existing money fields). Spec 4 will replace these with a proper sponsors relation.

### D. Announcement kit and promo checklist

- **`tournament_promo_steps`** (`id`, `tournament_id`, `step_key`, `due_at`, `done_at`, `done_by`, `note`), unique (`tournament_id`, `step_key`), service-role writes, staff-readable.
- **Default steps**, created when a cup is **published** (registration opens) with due times relative to registration start/end and the first fixture day: *announce in the main WhatsApp community* (day 0), *post the poster as a WhatsApp Status* (day 0), *share in 3 partner groups* (day 1), *reminder post* (T−2 days to close), *last-call post* (T−6 h to close), *post the draw/bracket* (draw day), *post each round's results* (each deadline), *post the winners* (final). The default list is a constant the team can edit later.
- **Kit page** (`/admin/tournaments/[id]/promote`): generated **announcement text** in English and Nigerian Pidgin (prize, fee, spots left, closing time, one-line how-to-join, the cup link with a campaign tag `?src=wa&medium=announce`, which feeds Spec 0's events), a **Copy** button for each, a **Share to WhatsApp** deep link (`https://wa.me/?text=…`, as the site already does for share buttons), the cup poster (the existing `opengraph-image` route for the cup, with a download link), and the checklist with tick boxes. Text templates are pure functions with tests; wording is editable constants, not database content.
- **Surfaces on Today:** overdue steps and the **under-filled cup** alert (the fix for the one-registration FC Mobile cup).
- **Player-side effect:** none new; links use the existing cup page. Click-through is measured by Spec 0's `cup_page_view` events with `src` props.

### E. Cup finance summary (admin-only)

`/admin/tournaments/[id]/finance`: paid entries × fee, coin-discount amounts, wallet vs Paystack split (from `tournament_registrations.payment_source`/`payment_status`), refunds (confirm-to-play releases and cancellations from Spec 1b), prize pool (first/second/third), sponsor amount, and the margin; plus a roll-up across the last N cups on `/admin/finance`. Read-only, computed by a pure function over rows read through the admin client (money is whole naira, per the repo). No writes.

### F. Calendar and rhythm

`/admin/calendar`: upcoming and running cups per game on a week grid (registration, rounds, final), with the cadence rule from the plan ("a new announcement lands every week") shown as a gap marker, and the confirm-to-play/draw dates from Spec 1b. Read-only; the gap marker also feeds the Today queue.

## 5. Security, money and compatibility

- Every new admin page calls `requireStaff()` / `requireAdmin()` server-side first; money pages and the make-good trigger are admin-only. `/admin/**` is already guarded by middleware and page-level checks.
- New tables (`tournament_templates`, `tournament_promo_steps`, `platform_settings`) are RLS-on, staff-read, service-role-write (CLAUDE.md rule 9 pattern).
- **Money touched:** the make-good coin credit (idempotent by `withdrawal_id`). No wallet balance or payout logic changes. The prize-rule check is advisory only.
- No mobile contract changes. Templates/promo/finance are web-admin only.
- New cron route `payout-watch` follows the `CRON_SECRET` bearer pattern and reports heartbeats (Spec 0).

## 6. Testing

- Unit: `getTodayQueue()` ranking and role filtering; severity rules at the boundaries (6 h, 12 h, 20 h, 24 h); prize-rule function (cases around 75%, sponsor amounts, zero fee, free cups); template → dates computation (offsets, month ends, WAT); promo step schedule from a cup's dates; announcement text generator (spots left, prize formats, Pidgin and English strings, link with `src` tag, length cap for WhatsApp URLs); finance aggregation with mixed payment sources; calendar gap detection.
- Service tests: make-good credits exactly once and only when late; resolving a withdrawal on time does not credit; payout-watch dedupes alerts and respects the backup payer; template create/archive authorization; one-tap actions call the existing logic.
- SQL assertions (staging): new tables not writable by `anon`/`authenticated`; promo uniqueness; `platform_settings` readable only by staff.
- Component tests for Today rows and the kit page; 375 px visual check on staging data.

## 7. Rollout

1. Migration (timestamped) to staging, then production by the user.
2. Ship Today and the payout timer first (pure read plus alerts) — immediate help; then templates, then the promo kit; finance and calendar last.
3. Create the four seed templates through the admin UI (or a documented SQL snippet the user runs).
4. Set the backup payer in settings; schedule the `payout-watch` cron (`pg_cron` + `pg_net`) and document it in `docs/ops/cron-jobs.md`.

## 8. Risks

- **Alert fatigue** if too many items are red. Mitigation: severity only turns red on a real deadline; counters stay for the rest.
- **Make-good gaming** (slow payout becoming a perk). The cost is virtual coins and is paid only when the team misses its own promise; the constant is visible and easy to change.
- **The team won't tick the checklist.** Mitigation: the checklist is also the source of the under-filled alert, so ignoring it means the same cup shows red on Today.
- **Templates drifting from the form.** Mitigation: templates reuse the form's zod schema; a test fails when a form field is added without a template decision.

## 9. Measures (Spec 0 dashboard)

Admin minutes to create a cup (informal, first three cups); share of promo steps done on time; entries in the first 48 hours of registration vs before this spec; median withdrawal request → paid time and % within 24 h; make-goods issued; weeks with no announced cup.

## 10. Open questions

1. **Public promise wording:** "credited to your wallet at final confirmation; bank payout within 24 h of your request" — accept this precise form instead of "prizes paid within 24 hours"?
2. **Make-good size:** 200 SX Coins (₦100 value) — right amount, or different?
3. **Who is the backup payer** (Samuel, or another admin)?
4. **Seed templates:** confirm fee/size/round-length for the four seeds (esp. the weekly DLS cup and the FC Mobile league).
5. **Pidgin copy:** who reviews the Nigerian Pidgin announcement text?

### Assumptions the build used (2027-01-02)

The questions above were not answered before the build, so these defaults apply. Each can be changed later.

1. **Promise wording:** "Your prize is credited to your wallet when the final is confirmed. Bank withdrawals are paid within 24 hours of your request." Used on the withdraw page. Other older wording elsewhere was left alone.
2. **Make-good:** 200 SX Coins per late paid withdrawal. Rejected withdrawals get none.
3. **Backup payer:** nobody is set. An admin chooses one at `/admin/settings`.
4. **Seed templates:** Weekly DLS Community Cup (free, 24 players, 3-day rounds), FC Mobile League (₦500), Masters Cup (₦500, invitation), Free Fire Clash Squad. Created by hand after release: `docs/ops/seed-templates.md`.
5. **Pidgin copy:** drafted during the build; the owner reviews it before release.
6. **Not built because Specs 1a and 1b are not built:** Today items for walkovers and player reports, and confirm-to-play items on the calendar and finance pages.

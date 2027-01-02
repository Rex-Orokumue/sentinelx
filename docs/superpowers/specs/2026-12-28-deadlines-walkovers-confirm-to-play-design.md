# Round deadlines, walkover proposals, confirm-to-play and waitlist — design

**Date:** 2026-12-28
**Status:** draft for review (nothing built)
**Part of:** rebuild plan, Phase 1, spec 1b of 1a/1b/1c. Depends on Spec 1a (`agreed_at`, `matchWindow()`, windowed check-in) and Spec 0 (measures it).

---

## 1. The problem

Cups overrun because of no-shows and slow rounds, and the admin team (3–4 people, part-time) resolves every no-show by hand. Verified in the code:

1. **There is no real round deadline.** A match has a day (`scheduled_at`, midnight WAT). The no-show sweep (`app/api/cron/resolve-noshow-matches`, `resolvePendingNoShowMatches()` in `lib/matches/noshow-actions.ts`) only flags a match once that WAT *day* has ended (`noShowDeadlinePassed()` in `lib/matches/noshow.ts`). Leagues in practice run several days per round, but the platform has no per-match "play by" instant; `tournaments.round_gap_days` only spaces the round start dates.
2. **The sweep only alerts.** By design (Spec 2026-07-29) it never resolves: it sets `noshow_flagged_at` and notifies staff with tap-to-chat links. Staff then open the match review page and choose "Declare no-show winner" (a 1–0 walkover) or "Mark both no-show" (group: 0–0 draw; knockout: `forfeited`, which leaves an unpaired advancer and is handled by `lib/tournaments/advancement.ts`). Every case is a manual, evidence-gathering decision.
3. **Players cannot report an absent opponent.** The only evidence is check-ins, and the only person who can act is an admin who must first notice.
4. **No-shows start at registration.** Players enter a paid cup (₦500) and may never play. There is no "are you still in?" step, so empty slots are discovered when fixtures are already generated. A waitlist exists but is **after-the-fact and manual**: `performJoinWaitlist()` (`lib/tournaments/waitlist-service.ts`) works only once registration is closed/active, creates a `waitlisted` registration with `payment_status = 'pending'`, and an admin promotes someone by hand through `addSubstitute()` (`lib/tournaments/registrations-admin-actions.ts`), which reassigns the pending fixtures and group membership. While registration is open and the cup is full, players just get `tournament_full`.
5. Players have no deadline warnings: the only fixture reminder is the one-hour reminder (and Spec 1a re-bases it on the agreed time).

## 2. Goals

- Every fixture has a visible **play-by deadline**; players are warned before it.
- A player who turned up can **report** an absent opponent in two taps, with check-in evidence attached.
- When the deadline passes, the system **proposes** the outcome (walkover for the sole attendee, mutual no-show, or "needs admin") and an admin confirms with **one tap**. The system never writes a result by itself.
- For paid cups and Masters, players **confirm they're in** before the cup starts; unconfirmed spots are released and filled from a waitlist that also works while registration is open.
- Admin hours per cup fall; cups finish within their planned window.

## 3. Non-goals

- Admin queues/cup templates/payout timer (Spec 1c); per-cup announcement kit (1c).
- Auto-resolving results; auto-penalties without admin confirmation (the existing penalty rules stay: no-show −100 SX, as in CLAUDE.md).
- Squad (team-vs-team) confirm-to-play in v1: squad cups keep today's flow (captain-managed). The flag is off for squad cups.
- Changing the existing SX Score values or the 1–0 walkover scoreline (documented in `noshow-actions.ts`: it feeds standings, goals-for and the Golden Boot).
- Per-player timezones (Phase 4).

## 4. Design

### A. Play-by deadline

- **`matches.play_by timestamptz`** (nullable). Set when fixtures are generated: `play_by = scheduled_at + round_gap_days days` (the round's window, computed in the same place that assigns `scheduled_at`, `lib/tournaments/round-schedule.ts`). Admin can adjust it per match from the match edit screen (with a note). **Backfill:** none; where `play_by` is null every consumer falls back to today's rule (end of the WAT match day), so existing and in-flight cups are unaffected.
- Spec 1a's `matchWindow()` is updated to return `play_by` as the window end when present.
- A tournament's `round_gap_days` becomes the league's round length (default stays 1; DLS/FC league templates in Spec 1c will use 3).
- **Deadline reminders:** 24 hours and 6 hours before `play_by`, to each player with an unplayed fixture, with their opponent's name and the agreed time if any. New dedupe keys; in-app/push first, WhatsApp only for players already opted in. Added to the existing `fixture-reminders` cron (keeping the Spec 0 heartbeat).

### B. No-show reports

- **`match_noshow_reports`** (`id`, `match_id`, `reporter_id`, `reported_side` (`a`|`b`), `check_in_snapshot jsonb` (who had checked in and when), `created_at`, `response_note` ≤ 300 chars, `responded_at`). One report per reporter per match. Service-role writes; participants and staff may read.
- A **Report no-show** button appears in the Match Room only when the reporter has checked in and the opponent has not, **and** either (a) `agreed_at` exists and now > `agreed_at + 30 min`, or (b) no agreed time and now > `play_by − 24 h`. The button is for solo players and squad captains; a report never changes the match status.
- The reported side gets an in-app/push notification ("Your opponent reports you didn't show for {cup}. Contact them or an admin before {deadline}") and a text box to respond. Staff get a queue item (`lib/admin/notification-queue.ts`).

### C. Walkover proposals (system proposes, admin confirms)

At or after `play_by` (a pass inside the existing `resolve-noshow-matches` cron, on the matches it already scans), for each unresolved `scheduled`/`live` match that has no submitted result, the sweep records a **proposal** on the match:

| Evidence | `walkover_proposed_side` | `walkover_proposed_reason` |
|---|---|---|
| exactly one side checked in | that side | `sole_check_in` |
| a report exists and the reported side never checked in or responded | the reporter's side | `report_unanswered` |
| neither side checked in, no submissions | `none` | `no_check_ins` |
| both checked in, no result by the deadline | `none` | `both_present_no_result` (admin investigates; not a walkover) |
| a result was submitted or disputed | no proposal | n/a — existing verify/dispute flow |

- New columns on `matches`: `walkover_proposed_side text CHECK (… IN ('a','b','none'))`, `walkover_proposed_reason text`, `walkover_proposed_at timestamptz`. `noshow_flagged_at` keeps its meaning (staff alerted); the proposal is additional.
- The admin review page (`/admin/matches/[id]/review`) and the results queue show the proposal with its evidence and a **single "Confirm walkover (1–0)" / "Confirm mutual no-show"** button that calls the **existing** `declareNoShowWinner` / `markBothNoShow` logic (so scoring, SX penalties, group recompute, knockout advancement, wager refunds and notifications all stay as they are). An admin can still choose differently, with the existing forms.
- **Time boundary:** the first sweep pass after `play_by` only proposes. Nothing is applied until a human confirms. After confirmation the existing flow notifies both players.
- **Double no-show in a knockout** keeps today's `forfeited` outcome, which `advancement.ts` already handles for unpaired advancers; this spec adds nothing to that path (open question 3 asks whether a decider rule is wanted).

### D. Confirm-to-play (paid cups and Masters)

- **`tournaments.requires_confirmation boolean NOT NULL DEFAULT false`**; admin sets it per cup (the form defaults it to true when `registration_fee > 0` or the cup is invitation-only/Masters; free community cups default off). **`tournament_registrations`** gains `confirm_requested_at`, `confirmed_at`, `release_reason text` (a **protected table**: written only by service-role code, and the write-paths test already covers it).
- **Timeline** (relative to the cup's first fixture day or `tournament_start`, whichever the admin form treats as the start; confirmed in Task 0 of the plan):
  - **T − 72 h:** the system asks every active entrant to confirm ("I'm in") — notification with a one-tap link; the Today screen shows it as the top card.
  - **T − 36 h:** a reminder to those who haven't confirmed.
  - **T − 24 h:** unconfirmed entrants are **released**: `status = 'removed'` (the existing no-penalty status, `049_registration_removed_status.sql`) with `release_reason = 'unconfirmed'`. No SX penalty.
- **Money:** a released paid entrant is **refunded in full to their wallet in naira** through the existing `creditWallet()` (`lib/wallet/service.ts`, `wallet_apply` RPC); coins used for a discount are returned through the existing coin refund path (`lib/tournaments/coin-discount-refund.ts` is the reference). Idempotent by reference (`confirm_release:{registration_id}`), recorded in the ledger. Rationale: nobody should feel the platform kept their ₦500 for a no-show; recorded as a decision to revisit (open question 1).
- **Who can confirm:** the entrant themself (solo). Admin may confirm or release manually (with a note).
- If the bracket was already generated when releasing (late-registering cups), releasing uses the same reassignment logic as `addSubstitute()`; in v1, **confirm-to-play runs before fixtures are generated** (registration closes ≥ 24 h before the draw for cups that use it). Cups that can't meet that keep the flag off.

### E. Waitlist that fills freed spots

- **While registration is open and the cup is full**, a player can join the waitlist instead of seeing `tournament_full`. `performJoinWaitlist()` is extended to accept `registration_open` when the cup is full; the row is `status = 'waitlisted'`, `payment_status = 'pending'` as today. Free to join; no money taken.
- **When a spot opens** (release, withdrawal or removal before fixtures exist), the first waitlisted player (by `registered_at`) is **offered the spot**: notification + 12-hour hold (`offer_expires_at` on the registration row). For a **free** cup, accepting activates the registration. For a **paid** cup, accepting takes them through the normal registration payment (the existing Paystack/wallet path), which converts the waitlisted row; unpaid at expiry → offer passes to the next player, and the entry stays on the waitlist.
- After fixtures exist, the existing manual `addSubstitute()` flow remains for admins; this spec adds a **"Offer to first waitlisted"** one-tap button next to it that sends the same offer instead of requiring the admin to type a username.
- Waitlist position and "you're #3" shown on the cup page and Today.

### F. Match Room and Today changes

- Match Room: a **deadline line** ("Play by Sat 11:59 pm WAT" with a countdown in the final 24 h), the **Report no-show** button per §4B, a banner for a reported player ("Your opponent has reported you — respond or contact them"), and the proposed walkover **after** the admin confirms (existing result notice).
- Today (built in the face spec): confirm-to-play card; offer-to-play card with the 12-hour timer.
- Admin: a **Walkover proposals** list in the existing results queue (oldest first), each row a one-tap confirm with the evidence line ("Dayo checked in 19:48; Ife did not"). The fuller Today queue is Spec 1c.

## 5. Security, money and compatibility

- All new tables/columns are service-role-written; `tournament_registrations` and `matches` changes go through server code that verifies the caller (`getUser()`, participant/captain/staff checks). `write-paths.test.ts` extended for `match_noshow_reports`.
- **Money flows are touched** (refund on release, paid waitlist conversion). They reuse existing, tested primitives only (`creditWallet`, coin refund, the registration payment path) and are idempotent by reference. AGENTS.md stop-and-ask applies: the plan lists each money step and requires staging proof before release.
- **Mobile contract:** `play_by`, the walkover proposal and confirm-to-play state may appear in mobile payloads; any change to `defineEndpoint()` responses is additive and followed by `npm run openapi`. Mobile clients that don't know about `requires_confirmation` still register normally; releases happen server-side. The Flutter app should get a confirm action in a later mobile phase; until then confirmation is available on the web and by admin on behalf of a player (WhatsApp ask → admin confirms).
- Cron: the sweep and the new release job are idempotent (safe to re-run) and report heartbeats (Spec 0).
- Penalties stay admin-confirmed. Releasing an unconfirmed entrant carries no SX penalty.

## 6. Testing

- Unit: `play_by` computation per round; proposal derivation table (all five evidence cases, including report-unanswered); report eligibility predicate (agreed vs unagreed, boundaries); confirm timeline calculator (T−72/−36/−24 with DST-free WAT); release idempotency; waitlist ordering and offer expiry; money-reference keys.
- Service tests with mocked clients: sweep records a proposal and never writes a result; admin confirm calls the existing declare/mark-both logic once; a re-run of the sweep does not duplicate notifications or proposals; release refunds exactly once; a second release attempt is a no-op; waitlist offer passes on expiry.
- SQL assertions on staging (`supabase/tests/deadlines_confirm.sql`): protected-table write grants unchanged; `release` function atomically sets status and ledger entry; double-click on "I'm in" is idempotent; waitlist offer cannot be accepted after expiry or by someone else.
- Component tests: report button visibility rules, deadline countdown, proposal row.
- Rehearsal on staging with two throwaway players through: agree time → no one shows → proposal → admin confirm → standings/bracket recompute.

## 7. Rollout

1. Migration (timestamped), staging first; user applies to production.
2. Turn on deadlines and proposals for the weekly DLS cup first (flag-free: they only act when `play_by` exists, which only new fixtures get).
3. Turn on confirm-to-play for one paid cup (FC Mobile or Masters) with the admins watching the first release run live; check the refund ledger lines.
4. Review with Spec 0's dashboard after two cups: overrun days per cup, no-shows per cup, admin minutes (informal), release/refill counts.

## 8. Risks

- **Fairness of "sole check-in" proposals** when a player checks in but the opponent had agreed a different time. Mitigated because check-in is windowed around the agreed time (Spec 1a) and an admin confirms.
- **Refund abuse** (enter, don't confirm, get refunded, repeat). Mitigated: refund is naira back to the wallet (no cash-out beyond the normal withdrawal flow), repeated unconfirmed releases are visible in the admin player view and can feed a future soft limit.
- **Players without app/web habit** may miss the confirmation request; the WhatsApp opt-in nudge and the admin's manual confirm cover them; watch the release rate in the first cup.
- **Waitlist offers on paid cups** depend on the registration payment path accepting a pre-existing `waitlisted` row; the plan's Task 0 verifies this and stops if not.

## 9. Measures (Spec 0 dashboard)

Cup duration vs planned; fixtures played before `play_by`; walkover proposals confirmed unchanged vs overridden; time from deadline to resolution; no-show rate per cup; confirmation rate; releases and refills per cup; waitlist conversion.

## 10. Open questions

1. **Refund vs forfeit** for unconfirmed paid entries (recommended: refund to wallet, as written).
2. **Confirm timing:** T−72/−36/−24 h right for your calendar (registration weekend, then draw)? Or shorter (T−48/−24/−12)?
3. **Knockout double no-show:** keep `forfeited` as today, or add a "decider" (e.g. the higher-ranked/higher group finisher advances)?
4. **Round length:** is 3 days the right default league round for DLS/FC Mobile, with a 7-day group stage as two rounds?
5. Should a player be allowed to dispute a confirmed walkover (appeal within 24 h), or is the admin's call final?

### Assumptions taken at build time (2027-01-02, stated defaults; not yet confirmed by the owner)

1. Unconfirmed paid entries are refunded to the wallet in naira; coins used for a discount are returned.
2. Confirm timing: T−72 h ask, T−36 h remind, T−24 h release.
3. Knockout double no-show keeps `forfeited`.
4. League round length default stays as the admin sets it (`round_gap_days`); 3 days is the suggested value for the weekly cups.
5. No appeal flow in v1: the admin's confirmation is final.

**What "T" is:** `tournaments.tournament_start`. It is set when the cup is created, so it exists before the draw; `round_start_date` is only chosen when the bracket is generated, which is after confirmation has to run. A cup with no `tournament_start` is never asked to confirm, and nothing is released once fixtures exist.

**Release details found while building:**
- A release also sets `payment_status = 'refunded'`, because capacity counts rows marked `paid`.
- The ledger line uses the registration id as `reference_id` (the column is a uuid) and `confirm_release:{id}` as its note.
- A paid-cup entry with no record of money received (for example an admin-added substitute) is not released automatically; it is left for an admin.
- A released or removed player cannot re-register by themselves.

**Not built — needs the owner's yes:** paid-cup waitlist offers. A Paystack success only moves a registration from `pending` to `paid`; it does not move `waitlisted` to `active`, so it would need a change to the payment confirmation path. The waitlist while registration is open, and automatic offers, are on free cups only.

**Added after review:** confirm-to-play does not run on invitation-only cups (Masters, Champions Cup), because their payment flow does not know about a release and would take a second payment. This replaces the default of having it on for them, until that flow is changed.

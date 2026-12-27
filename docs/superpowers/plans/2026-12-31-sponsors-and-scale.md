# Sponsors, Audience Pack and Scale Layers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Spec:** `docs/superpowers/specs/2026-12-31-sponsors-and-scale-design.md` (read it first). **Prerequisites:** Specs 0–3 built (growth views and events, Today queue, per-cup ledger with `sponsor_funding`, cup page and design kit, `platform_settings`, cron heartbeats).

**This plan has four independent parts, each behind a gate.** Do **not** start a part until its gate holds and the user confirms in writing. Parts can ship in any order once their gates open; 4B ships with 4A.

| Part | Tasks | Gate |
|---|---|---|
| 4A Sponsors | 1–5 | ≥ 3 consecutive weeks with playing-active ≥ 40 (Spec 0 dashboard) **and** ≥ 90% of withdrawals paid within 24 h for a month (Spec 1c timer) |
| 4B Audience pack | 6 | Same as 4A |
| 4C Money/time layer | 7 (prep, no gate) · 8–10 (expand) | Prep: none. Expand: a second country with ~50 active players, or an approved host there, **plus** provider and legal checks done |
| 4D Payout automation | 11–13 | Median request → paid > 18 h for two consecutive weeks, or > 60 withdrawals/week |

**Hard rules:** as in the 1a plan (session branch; worktree check; staging only; timestamped migrations; service-role writes for protected tables; never `select('*')` on `profiles`; unpiped `npx vitest run` + `npm run lint` + `npm run build`; `npm run openapi` and commit `openapi/mobile-v1.json` when a mobile payload changes; no PR unless asked). **Tasks 8–13 touch money flows**: idempotent by reference, staging rehearsal with Paystack **test-mode** keys, a kill switch or flag, and a manual fallback that keeps working. **Stop and ask** if a named file/function/column is missing or differently shaped, or a step would touch production data, RLS/grants, auth or money in a way not described here.

---

### Task 0: Gate check and answers (run before any part)

- [ ] Branch/worktree check; confirm Specs 0–3 are on the branch.
- [ ] Read the numbers behind the gate from Spec 0's dashboard and Spec 1c's payout timer; write them into the PR description. If a part's gate is not met, stop that part and tell the user plainly which number is short.
- [ ] Confirm names: `homepage_banners` + `components/home/PromoBanner.tsx` + `app/[locale]/admin/banners`; `lib/paystack/{index,server,fees}.ts`; `lib/wallet/{service,withdrawal-service,admin-actions}.ts`; `app/api/paystack/webhook/route.ts`; `lib/format/*` or wherever `formatNaira` lives (`grep -rn "export function formatNaira" lib`); the Spec 3 ledger (`lib/ledger/*`, `cup_ledger_entries`); Spec 0 views and `getAudiencePack` inputs; `lib/email/send.ts`; `platform_settings`; Today queue builder. Stop and ask on any mismatch.
- [ ] Ask the user the six open questions (spec §10); record answers in the spec. Defaults: package price ranges as drafted; start with the sponsor targets the user names; brand policy as drafted; auto limit ₦10,000 and two-person approval above ₦50,000; "whole major units + currency"; second country = Ghana (provider checks only).

## PART 4A — SPONSORS

### Task 1: Migration and rules

**Files:** Create `supabase/migrations/<UTC timestamp>_sponsors.sql`, `supabase/tests/sponsors.sql`, `lib/sponsors/{stages,policy,packages,slug}.ts` + tests; Modify `lib/security/write-paths.test.ts`

- [ ] SQL assertions first (staging, `ALL_PASSED_ROLLBACK`): all four tables RLS-on; `anon`/`authenticated` cannot read or write any (contact fields stay staff-only); `sponsor_deals.report_token` unique; stage and package CHECKs; `sponsor_deal_cups` composite key.
- [ ] Unit tests first: stage transitions (lead→proposal→agreed→paid→delivering→delivered|lost, no skipping, `lost` from any open stage); policy check (category allow-list/deny-list); slug rules; package definitions constant (names, default price ranges, minimum prize-share rule from Spec 1c).
- [ ] Write the migration per spec §4A; apply to staging; run assertions and advisors. Commit.

### Task 2: Admin pipeline and deal flow

**Files:** Create `app/[locale]/admin/sponsors/page.tsx`, `.../[id]/page.tsx`, `lib/sponsors/{actions,service}.ts` + tests, `components/admin/{SponsorPipeline,DealForm,DealPaymentForm}.tsx`; Modify `lib/admin/nav.ts`, the Today queue (leads, overdue deliveries)

- [ ] Failing tests first: staff-only (admin for money-recording); creating a deal; marking **paid** requires amount, `invoice_ref`, `paid_at`, and appends the `sponsor_funding` ledger row **idempotently** (`reference = sponsor_deal:{deal_id}`); linking a deal to a cup copies `sponsor_name`/`sponsor_amount` onto the cup via Spec 1c's fields and rejects a mismatch (deal amount < cup's `sponsor_amount`); `report_token` generated with `crypto.randomBytes` and regenerable; lead/overdue Today items appear.
- [ ] Implement via the service role after `requireStaff`/`requireAdmin` (money rows admin only). **Money review gate:** list every place money is recorded, the reference key and staging evidence. Commit.

### Task 3: Public sponsor page and inquiry form

**Files:** Create `app/[locale]/(public)/sponsors/page.tsx`, `opengraph-image.tsx`, `lib/sponsors/{inquiry-actions,inquiry-schema,public}.ts` + tests, `components/sponsors/{Packages,InquiryForm,SponsorWall,BrandPolicy}.tsx`; Modify `lib/seo/sitemap-entries.ts` (+ test), `public/llms.txt`, `messages/{en,fr,pcm}.json`

- [ ] Failing tests first: inquiry validates and stores to `sponsor_leads`; honeypot rejects bots; per-IP/email rate limit; staff email via `lib/email/send.ts` goes only to configured staff addresses and contains no HTML injection from form fields; Today item "Sponsor lead" created; public projection returns only name/logo/website of **active** sponsors (exact-key test); page renders with zero sponsors; metadata and `Organization` JSON-LD valid; live numbers come only from `getAudiencePack()` (Task 6) and show "—" when thresholds aren't met.
- [ ] Implement with Spec 2's design kit; copy is honest about size (no inflated totals). English first; fr/pcm copy-only. Commit.

### Task 4: Sponsored-cup presentation ("Powered by")

**Files:** Modify the cup page header (Spec 2 slot), share cards (`lib/og/cards/*`), announcement kit text (Spec 1c), winner card; Create `lib/sponsors/cup-sponsor.ts` + test

- [ ] Failing tests first: a cup linked to an **active, paid** deal shows "Powered by {name}" with logo; unpaid or paused deals show nothing; cards and announcement text include the sponsor line; label wording uses the "Sponsored"/"Powered by" disclosure constant (single source, flagged "pending legal review").
- [ ] Implement behind the deal state (not the cup field alone). Commit.

### Task 5: Delivery report

**Files:** Create `app/[locale]/(public)/sponsors/report/[token]/page.tsx`, `lib/sponsors/delivery-report.ts` + tests

- [ ] Failing tests first: unknown/revoked token → 404 with no information leak; `robots: noindex`; the report returns **aggregates only** (cup page views and uniques from Spec 0 events, entries, unique players, matches played, share-card shares and visits, countries with cells ≥ 5) and **no PII** (exact-key test); regenerating the token invalidates the old link; empty periods render gracefully.
- [ ] Implement as a server component reading Spec 0 views; print stylesheet. Commit.

## PART 4B — AUDIENCE PACK

### Task 6: `getAudiencePack()` and media kit

**Files:** Create `lib/audience/pack.ts`, `thresholds.ts` + tests, `app/[locale]/(public)/sponsors/media-kit/page.tsx`

- [ ] Failing tests first: every figure uses Spec 0's definitions (weekly active strict/broad); **threshold rules in code** (country cells ≥ 5, age-band cells ≥ 20, campus only when `show_campus` and ≥ 5 opted-in; below threshold → omitted/"—", never rounded up); zero data safe; "last updated" present; output contains no identifiers (exact keys).
- [ ] Implement over Spec 0's views (admin client, aggregate SQL; no row-level reads in the page). Media kit page uses a print stylesheet so "Save as PDF" works (no PDF library). Commit.

### Task 6b: Release verification for 4A/4B

- [ ] Unpiped `npx vitest run`, `npm run lint`, `npm run build`.
- [ ] Rehearse on staging: lead → deal → paid (ledger row once) → cup linked → "Powered by" appears → publish check passes → report link works → token regenerated.
- [ ] Update `ROADMAP.md`, `public/llms.txt`; push the session branch; no PR unless asked. Hand the user: first sponsored cup is run manually end to end before the page is announced.

## PART 4C — MONEY / TIME LAYER

### Task 7: Prep refactors (safe now, no behavior change)

**Files:** Create `lib/money/format.ts` + test, `lib/payments/provider.ts`, `lib/payments/paystack-ng.ts` + `paystack-ng.golden.test.ts`; Modify `lib/paystack/server.ts` (delegate), `formatNaira` (wrapper); `supabase/migrations/<UTC timestamp>_timezone_columns.sql`

- [ ] Failing tests first: `formatMoney(x,'NGN')` equals `formatNaira(x)` for every existing test vector (copy them); the Paystack adapter produces **byte-identical request bodies/headers/URLs and identical parsing** to the current functions (golden fixtures captured from existing `server.test.ts`); no import cycles.
- [ ] Extract the interface (initialize, verify, verifyWebhook, listBanks, resolveAccount, createRecipient, transfer) and implement `paystack-ng` by moving code, keeping `lib/paystack/server.ts` exports as thin delegates so call sites don't change. Add nullable `profiles.timezone` (private; do not add to the public SELECT list) and `tournaments.timezone default 'Africa/Lagos'`; readers still use `PLATFORM_TIMEZONE`.
- [ ] Staging only; run all payment/wallet tests unpiped. Commit.

### Task 8: Expand — currency columns and RPCs (**gated; money**)

**Files:** Create `supabase/migrations/<UTC timestamp>_currency_columns.sql`, `supabase/tests/currency.sql`; Modify wallet RPC wrappers (`lib/wallet/service.ts` and the `wallet_apply` function via a new migration), `lib/wallet/*`, `lib/ledger/*`, tests

- [ ] **Stop and ask the user before starting** (gate confirmation, provider/legal check done, flow understood).
- [ ] SQL assertions first: every money RPC rejects a currency mismatch; balances are per (player, currency); backfill sets `NGN` everywhere with no balance change (checksum before/after on staging); `withdrawal_requests`, `wallet_transactions`, `cup_ledger_entries`, `sponsor_deals`, `tournaments` carry `currency`.
- [ ] Migration adds `currency text NOT NULL DEFAULT 'NGN'`; wallet balance keyed by currency; RPCs take a currency parameter with `NGN` default so existing callers keep working; add `payment_countries` config table (staff-managed).
- [ ] Rehearse on staging with a copy of realistic data: totals identical before/after; idempotent re-run. Commit.

### Task 9: Expand — second provider adapter and country config (**gated; money**)

**Files:** Create `lib/payments/<provider>.ts` + tests, `lib/payments/registry.ts`, `app/api/<provider>/webhook/route.ts`, `app/[locale]/admin/countries/page.tsx`

- [ ] Verify with the chosen provider (outside the repo): country coverage, supported channels, payout methods, fees, test mode. Record in the PR; stop and ask if any item is unverified.
- [ ] Failing tests first: registry returns the adapter for an enabled country, rejects disabled ones; webhook signature verification and idempotency per provider; per-country `min_withdrawal` and `fee_schedule` honored; mobile money payout method path.
- [ ] Implement behind `payment_countries.enabled = false` by default. Commit.

### Task 10: Expand — UX, timezone and mobile contract (**gated**)

- [ ] `formatMoney` across cup cards/receipts (migrate call sites opportunistically, most-visible first); per-player display timezone preference; country-gated money features; cups list shows the cup's currency.
- [ ] Mobile contract: add `currency` to wallet/cup payloads through `defineEndpoint()` (additive), run `npm run openapi`, commit `openapi/mobile-v1.json`; **do not enable a non-NGN country until the mobile app handles currency** (tell the user).
- [ ] Unpiped tests/lint/build; staging rehearsal with a throwaway second-country player. Commit.

## PART 4D — PAYOUT AUTOMATION

### Task 11: State machine, schema and settings (**gated; money**)

**Files:** Create `supabase/migrations/<UTC timestamp>_withdrawal_transfers.sql`, `lib/payouts/{states,limits,rules}.ts` + tests; Modify `platform_settings` keys (`payouts_auto_enabled` default **false**, `payouts_auto_limit`, `payouts_two_person_limit`, `payouts_daily_limit`)

- [ ] **Stop and ask the user before starting.**
- [ ] Failing tests first: states `pending → processing → paid | failed`, `rejected` unchanged; illegal transitions rejected; automatic eligibility (amount ≤ auto limit, account verified by `resolveAccount` name match, not first-ever withdrawal unless admin-approved, daily and per-player limits, kill switch off → manual); two-person approval above the higher limit (approver ≠ requester).
- [ ] Migration adds `processing`/`failed` to the status check, plus `transfer_code`, `transfer_reference`, `attempts`, `failure_reason`; SQL assertions on staging. Commit.

### Task 12: Transfers, webhook and reconciliation (**gated; money**)

**Files:** Modify `lib/wallet/withdrawal-service.ts`, `lib/wallet/admin-actions.ts` (new approve-and-send path; keep manual `resolveWalletWithdrawal` intact), `app/api/paystack/webhook/route.ts` (re-add `transfer.*` handling); Create `lib/payouts/{send,webhook,reconcile}.ts` + tests, `app/api/cron/payout-reconcile/route.ts`, `app/[locale]/admin/payouts/reconcile/page.tsx`

- [ ] Failing tests first: `send` creates/reuses the recipient, initiates the transfer with `buildTransferReference(withdrawalId)` (idempotent), moves to `processing`, never double-sends on retry; webhook verifies signature, handles `transfer.success` → `paid` (Spec 1c timer/make-good logic keeps working), `transfer.failed`/`transfer.reversed` → `failed` with the **wallet refunded exactly as rejection does today** (once, idempotent); unknown references ignored safely; balance check before transfer; kill switch blocks sends and leaves requests `pending`; stuck `processing` > 30 minutes alerts staff; reconciliation view compares requests, transfers and the Paystack balance and reports differences (numbers hidden behind admin).
- [ ] **Money review gate:** write the full list of money touchpoints with references, the failure/refund path, and staging evidence (Paystack test-mode keys: successful transfer, failed transfer, reversed transfer, duplicate webhook, retry after timeout). Stop and ask before touching the production webhook configuration.
- [ ] Keep the manual payout flow fully working and the default. Commit.

### Task 13: Rollout and final verification (4D)

- [ ] Unpiped `npx vitest run`, `npm run lint`, `npm run build`; `npm run openapi` if payloads changed.
- [ ] Diff review: webhook handler cannot be tricked into paying (signature, idempotency, reference ownership checks); no secrets logged; kill switch tested; no change for manual path.
- [ ] Update `ROADMAP.md` and `docs/ops/cron-jobs.md`; push the session branch; no PR unless asked.
- [ ] Hand the user the production runbook: apply migrations after staging passes; configure the transfer webhook URL and Paystack account approval/OTP settings; deploy with `payouts_auto_enabled = false`; enable for a handful of known recipients at a ₦2,000 limit; raise slowly; watch the reconciliation view daily for two weeks.

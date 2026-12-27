# Sponsors, audience pack and scale layers — design

**Date:** 2026-12-31
**Status:** draft for review (nothing built)
**Part of:** rebuild plan, Phase 4 (the last spec). Depends on Specs 0–3: the growth dashboard (Spec 0), payout timer and finance (1c), the cup page and design kit (2), the per-cup ledger and sponsor funding (3).

This spec has four independent parts, each with its own **trigger** (a condition that must be true before it is built). Nothing here should be built early "just in case": the plan marks each part's gate and stops until the user confirms it.

| Part | What | Gate to start building |
|---|---|---|
| **4A** | Sponsor page, packages, lead tracking, sponsored-cup delivery reports | Spec 0 shows ≥ 3 consecutive weeks of the team's target activity (playing-active ≥ 40) **and** the payout timer shows ≥ 90% of withdrawals paid within 24 h for a month |
| **4B** | Audience pack (aggregate numbers for brands) | Same as 4A (it's the proof 4A sells) — but it is cheap and may ship with 4A |
| **4C** | Multi-currency, multi-timezone and payment-provider layer | A **second country** reaches ~50 active players, or a host there is approved. Small, behavior-neutral *prep* steps (4C-prep) may ship earlier |
| **4D** | Payout automation (Paystack transfers) | Manual payouts break the 24-hour promise: median request → paid > 18 h for two consecutive weeks, or > 60 withdrawals a week |

---

## 1. The problem

The plan's money story is: entry fees break even; **sponsors** make the business viable; **hosts and campuses** widen the audience; and eventually the platform must work in more than one country and pay winners without an admin tapping each one. Verified in the repo:

1. **No sponsor concept exists.** The only brand surface is a homepage promo banner (`homepage_banners`, `components/home/PromoBanner.tsx`, admin at `app/[locale]/admin/banners`). Spec 1c adds `sponsor_name`/`sponsor_amount` on a cup for the prize-rule math and Spec 3 adds the `sponsor_funding` ledger kind — enough to *record* a sponsor's money but not to sell, deliver or report.
2. **No public proof for brands.** Numbers a sponsor wants (weekly active players, countries, games, campuses, match counts, views of cup pages and share cards) will exist in Spec 0's views and events, but nothing presents them, and nothing keeps them aggregate-only.
3. **Money is Nigerian-only by construction.** `lib/paystack/server.ts` lists Nigerian banks (`/bank?country=nigeria&currency=NGN&type=nuban`) and hard-codes `currency: 'NGN'` in recipient creation; wallet and withdrawal amounts are whole-naira integers with no currency column (`supabase/migrations/024_wallet_system.sql`); `formatNaira()` is used in ~50 files; `lib/paystack/fees.ts` encodes Paystack's Nigerian fee schedule. Timezone is a single constant (`PLATFORM_TIMEZONE`, Spec 0).
4. **Payouts are manual by design.** `resolveWalletWithdrawal()` marks a withdrawal paid after an admin sends money by hand; the Paystack transfer helpers exist (`createTransferRecipient`, `buildTransferPayload`, transfer initiation in `lib/paystack/server.ts`) but the webhook branch for `transfer.success/failed/reversed` was deliberately removed (`app/api/paystack/webhook/route.ts`), and BVN-based KYC is disabled (CLAUDE.md). Automating payouts is therefore a new money flow, not a switch.

## 2. Goals

- **4A:** A brand can understand what Sentinel X offers in two minutes, ask for a quote, and — once it pays — see exactly what it got. The team can track leads to delivery from one admin screen.
- **4B:** A public, honest, aggregate-only audience page that updates itself.
- **4C:** Adding a country becomes configuration plus a payments adapter, not a rewrite; nothing changes for Nigerian players meanwhile.
- **4D:** Payouts that arrive in minutes for small amounts, with safety limits, reconciliation and a kill switch — and admins still approve large or odd ones.

## 3. Non-goals

- Programmatic ads, ad networks, banner auctions, third-party tracking scripts or pixels on player pages.
- Selling or sharing **individual-level** player data. Brands get aggregates only, with minimum cell sizes.
- Advertising categories unsuitable for an audience that includes minors (see §4A policy).
- In-app purchases/store/membership expansion (out of scope for the whole rebuild plan).
- Full tax/invoicing system: sponsors are invoiced outside the platform for now (the deal record stores the invoice reference).
- Converting between currencies (no FX, no cross-currency wallets): a cup has one currency, a wallet balance is per currency.
- Crypto, cards-on-file, instalment payments.

## 4A. Sponsors

### Data

```sql
CREATE TABLE public.sponsors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, slug text NOT NULL UNIQUE,
  logo_url text, website text, category text NOT NULL,           -- see policy list below
  status text NOT NULL DEFAULT 'lead' CHECK (status IN ('lead','active','paused','closed')),
  contact_name text, contact_email text, contact_phone text,      -- staff-only
  notes text, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.sponsor_deals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), sponsor_id uuid NOT NULL REFERENCES public.sponsors(id),
  package text NOT NULL CHECK (package IN ('sponsored_cup','campus_league','banner_week','custom')),
  amount integer NOT NULL CHECK (amount >= 0),                    -- whole naira (4C may add currency)
  stage text NOT NULL DEFAULT 'proposal' CHECK (stage IN ('lead','proposal','agreed','paid','delivering','delivered','lost')),
  invoice_ref text, paid_at timestamptz, starts_on date, ends_on date, terms text,
  report_token text UNIQUE,                                       -- unguessable, for the shareable delivery report
  created_by uuid REFERENCES public.profiles(id), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.sponsor_deal_cups (deal_id uuid REFERENCES public.sponsor_deals(id), tournament_id uuid REFERENCES public.tournaments(id), PRIMARY KEY (deal_id, tournament_id));
CREATE TABLE public.sponsor_leads (          -- public inquiry form submissions
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company text NOT NULL, contact_name text NOT NULL, email text NOT NULL,
  phone text, interest text, budget_band text, message text, created_at timestamptz NOT NULL DEFAULT now(), handled_at timestamptz, handled_by uuid
);
```

All four tables: RLS on, **staff-only read** (contact fields are never public), service-role writes. The public sees only an allow-listed projection of *active* sponsors (name, logo, website) through a server function, shown on the sponsored cup pages they funded and on the sponsor wall.

### The sponsor page (`/sponsors`)

A conversion page built with Spec 2's kit: what Sentinel X is, **live aggregate numbers** (4B), the four **packages**, how a sponsored cup works, past sponsored cups with results (once they exist), the **brand policy**, and an inquiry form (Server Action → `sponsor_leads`, rate-limited, honeypot field, email via `lib/email/send.ts` to staff, Today item "Sponsor lead"). Indexable, `generateMetadata`, JSON-LD (`Organization`), in en/fr/pcm (en first, others copy-only). **Copy is honest about size**: small numbers are shown as weekly activity and growth, never inflated.

### Packages (starting hypotheses to test, not facts)

| Package | What the sponsor gets | Starting price idea | How the money is used |
|---|---|---|---|
| **Sponsored cup** | The cup carries "Powered by {brand}": logo and line on the cup page, share cards, announcement text, winners' cards; prize pool topped up | ₦20,000–₦50,000 | Prize top-up (≥ 70%), platform and host margin on the rest; recorded as `sponsor_funding` in the cup ledger (Spec 3) |
| **Campus league** | A month of campus-vs-campus cups on named campuses with the brand's banner placed in campus promos | ₦50,000–₦150,000 | Prizes, campus promo costs, margin |
| **Banner week** | Homepage banner + one clip mention for a week | ₦10,000–₦25,000 | Margin |
| **Custom** | Anything agreed | — | — |

These prices are **guesses to start negotiating**; the plan has the team record actual quotes and outcomes so the table is replaced by evidence after the first deals. The break-even figure from the business plan (costs < ₦50,000/month) means one sponsored cup a month roughly covers running costs.

### Brand policy (placeholder pending legal review)

Because many players are minors: **no** betting/gambling, alcohol, tobacco/vaping, adult content, predatory lending, or political advertising; sponsors must be a legal business with a contactable representative; sponsor claims about prizes must match the real prize; every sponsored placement is labelled ("Sponsored" / "Powered by") — the exact disclosure wording and advertising regulation are lawyer items (plan §8 item 8).

### Delivery and reporting

- **Sponsored cup flow** (extends Specs 1c/3): staff create the deal → record `paid` with `invoice_ref` and the money received → the system appends the `sponsor_funding` ledger row (idempotent by deal id) → the cup template picks up `sponsor_name`/`sponsor_amount` → publishing is allowed (Spec 3's funding check) → "Powered by" appears everywhere automatically from the deal link.
- **Delivery report** (`/sponsors/report/[token]`, unguessable token, no login, `noindex`): cup pages views and unique visitors (Spec 0 events, aggregate), entries, unique players, matches played, share-card shares and link visits, countries (aggregate, cells ≥ 5), and screenshots/links of the posts made (promo checklist steps), plus the winners' cards. Generated on read from existing views; no PII; revocable (staff regenerate the token).
- **Admin:** `/admin/sponsors` pipeline (lead → proposal → agreed → paid → delivering → delivered/lost), deal detail with ledger link and report link, simple win/loss notes. Overdue deliveries and unfollowed leads appear on the Today queue.

## 4B. Audience pack

`/sponsors` and a printable **media kit** page (`/sponsors/media-kit`, print stylesheet so "Save as PDF" in the browser produces the kit; no PDF library): players registered, **weekly active** (playing-active), matches played per week, cups per month, games split, countries (cells ≥ 5), age-band split (aggregate; cells ≥ 20 so no small-cell disclosure; hidden until thresholds hold), campus count (opted-in only), prizes paid, payout-time statistic, and growth over 8 weeks. All figures come from Spec 0's views through a single `getAudiencePack()` function with **minimum-cell-size rules in code** and tests; numbers below the thresholds are shown as "—" or omitted, never rounded up. A "last updated" timestamp is shown.

## 4C. Multi-currency, timezone and provider layer

**Prep (safe, behavior-neutral; may ship any time after Spec 2):**
- `lib/money/format.ts`: `formatMoney(amount, currency = 'NGN')`; `formatNaira()` becomes a thin wrapper so the ~50 call sites keep working and are migrated opportunistically.
- `lib/payments/provider.ts`: a `PaymentProvider` interface (initialize, verify, verify-webhook, list banks, resolve account, create recipient, transfer) with the **Paystack NGN implementation extracted from `lib/paystack/server.ts`** and unit tests proving identical behavior (requests and parsing unchanged). Nothing else switches over yet.
- `tournaments.timezone text NOT NULL DEFAULT 'Africa/Lagos'` and `profiles.timezone text` (nullable, private); readers keep using `PLATFORM_TIMEZONE` until 4C proper.

**Expand (gated on a second country):**
- **Representation decision:** keep **whole major units as integers plus a `currency` code** (ISO 4217) rather than converting everything to minor units. Reason: every current amount is a whole naira, a minor-unit migration would multiply every live wallet and ledger figure by 100 (high risk for little benefit while all entry fees are whole units); if a currency or fee needs fractions later, a targeted scale column can be added. *(This deliberately revises the plan's earlier "minor units" note; flagged in open question 1.)*
- Add `currency text NOT NULL DEFAULT 'NGN'` to `tournaments`, `wallets`/wallet balances (one balance **per player per currency**), `wallet_transactions`, `withdrawal_requests`, `cup_ledger_entries`, `sponsor_deals`; backfill `NGN`; every money RPC takes a currency and rejects mismatches. One currency per cup; no cross-currency conversion.
- **`payment_countries`** (staff-managed config): `country`, `currency`, `provider`, `payout_method` (`bank_transfer` | `mobile_money`), `enabled`, `min_withdrawal`, `fee_schedule jsonb`. Players see only countries enabled.
- A second `PaymentProvider` adapter (Paystack covers some other markets, others need a different provider: **availability, fees and mobile-money support must be verified with the providers before choosing**) behind the same interface; webhook route keyed by provider.
- **Localisation of money UX:** currency in cup cards and receipts, per-player display timezone preference, country list limited to enabled countries for money features while everyone can still play free cups anywhere.
- **Per-country legal/tax/entity** items are a gate before enabling any country for paid features (plan §8 item 10).

## 4D. Payout automation (Paystack transfers)

- **Trigger and scope:** only payouts to Nigerian bank accounts through Paystack Transfers, only for withdrawals ≤ an automatic limit (start ₦10,000); larger ones, first-time accounts and anything flagged stay manual with the admin one-tap flow.
- **States** on `withdrawal_requests`: add `processing` and `failed` to the existing `pending | paid | rejected`; store `transfer_code`, `transfer_reference`, `attempts`, `failure_reason`.
- **Flow:** admin (or an auto-approval rule) moves a request to `processing` → the server initiates a transfer with an idempotent reference (`buildTransferReference(withdrawalId)` exists) → Paystack **webhook** `transfer.success` → `paid`; `transfer.failed`/`transfer.reversed` → `failed` (the debited wallet amount is refunded exactly as rejection does today, or retried by an admin). The webhook branch removed earlier is **re-added, with signature verification and idempotency**, and is the only place that marks an automated payout `paid`.
- **Safety:** account-name match using `resolveAccount()` before the first transfer to a recipient; per-player and global daily limits; a **kill switch** (`platform_settings.payouts_auto_enabled`) that every admin can flip; a balance check before transfer; two-person approval above a higher limit (second admin must confirm); daily **reconciliation** view (requests vs transfers vs Paystack balance) and alerts for stuck `processing` (> 30 min); Paystack OTP/approval settings documented for the account.
- **KYC:** unchanged (disabled for minors without BVN); automation does not widen eligibility — the existing withdrawal rules still decide who can request.
- **Payout timer and make-good** (Spec 1c) keep working: the clock still runs from the request.

## 5. Security, privacy and compatibility

- Sponsor contact data is staff-only; the public projection exposes only name/logo/website of *active* sponsors.
- Delivery reports are aggregates with minimum cell sizes and an unguessable, revocable token; `noindex`; no player identifiers.
- The audience pack enforces thresholds in code with tests; no age-band or campus figures below the cell limits.
- Inquiry form: rate-limited, validated, honeypot; emails go only to staff addresses from settings.
- **Money:** 4A records money but moves none (sponsors pay outside the platform; the ledger row is a record). 4C-expand and 4D change money flows and are strictly gated, staging-rehearsed, idempotent, and ship behind kill switches/flags.
- Mobile: no mobile contract changes in 4A/4B; 4C-expand adds `currency` to wallet/cup payloads (additive, with `npm run openapi`) and needs the Flutter app updated before enabling a non-NGN country.

## 6. Testing

- Unit: package/stage transitions; `getAudiencePack()` threshold rules (cells at, below and above limits; zero data); `formatMoney` parity with `formatNaira` for NGN across all existing test vectors; the Paystack adapter produces byte-identical requests to the current functions (golden fixtures); `payment_countries` selection; currency-mismatch rejection in every money RPC (SQL tests); transfer state machine, idempotent webhook handling, automatic-limit and name-match rules, kill switch, reconciliation maths, two-person approval.
- SQL assertions on staging for each migration (RLS, uniqueness, backfills, constraint behavior).
- Rehearsals: sponsored-cup end-to-end (deal paid → ledger row → publish → "Powered by" → delivery report); a throwaway payout through Paystack **test mode** keys (`isTestModeKey()` exists) including a failed and a reversed transfer; a currency-mismatch attempt.
- `npx vitest run`, `npm run lint`, `npm run build`; `npm run openapi` when mobile payloads change.

## 7. Rollout

- **4A/4B:** after the gate, ship the admin pipeline first, then `/sponsors` and the media kit; run the **first sponsored cup manually** (deal record, ledger row, "Powered by") before announcing the page widely.
- **4C-prep:** ship anytime as a refactor with no visible change; **4C-expand:** only after the user confirms the trigger and the legal/provider checks.
- **4D:** staging with Paystack test keys → production with the kill switch **off**, enable for a handful of known recipients with a ₦2,000 limit, raise slowly; keep the manual path fully working throughout.

## 8. Risks

- **Selling before proof:** a weak first sponsor experience harms every later deal. Mitigation: gates, honest numbers, and a delivery report from day one.
- **Brand/safety mismatch** with a minor-heavy audience: the policy list and staff approval of every sponsor/creative.
- **Small-cell disclosure** from aggregates with few players: thresholds in code, tests, and "—" for small cells.
- **Currency migration** touches every money path; mitigated by the gate, the whole-major-unit decision (no 100× rescale), additive columns with `NGN` defaults, and rehearsal on staging.
- **Automation errors** (double payout, wrong account): idempotent references, name-match, limits, kill switch, two-person approval, reconciliation, and keeping the manual path.
- **Regulatory** (payment licensing per country, advertising rules, data protection): all are lawyer items before the corresponding part ships.

## 9. Measures

Leads per month, lead → paid conversion, average deal size, delivery-report views, sponsored-cup fill rate vs non-sponsored; share of payouts automated, median request → paid time, failed/reversed transfer rate, reconciliation differences; (4C) players and cups per country, payment success rate per provider.

## 10. Open questions

1. **Representation:** accept "whole major units + `currency`" for 4C (revising the earlier "minor units" note)?
2. **Package prices:** start with the ranges above, or do you already have numbers in mind from conversations with possible sponsors?
3. **First sponsor targets:** which local businesses (data/airtime resellers, phone shops, gaming cafés, wallet apps) are you able to approach first?
4. **Brand policy:** accept the excluded categories (betting, alcohol, tobacco, adult, predatory lending, political)?
5. **Automatic payout limit:** start at ₦10,000 and two-person approval above ₦50,000?
6. **Second country:** is there a country you expect to open first (Ghana?), so the provider checks can start early?

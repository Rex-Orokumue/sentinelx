# Rebuild plan: index of specs and plans (build order)

Each row is a **spec** (what and why) with its **plan** (task-by-task how). Build in this order. Every plan starts with a Task 0 that checks the repo still matches the plan and asks the product questions listed at the end of its spec; the specs' defaults apply if a question is unanswered.

| # | Spec | Plan | What it delivers | Gate |
|---|---|---|---|---|
| 0 | `specs/2026-12-27-measure-and-tidy-design.md` | `plans/2026-12-27-measure-and-tidy.md` | Events, growth dashboard, health and cron heartbeats, test-cup tagging, timezone constant | none, build first |
| 1a | `specs/2026-12-28-fixture-scheduling-design.md` | `plans/2026-12-28-fixture-scheduling.md` | Agree-a-time, windowed check-in, reminders, Match Room card | Spec 0 |
| 1b | `specs/2026-12-28-deadlines-walkovers-confirm-to-play-design.md` | `plans/2026-12-28-deadlines-walkovers-confirm-to-play.md` | Round deadlines, walkover proposals, confirm-to-play, waitlist | Specs 0, 1a |
| 1c | `specs/2026-12-28-admin-speed-and-promo-kit-design.md` | `plans/2026-12-28-admin-speed-and-promo-kit.md` | Today queue, payout timer and make-good, templates, promo kit, finance | Spec 0 |
| 2 | `specs/2026-12-29-the-face-and-growth-loops-design.md` | `plans/2026-12-29-the-face-and-growth-loops.md` | New homepage and cup page, age band and campus, share cards, `/join`, per-game SEO, clips | Specs 0 to 1c |
| 3 | `specs/2026-12-30-host-pilot-design.md` | `plans/2026-12-30-host-pilot.md` | Hosts, per-cup authorization, ledger and host share, host pages | Specs 0 to 2 |
| 4 | `specs/2026-12-31-sponsors-and-scale-design.md` | `plans/2026-12-31-sponsors-and-scale.md` | Sponsors, audience pack, multi-currency layer, payout automation | Per-part gates inside the plan |

Rules that apply to every plan: develop on the session branch, database work on staging only, timestamped migrations, unpiped `npx vitest run` + `npm run lint` + `npm run build` before every push, and stop and ask whenever a step touches production data, RLS/grants, auth or money in a way the plan doesn't describe.

Not yet decided and left to a lawyer or accountant: guardian rules for under-18 payouts, WhatsApp number visibility for minors, wager caps for minors, Exchange age limits, the host agreement, sponsor disclosure wording, and per-country payment and tax rules. See the legal list in the rebuild plan.

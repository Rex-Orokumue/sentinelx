# Growth page clarity: totals, trends and plain wording

Draft 2027-01-02. Rex asked for it to be built the same day (build on this branch). Changes from the draft while building:
the page has no translation keys (it is English only), so no `messages/` changes; the "started-only" entry figure is not built,
because the Data checks panel removes the cause; totals come from the new `v_user_totals` view.

**Why:** the first live read of `/admin/growth` (Spec 0) left admins unable to explain the page. Three concrete problems
came out of that read:

1. There is **no registered-users total**. Only "new sign-ups" (confirmed accounts, per week) and a funnel are shown.
2. **"Entered within 7 days" (45%) and the funnel's "Entered within 7 days" (3.7%) use different weeks** but carry the
   same label. The card uses the last 4 *settled* weeks (23 Nov to 20 Dec); the funnel uses the last 4 calendar weeks
   (7 Dec to now), two of which are still inside their 7-day window. Both are arithmetically right; together they look
   like a bug.
3. The **Cups list, cadence and the entry figures can disagree** when tournament data is wrong. Production had a
   completed cup dated 2027-12-20 (a year typo), so `v_cup_fill` and `v_cup_cadence` (which require
   `tournament_start <= now()`) dropped it while the sign-up card still counted its 8 entries. A stale status
   (`registration_open` on a cup that started in September) sits in the same family.

**Goals**
- Add a clear **Totals** strip: registered accounts, confirmed accounts, profile completed, entered at least one cup,
  and active this week, all with one-line definitions.
- Give every figure one plain-English line saying what it counts, what it leaves out, and which dates it covers, printed
  on the card itself (no separate explainer block at the bottom).
- Use **one week set per section** and print it in the section subtitle (for example "Sign-ups from 23 Nov to 20 Dec").
  The funnel and the "entered within 7 days" card must read the same weeks, or say explicitly that they do not.
- Add graphs: weekly sign-ups and entries (last 12 weeks), cup fill per cup, and a retention bar (0, 1, 2, 3, 4+ cups).
- Add a **Data checks** panel that lists records which would make the page misleading (see below), so a typo is visible
  instead of silently changing the numbers.

**Non-goals:** the wider admin console (site, database and service health, customer tools); that is a separate spec,
noted in project memory. No new tracking events, no change to what is collected, no change to the privacy wording. No
changes to payments, scores or brackets.

## Design

**Totals.** New read-only view `v_user_totals` (security invoker, same revoke pattern as the other Spec 0 views) built
on `analytics_auth_users()`:
`registered` (all auth users), `confirmed`, `profile_completed`, `entered_any` (paid, non-test cup), `active_7d`
(`last_sign_in_at` in the last 7 days). Test cups stay excluded, as elsewhere.

**One week set.** Define "settled weeks" once in `lib/admin/growth.ts` and use it for both the card and the funnel. The
funnel gains a second, clearly labelled row "Still open (not counted)" for the weeks whose 7-day window has not closed,
so recent sign-ups remain visible without dragging the rate down.

**Entered means started, or says otherwise.** Default: the entry rate counts paid or waived entries to any non-test,
non-draft, non-cancelled cup, and the card says "entered a cup (including cups not yet started)". A second line shows
the subset that entered a cup that has started. (Open question 1.)

**Graphs.** Server-rendered inline SVG bars and lines, no new dependency (`package.json` has no chart library, and Spec 0
avoided client JS on this page). Mobile first: one column at 375px, legible at that width, with the value printed on
each bar and a text table underneath for screen readers.

**Data checks panel.** Read-only query results shown as a short list, empty state "Nothing to fix":
- a cup whose `tournament_start` is more than 60 days in the future, or before 2024 (catches the 2027 typo);
- a cup whose status is `registration_open` or `draft` but whose start date has passed by more than 7 days;
- a `completed` cup with a start date in the future;
- a cup with no `tournament_start`;
- a cup with paid entries that is excluded from the Cups list, with the reason.
Each row links to that cup's admin page. The panel only reports; it never edits.

**Wording.** Every label is rewritten once. The page is English only. The card format: title, big number, "counts: …", "covers: …".

## Files expected to change
`lib/admin/growth.ts` (+ `growth.test.ts`), `app/[locale]/admin/growth/page.tsx`, a new small chart component under
`components/admin/`, one new timestamped migration for `v_user_totals` and the data-check
view, and a rollback in `supabase/rollbacks/`.

## Release
Apply the migration (staging first, then production by hand per `docs/ops/production-handoff.md`) before deploying the
code that reads it. The page must degrade to the old sections if the view is missing, not return a 500.

## Open questions and defaults
1. Should "entered" count cups that have not started? **Default: yes, labelled as such, with the started-only figure
   shown beside it.**
2. Targets (70% entered within 7 days, 20 sign-ups a week, 24 average entries) are unchanged. **Default: keep them.**
3. Show "registered" including unconfirmed accounts? **Default: yes, with confirmed directly beside it, because the gap
   between the two is itself a signal.**
4. Data fixes (Cup 4's year, Premier League 3's status) are made by an admin in the tournament editor, not by this work.
   **Default: the panel reports, a person fixes.**
5. Charts: inline SVG (default) or add a charting library. **Default: inline SVG.**

## Tests
Unit tests for the settled-week selection (including a week on the boundary), the totals mapping, and each data check;
a page test that the empty state renders; the existing translation and write-path tests stay green.

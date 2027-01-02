# Spec 0: production steps, in order

Apply the SQL in the production SQL editor. **Apply every migration before running the "Build for cPanel" workflow.** The new code reads `tournaments.is_test`, and the sitemap is generated during the build, so a build made too early ships a sitemap with no cups or matches.

**`20261228090000_measure_and_tidy.sql` cannot be re-run.** Apply it once. Run the whole file as one batch, so a failure leaves nothing behind.

First, confirm the SX Coins column that `main` already relies on is there (read-only; expect one row, default `true`):

```sql
select column_name, data_type, column_default
from information_schema.columns
where table_schema = 'public' and table_name = 'tournaments' and column_name = 'accepts_coins';
```

1. `supabase/migrations/20261228100000_lock_expire_unconfirmed_signups.sql` (independent; already applied)
2. `supabase/migrations/20261228090000_measure_and_tidy.sql` (once only)
3. `supabase/migrations/20261228110000_cap_analytics_events.sql`
4. `supabase/migrations/20261228120000_register_cron_heartbeats.sql`
5. `supabase/migrations/20261228130000_is_test_admin_only.sql`
6. `supabase/migrations/20270102090000_analytics_events_age_only_prune.sql`: the second change to the events clean-up. Apply it once, after step 3, and never run step 3 again afterwards (that would leave two clean-up functions and the nightly job would fail).
7. Run the build workflow and deploy.
8. Run [post-deploy-checks.md](post-deploy-checks.md).
9. Mark the dry run as a test cup. Do this only after step 7, or old links to its result posts break. First read [Before marking the dry run as a test cup](#before-marking-the-dry-run-as-a-test-cup).

   ```sql
   update public.tournaments set is_test = true
   where id = (select id from public.tournaments where title ilike '%dry run%')
   returning title, status, is_test;
   ```

   It must return exactly one row with the expected title. If two titles match, it errors and changes nothing. This hides the cup; it does not undo any results, stats or coins the dry run recorded on players. The sitemap drops it at the next build, so run the build workflow and deploy once more.

Rollbacks are in `supabase/rollbacks/`. Roll the app back first, then run them newest first. The signup lockdown (step 1) has none.

SQL run in the editor is not recorded in Supabase's migration history, so do not use `supabase db push` on production without marking these as applied first.

## Blockers: nothing goes to production until these are done

- [ ] A production database backup has been taken and confirmed. No migration and no deploy before this.
- [x] `main` is merged into this branch, including the per-tournament SX Coins setting (PR #13).
- [ ] A lawyer has reviewed the privacy page wording.

## Lawyer must confirm

- **Legal basis for the WhatsApp number.** The page now gives "Contract performance" for arranging fixtures and contacting players (the number is required at profile completion and registration), and "consent" only for optional updates. It previously gave consent for everything. The table under "how we use your data" and the "Withdraw consent" line both follow this.
- **The visit cookie and event log** (`sx_aid`) wording.
- **The French and Pidgin text** should be read by someone who speaks each.

## Before marking the dry run as a test cup

Look at what it touched. Hiding the cup does not undo SX Score, wins or coins already recorded.

```sql
select t.title,
  (select count(*) from public.tournament_registrations r where r.tournament_id = t.id) as entrants,
  (select count(*) from public.matches m where m.tournament_id = t.id) as matches,
  (select count(*) from public.sx_score_events e join public.matches m on m.id = e.match_id where m.tournament_id = t.id) as score_events,
  (select count(distinct e.player_id) from public.sx_score_events e join public.matches m on m.id = e.match_id where m.tournament_id = t.id) as players_scored
from public.tournaments t where t.title ilike '%dry run%';
```

**Hiding a cup does not undo the SX Score events it created.** Players keep those points. To list who was affected:

```sql
select t.title, p.username, count(*) as events, sum(e.points_delta) as net_points, p.sx_score as score_now
from public.sx_score_events e
join public.matches m on m.id = e.match_id
join public.tournaments t on t.id = m.tournament_id
join public.profiles p on p.id = e.player_id
where t.title ilike '%dry run%'
group by t.title, p.id, p.username, p.sx_score
order by net_points desc;
```

It counts only events tied to one of the cup's matches.

## Services that receive player data

From the production environment-variable list (names only, checked by the owner on 2027-01-02). The key names are settings on the production server; never write their values here.

| Service | Receives | Switched on by | In production | On the privacy page |
|---|---|---|---|---|
| Supabase | Account and site data, files, sign-in | `NEXT_PUBLIC_SUPABASE_URL` | set | yes |
| Listed Hosting | Web requests, server logs | the host itself | set | yes |
| Paystack | Payment and bank account details | `PAYSTACK_SECRET_KEY` | set | yes |
| Firebase | Push tokens and messages; the service worker loads scripts from gstatic.com | `FIREBASE_SERVICE_ACCOUNT_JSON`, `NEXT_PUBLIC_FIREBASE_*` | set | yes |
| Google sign-in | Sign-in to this site | enabled in Supabase Auth | switched on | yes |
| Groq | Support chat messages | `GROQ_API_KEY` | set | yes (support chat section) |
| Resend | Email address and message | `RESEND_API_KEY` | set | yes |
| Zolarux | Buyer and seller IDs, listing and price | `ZOLARUX_INITIATE_URL` | set | yes |
| YouTube | IP address and browser details of viewers | always, on pages with video | used | yes |
| Termii | Phone number and notification text | `TERMII_API_KEY` | **not set** | no |
| Meta (WhatsApp Cloud API) | Phone number and verification code | `META_WHATSAPP_TOKEN` | **not set** | no |

**Termii and Meta are not configured in production.** If either is switched on, update the privacy page first: add it to the processors list and change the sentences that say WhatsApp notifications and verification codes are not switched on.

The WhatsApp community link and share links are only web addresses that open when a player taps them. Still to check: which mail provider Supabase Auth uses for sign-up and password emails (Supabase dashboard, Auth SMTP settings). If it is not Resend, add it.

## WhatsApp wording removed while Termii and Meta are off

Put these back (and update `lib/analytics/whatsapp-claims.test.ts` and the privacy page) when the service behind them is switched on.

| Language | Key in `messages/` | Previous text |
|---|---|---|
| `en` | `auth.phoneStep.subtitle` | `We'll send a 6-digit code on WhatsApp so we can reach you about fixtures and results.` |
| `en` | `tournamentGuide.registeringList` | `<li>Go to Tournaments → find an open tournament → click Register</li><li>Choose your coin discount option (if available)</li><li>Complete payment via Paystack (or confirm free entry if using full coin discount)</li><li>You'll receive a WhatsApp confirmation if you have a number saved in Settings</li>` |
| `en` | `tournamentGuide.afterRegP2` | `Set a reminder. SentinelX will send a WhatsApp reminder 1 hour before your match if notifications are enabled.` |
| `en` | `howItWorks.step3Body` | `Once registration closes, admin generates the bracket. You'll see your fixture (who you're playing and when) on your Player Dashboard. You'll also receive a match reminder on WhatsApp if you've added your number in Settings.` |
| `fr` | `auth.phoneStep.subtitle` | `Nous enverrons un code à 6 chiffres sur WhatsApp afin de pouvoir vous joindre au sujet des matchs et des résultats.` |
| `fr` | `tournamentGuide.registeringList` | `<li>Allez dans Tournois → trouvez un tournoi ouvert → cliquez sur S'inscrire</li><li>Choisissez votre option de réduction en coins (si disponible)</li><li>Effectuez le paiement via Paystack (ou confirmez l'entrée gratuite si vous utilisez la réduction totale en coins)</li><li>Vous recevrez une confirmation WhatsApp si vous avez enregistré un numéro dans les Paramètres</li>` |
| `fr` | `tournamentGuide.afterRegP2` | `Définissez un rappel. SentinelX enverra un rappel WhatsApp 1 heure avant votre match si les notifications sont activées.` |
| `fr` | `howItWorks.step3Body` | `Une fois les inscriptions closes, l'administrateur génère le tableau. Vous verrez votre match (contre qui vous jouez et quand) sur votre tableau de bord joueur. Vous recevrez aussi un rappel de match sur WhatsApp si vous avez ajouté votre numéro dans les Paramètres.` |
| `pcm` | `auth.phoneStep.subtitle` | `We go send 6-digit code for WhatsApp so we fit reach you about fixtures and results.` |
| `pcm` | `tournamentGuide.registeringList` | `<li>Go Tournaments → find open tournament → click Register</li><li>Choose your coin discount option (if e dey available)</li><li>Complete payment through Paystack (or confam free entry if you dey use full coin discount)</li><li>You go receive WhatsApp confirmation if you save number for Settings</li>` |
| `pcm` | `tournamentGuide.afterRegP2` | `Set reminder. SentinelX go send WhatsApp reminder 1 hour before your match if notification don enable.` |
| `pcm` | `howItWorks.step3Body` | `Once registration close, admin go generate di bracket. You go see your fixture (who you dey play and wetin time) for your Player Dashboard. You go also receive match reminder for WhatsApp if you don add your number for Settings.` |

Two lines are written into components (English only):

| File | Previous text |
|---|---|
| `components/onboarding/PhoneVerifyForm.tsx` | `Enter the 6-digit code we sent on WhatsApp.` |
| `components/settings/NotificationPrefsForm.tsx` | `Sent to your WhatsApp number: <number>`, or `No WhatsApp number set — notifications are paused.` |

Which service each needs: phone verification (`phoneStep`, the code form) needs Meta; confirmations and reminders need Termii.

Left as they are, because staff send these messages by hand: the waitlist line ("We'll reach out on WhatsApp if a spot opens up") and the buy-request line.

## Compare with the planning numbers

After the migrations, run this read-only query. The planning numbers were 204 sign-ups, 118 entered, 43 repeat, 15 with 4 or more and 86 never entered. New activity since then, and test cups, account for differences; anything else needs explaining. (`entered` counts paid or waived entries.)

```sql
select
  (select count(*) from public.analytics_auth_users()) as registered,
  (select count(email_confirmed_at) from public.analytics_auth_users()) as confirmed,
  (select sum(players) from public.v_repeat_play where cups_entered >= 1) as entered,
  (select sum(players) from public.v_repeat_play where cups_entered >= 2) as repeat_players,
  (select sum(players) from public.v_repeat_play where cups_entered >= 4) as four_plus,
  (select sum(players) from public.v_repeat_play where cups_entered = 0) as never_entered;
```

## Still open

- The privacy page wording about the visit cookie and event log (`sx_aid`) is **pending legal review**. It ships with the code, so the cookie is never live without it.
- After deploying, set up the uptime monitor and record the backup settings: [uptime-and-backups.md](uptime-and-backups.md).

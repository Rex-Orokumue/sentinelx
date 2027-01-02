import type { Metadata } from 'next'
import { createAdminClient } from '@/lib/supabase/admin'
import { requireAdmin } from '@/lib/admin/auth'
import { GROWTH_TARGETS, loadGrowth } from '@/lib/admin/growth'
import { PLATFORM_TIMEZONE } from '@/lib/time/zone'
import Link from 'next/link'
import { FillBars, RetentionBars, WeeklyBars } from '@/components/admin/GrowthCharts'

export const metadata: Metadata = { title: 'Growth · Admin · SentinelX' }

const day = (value: string | null) =>
  value
    ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: PLATFORM_TIMEZONE }).format(new Date(value))
    : '—'
const percent = (value: number | null) => (value === null ? '—' : `${value}%`)
const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : null)

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <div>
      <h2 className="text-base font-bold text-white">{title}</h2>
      {note && <p className="mt-1 text-xs text-slate-500">{note}</p>}
      <div className="mt-3">{children}</div>
    </div>
  )
}

function Grid({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{children}</div>
}

function Card({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
      <p className="text-[11px] uppercase text-slate-500">{label}</p>
      <p className="font-display text-2xl font-black text-white">{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
    </div>
  )
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-2xl border border-slate-800 bg-slate-900/50 p-6 text-center text-sm text-slate-500">{children}</p>
}

export default async function AdminGrowthPage() {
  await requireAdmin()
  const s = await loadGrowth(createAdminClient())
  const players = s.retention.never + s.retention.one + s.retention.two + s.retention.three + s.retention.fourPlus

  return (
    <section className="space-y-8">
      <Section title="Totals" note="All accounts to date. Test cups are left out of the entry count.">
        {s.totals ? (
          <Grid>
            <Card label="Registered" value={s.totals.registered} hint="Everyone who created an account, confirmed or not." />
            <Card label="Confirmed" value={s.totals.confirmed} hint={`${percent(pct(s.totals.confirmed, s.totals.registered))} of registered confirmed their email.`} />
            <Card label="Profile completed" value={s.totals.profileCompleted} hint={`${percent(pct(s.totals.profileCompleted, s.totals.confirmed))} of confirmed.`} />
            <Card label="Entered a cup" value={s.totals.enteredAny} hint={`${percent(pct(s.totals.enteredAny, s.totals.confirmed))} of confirmed. Paid or fee-waived.`} />
            <Card label="Signed in this week" value={s.totals.active7d} hint="Last sign-in within 7 days." />
          </Grid>
        ) : (
          <Empty>Totals are not available yet. Apply the latest database migration.</Empty>
        )}
      </Section>

      <Section title="This week" note={`Week from ${day(s.weekStart)}. Test cups are left out.`}>
        <Grid>
          <Card label="Playing active" value={s.thisWeek.playingActive} hint="Players who checked in or submitted a result this week. The target metric." />
          <Card label="Entered active" value={s.thisWeek.enteredActive} hint="Players who played, plus players who paid an entry this week." />
          <Card
            label="New sign-ups"
            value={s.thisWeek.signups}
            hint={`Confirmed accounts created this week. Last week ${s.thisWeek.signupsLastWeek}. Target ${GROWTH_TARGETS.weeklySignups.target} a week (was ~${GROWTH_TARGETS.weeklySignups.baseline}).`}
          />
          <Card
            label="Entered within 7 days"
            value={percent(s.thisWeek.enteredWithin7dPct)}
            hint={`Of accounts created ${s.funnel.from ? `${day(s.funnel.from)} to ${day(s.funnel.to)}` : 'in the last 4 finished weeks'}, the share that entered a cup within 7 days. Target ${GROWTH_TARGETS.enteredWithin7dPct.target}% (was ${GROWTH_TARGETS.enteredWithin7dPct.baseline}%).`}
          />
        </Grid>
      </Section>

      <Section
        title="Sign-ups and entries by week"
        note="Last 12 weeks, counted by the week the account was created."
      >
        {s.series.length === 0 ? <Empty>No sign-ups yet.</Empty> : <WeeklyBars points={s.series} />}
      </Section>

      <Section
        title="Funnel"
        note={
          s.funnel.from
            ? `Accounts created ${day(s.funnel.from)} to ${day(s.funnel.to)} (${s.funnel.weeks} finished weeks, the same weeks as the card above).`
            : 'No sign-up week has finished its 7 days yet.'
        }
      >
        {s.funnel.signupStarts + s.funnel.confirmed === 0 ? (
          <Empty>No sign-ups in this window.</Empty>
        ) : (
          <>
            <Grid>
              <Card
                label="Started sign-up"
                value={s.funnel.signupStarts}
                hint={s.eventsSince ? `Counted from visit events, collected since ${day(s.eventsSince)}.` : 'Counted from visit events. None collected yet.'}
              />
              <Card label="Confirmed accounts" value={s.funnel.confirmed} hint={`${percent(s.funnel.confirmedPct)} of starts`} />
              <Card label="Profile completed" value={s.funnel.profileCompleted} hint={`${percent(s.funnel.profileCompletedPct)} of confirmed`} />
              <Card label="Entered within 7 days" value={s.funnel.enteredWithin7d} hint={`${percent(s.funnel.enteredPct)} of confirmed`} />
            </Grid>
            <p className="mt-3 text-xs text-slate-400">
              Still open, not counted above: {s.funnel.stillOpen.confirmed} newer confirmed accounts, {s.funnel.stillOpen.entered} of them
              already entered. Their 7 days are not over.
            </p>
          </>
        )}
      </Section>

      <Section
        title="Cups"
        note={`Last 8 started. Average entries ${s.avgEntrants ?? '—'}, target ${GROWTH_TARGETS.entrantsPerCup.target} (was ${GROWTH_TARGETS.entrantsPerCup.baseline}).`}
      >
        {s.cups.length === 0 ? (
          <Empty>No cups have started yet.</Empty>
        ) : (
          <div className="space-y-2">
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
              <FillBars cups={[...s.cups].reverse()} />
            </div>
            {s.cups.map((cup) => (
              <div key={cup.id} className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
                <p className="break-words font-bold text-white">{cup.title}</p>
                <p className="mt-1 text-sm text-slate-400">
                  {day(cup.startsAt)} · {cup.entrants}
                  {cup.maxPlayers ? `/${cup.maxPlayers}` : ''} entries · {percent(cup.fillPct)} full · {percent(cup.returningPct)} returning
                  {cup.first48h === null ? '' : ` · ${cup.first48h} in the first 48h`}
                </p>
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section title="Retention" note="Players by number of cups entered.">
        {players === 0 ? (
          <Empty>No players yet.</Empty>
        ) : (
          <>
          <div className="mb-3 rounded-2xl border border-slate-800 bg-slate-900 p-4">
            <RetentionBars
              buckets={[
                { label: 'Never entered', count: s.retention.never },
                { label: '1 cup', count: s.retention.one },
                { label: '2 cups', count: s.retention.two },
                { label: '3 cups', count: s.retention.three },
                { label: '4 or more', count: s.retention.fourPlus },
              ]}
            />
          </div>
          <Grid>
            <Card
              label="Came back"
              value={percent(s.retention.repeatPct)}
              hint={`Of those who entered. Target ${GROWTH_TARGETS.repeatPct.target}% (was ${GROWTH_TARGETS.repeatPct.baseline}%).`}
            />
            <Card label="Never entered" value={s.retention.never} />
            <Card label="1 cup" value={s.retention.one} />
            <Card label="2 cups" value={s.retention.two} />
            <Card label="3 cups" value={s.retention.three} />
            <Card label="4 or more" value={s.retention.fourPlus} />
            <Card label="No profile, gone 30 days" value={s.profileGap.dormant} hint="Confirmed, never finished the profile." />
            <Card label="No profile, seen lately" value={s.profileGap.recent} hint="Signed in within 30 days." />
          </Grid>
          </>
        )}
      </Section>

      <Section title="Trust">
        {s.payout ? (
          <Grid>
            <Card
              label="Paid within 24h"
              value={percent(s.payout.within24hPct)}
              hint={`Requests from week of ${day(s.payout.weekStart)}. Target ${GROWTH_TARGETS.payoutWithin24hPct.target}%.`}
            />
            <Card label="Median payout" value={s.payout.medianHours === null ? '—' : `${s.payout.medianHours}h`} />
            <Card label="90th percentile" value={s.payout.p90Hours === null ? '—' : `${s.payout.p90Hours}h`} />
            <Card label="Disputes this week" value={s.disputesThisWeek} />
          </Grid>
        ) : (
          <>
            <Empty>{s.hasPayoutRequests ? 'No payout request is old enough to measure yet.' : 'No payout requests yet.'}</Empty>
            <p className="mt-3 text-sm text-slate-400">Disputes this week: {s.disputesThisWeek}</p>
          </>
        )}
        <p className="mt-2 text-xs text-slate-500">Test cups can’t be excluded from payout figures: withdrawals aren’t tied to a cup.</p>
      </Section>

      <Section title="Match times">
        {s.agreement ? (
          <Grid>
            <Card
              label="Fixtures with an agreed time"
              value={percent(s.agreement.agreedPct)}
              hint={`${s.agreement.agreed} of ${s.agreement.fixtures}, week of ${day(s.agreement.weekStart)}.`}
            />
            <Card
              label="Median hours to agree"
              value={s.agreement.medianHoursToAgree === null ? '—' : `${s.agreement.medianHoursToAgree}h`}
              hint={`${s.agreement.acceptedSets} of ${s.agreement.suggestionSets} suggestions accepted.`}
            />
            <Card label="Check-ins on time" value={percent(s.agreement.checkinInWindowPct)} hint="Sides, in agreed fixtures." />
            <Card
              label="No-shows when agreed"
              value={percent(s.agreement.noShowAgreedPct)}
              hint={`Without an agreed time: ${percent(s.agreement.noShowUnagreedPct)}.`}
            />
          </Grid>
        ) : (
          <Empty>No fixtures to measure yet.</Empty>
        )}
      </Section>

      <Section title="How cups ran">
        {s.running.length === 0 ? (
          <Empty>No cup has closed registration yet.</Empty>
        ) : (
          <ul className="space-y-2">
            {s.running.map((r) => (
              <li key={r.id} className="rounded-2xl border border-slate-800 bg-slate-900 p-4 text-xs text-slate-400">
                <p className="mb-1 text-sm font-bold text-white">{r.title}</p>
                <p>
                  {r.overrunDays === null ? 'Not finished' : `${r.overrunDays} days over plan`} · {r.fixtures} fixtures ·{' '}
                  {percent(r.playedInTimePct)} played by the deadline · {percent(r.noShowPct)} no-shows
                </p>
                <p>
                  Proposals: {r.proposalsConfirmed} confirmed, {r.proposalsOverridden} overridden ·{' '}
                  {r.hoursToResolve === null ? '—' : `${r.hoursToResolve}h`} from deadline to decision
                </p>
                <p>
                  Confirmation: {percent(r.confirmedPct)} of {r.asked} · {r.released} released · {r.refilled} of {r.offers}{' '}
                  waitlist offers taken
                </p>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Promotion" note="Last 8 weeks. Payout speed is under Trust, above.">
        <Grid>
          <Card
            label="Promo steps on time"
            value={percent(s.promo.onTimePct)}
            hint={`${s.promo.dueSteps} steps were due. On time means ticked by the end of the due day.`}
          />
          <Card label="Weeks with no new cup" value={s.weeksWithoutCup} hint="Of the last 8 finished weeks." />
          <Card label="Make-goods issued" value={s.makeGoods} hint="Coins paid for late withdrawals, all time." />
        </Grid>
      </Section>

      <Section title="Cadence">
        {s.cadence.daysSinceLastCup === null ? (
          <Empty>No cup has started yet.</Empty>
        ) : (
          <div
            className={`rounded-2xl border p-4 ${s.cadence.overdue ? 'border-amber-500/60 bg-amber-500/10' : 'border-slate-800 bg-slate-900'}`}
          >
            <p className="font-display text-2xl font-black text-white">{s.cadence.daysSinceLastCup} days</p>
            <p className="mt-1 text-sm text-slate-400">
              since the last cup started{s.cadence.overdue ? '. Time to schedule the next one.' : '.'}
            </p>
          </div>
        )}
      </Section>

      <Section title="Data checks" note="Records that can make the figures above misleading. Fix them in the tournament editor; this list only reports.">
        {s.dataIssues.length === 0 ? (
          <Empty>Nothing to fix.</Empty>
        ) : (
          <ul className="space-y-2">
            {s.dataIssues.map((issue) => (
              <li key={`${issue.id}-${issue.problem}`} className="rounded-2xl border border-amber-500/60 bg-amber-500/10 p-4 text-sm text-slate-300">
                <Link href={`/admin/tournaments/${issue.id}/edit`} className="font-bold text-white underline">{issue.title}</Link>
                <span className="block text-xs text-slate-400">{issue.problem}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <p className="text-xs text-slate-500">
        {s.eventsSince
          ? `Sign-up starts come from events, collected since ${day(s.eventsSince)}.`
          : 'Sign-up starts come from events. No sign-up events have been collected yet.'}{' '}
        Everything else comes from existing tables, with full history.
      </p>
    </section>
  )
}

import type { Metadata } from 'next'
import { createAdminClient } from '@/lib/supabase/admin'
import { requireAdmin } from '@/lib/admin/auth'
import { GROWTH_TARGETS, loadGrowth } from '@/lib/admin/growth'
import { PLATFORM_TIMEZONE } from '@/lib/time/zone'

export const metadata: Metadata = { title: 'Growth · Admin · SentinelX' }

const day = (value: string | null) =>
  value
    ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: PLATFORM_TIMEZONE }).format(new Date(value))
    : '—'
const percent = (value: number | null) => (value === null ? '—' : `${value}%`)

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
      <Section title="This week" note={`Week from ${day(s.weekStart)}. Test cups are left out.`}>
        <Grid>
          <Card label="Playing active" value={s.thisWeek.playingActive} hint="Checked in or submitted a result. The target metric." />
          <Card label="Entered active" value={s.thisWeek.enteredActive} hint="Also counts paid entries." />
          <Card
            label="New sign-ups"
            value={s.thisWeek.signups}
            hint={`Last week ${s.thisWeek.signupsLastWeek}. Target ${GROWTH_TARGETS.weeklySignups.target} a week (was ~${GROWTH_TARGETS.weeklySignups.baseline}).`}
          />
          <Card
            label="Entered within 7 days"
            value={percent(s.thisWeek.enteredWithin7dPct)}
            hint={`Last 4 finished sign-up weeks. Target ${GROWTH_TARGETS.enteredWithin7dPct.target}% (was ${GROWTH_TARGETS.enteredWithin7dPct.baseline}%).`}
          />
        </Grid>
        <dl className="mt-3 space-y-2 text-xs text-slate-400">
          <div>
            <dt className="font-bold text-slate-300">New sign-ups</dt>
            <dd>
              Accounts that confirmed their email, counted in the week they were created. Registrations never confirmed are not
              counted, so this reads lower than a count of everyone who registered.
            </dd>
          </div>
          <div>
            <dt className="font-bold text-slate-300">Entered within 7 days</dt>
            <dd>
              The share of those accounts with a confirmed entry to a cup (including fee-waived ones) within 7 days of creating
              the account. Test cups do not count. The figure above uses the last 4 sign-up weeks whose 7 days are over; the
              funnel also includes newer weeks, so it can read lower.
            </dd>
          </div>
        </dl>
      </Section>

      <Section title="Funnel" note={`Sign-up weeks from ${day(s.funnel.from)} to now.`}>
        {s.funnel.signupStarts + s.funnel.confirmed === 0 ? (
          <Empty>No sign-ups in this window.</Empty>
        ) : (
          <Grid>
            <Card
              label="Started sign-up"
              value={s.funnel.signupStarts}
              hint={s.eventsSince ? `from events (since collection began, ${day(s.eventsSince)})` : 'from events (since collection began). None yet.'}
            />
            <Card label="Confirmed accounts" value={s.funnel.confirmed} hint={`${percent(s.funnel.confirmedPct)} of starts`} />
            <Card label="Profile completed" value={s.funnel.profileCompleted} hint={`${percent(s.funnel.profileCompletedPct)} of confirmed`} />
            <Card label="Entered within 7 days" value={s.funnel.enteredWithin7d} hint={`${percent(s.funnel.enteredPct)} of confirmed`} />
          </Grid>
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
            {s.cups.map((cup) => (
              <div key={cup.id} className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
                <p className="break-words font-bold text-white">{cup.title}</p>
                <p className="mt-1 text-sm text-slate-400">
                  {day(cup.startsAt)} · {cup.entrants}
                  {cup.maxPlayers ? `/${cup.maxPlayers}` : ''} entries · {percent(cup.fillPct)} full · {percent(cup.returningPct)} returning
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

      <p className="text-xs text-slate-500">
        {s.eventsSince
          ? `Sign-up starts come from events, collected since ${day(s.eventsSince)}.`
          : 'Sign-up starts come from events. No sign-up events have been collected yet.'}{' '}
        Everything else comes from existing tables, with full history.
      </p>
    </section>
  )
}

import { PlayerName } from '@/components/shared/PlayerName'
import Link from 'next/link'
import type { BracketMatch } from '@/lib/tournaments/bracket'
import { formatFixtureDate } from '@/lib/format'
import { WhatsAppChip } from '@/components/shared/WhatsAppChip'
import { SideBadge } from '@/components/tournament/SideBadge'
import type { SideBadgeInfo } from '@/lib/tournaments/side-totals'

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  live:      { label: 'LIVE',      cls: 'bg-red-500/20 text-red-400 border-red-500/30' },
  scheduled: { label: 'UPCOMING',  cls: 'bg-slate-600/30 text-slate-300 border-slate-600/40' },
  completed: { label: 'FT',        cls: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' },
  disputed:  { label: 'DISPUTED',  cls: 'bg-amber-500/20 text-amber-400 border-amber-500/30' },
  cancelled: { label: 'CANCELLED', cls: 'bg-slate-700/40 text-slate-500 border-slate-700/50' },
  forfeited: { label: 'FORFEITED', cls: 'bg-slate-700/40 text-slate-400 border-slate-700/50' },
}

export function MatchCard({
  match,
  showGroup = false,
  contact,
  sides,
}: {
  match: BracketMatch
  showGroup?: boolean
  // Admin-only: pre-built wa.me links for the two players. Omitted on public
  // pages, which is what keeps player numbers out of the public bundle.
  contact?: { a: string | null; b: string | null }
  // Intergroup cups only, keyed by username.
  sides?: Record<string, SideBadgeInfo>
}) {
  const badge = STATUS_BADGE[match.status] ?? STATUS_BADGE.scheduled
  const hasScore = match.score_a != null && match.score_b != null
  const aWon = hasScore && match.score_a! > match.score_b!
  const bWon = hasScore && match.score_b! > match.score_a!
  const dateLabel = formatFixtureDate(match.scheduled_at, match.is_full_day)

  const card = (
    <Link
      href={`/matches/${match.id}?from=bracket`}
      className="block rounded-xl border border-slate-800 bg-slate-900 p-3 transition-colors hover:border-violet-500/40"
    >
      <div className="mb-2 flex items-center justify-between">
        <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}>
          {match.status === 'live' && (
            <span className="mr-1 inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-red-400" />
          )}
          {badge.label}
        </span>
        {showGroup && match.groupName && (
          <span className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
            {match.groupName}
          </span>
        )}
      </div>
      {dateLabel && <p className="mb-1.5 text-[11px] font-medium text-slate-500">{dateLabel}</p>}
      <PlayerRow name={match.playerA.name} username={match.playerA.username} score={match.score_a} win={aWon} side={sides?.[match.playerA.username ?? '']} />
      <PlayerRow name={match.playerB.name} username={match.playerB.username} score={match.score_b} win={bWon} side={sides?.[match.playerB.username ?? '']} />
    </Link>
  )

  if (!contact) return card

  // The chips sit outside the Link — an anchor cannot legally nest inside
  // another anchor, and tapping a player must open WhatsApp, not the match page.
  return (
    <div className="space-y-1.5">
      {card}
      <div className="flex flex-wrap gap-1.5">
        <WhatsAppChip name={match.playerA.name} url={contact.a} />
        <WhatsAppChip name={match.playerB.name} url={contact.b} />
      </div>
    </div>
  )
}

function PlayerRow({
  name,
  username,
  score,
  win,
  side,
}: {
  name: string
  username?: string | null
  score: number | null
  win: boolean
  side?: SideBadgeInfo
}) {
  return (
    <div className="flex items-center justify-between py-0.5">
      <span className={`truncate text-sm ${win ? 'font-bold text-white' : 'text-slate-300'}`}>{side && <span className="mr-1.5"><SideBadge side={side.side} sideName={side.sideName} /></span>}<PlayerName name={name} username={username} /></span>
      <span className={`ml-2 shrink-0 text-sm tabular-nums ${win ? 'font-bold text-white' : 'text-slate-400'}`}>
        {score ?? '–'}
      </span>
    </div>
  )
}

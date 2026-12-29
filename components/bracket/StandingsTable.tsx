import { PlayerName } from '@/components/shared/PlayerName'
import type { StandingRow } from '@/lib/tournaments/standings'
import { MovePlayerForm } from '@/components/admin/MovePlayerForm'
import { SideBadge } from '@/components/tournament/SideBadge'
import type { SideBadgeInfo } from '@/lib/tournaments/side-totals'

export function StandingsTable({
  groupName,
  rows,
  tournamentId,
  currentGroupId,
  groups,
  entryUnit,
  sides,
}: {
  groupName: string
  rows: StandingRow[]
  // Admin-only, staff-preview window: when all three are present, each row
  // gets a "move to another group" control. The public bracket page passes
  // none of these, so the column never renders there.
  tournamentId?: string
  currentGroupId?: string
  groups?: { id: string; name: string }[]
  // Admin-only, optional: 'squad' relabels the header "Squad" instead of
  // "Player". The public bracket page doesn't pass this yet.
  entryUnit?: string
  // Intergroup cups only, keyed by username. Also means nobody "qualifies", so
  // rows show their rank rather than the advancing tick.
  sides?: Record<string, SideBadgeInfo>
}) {
  const movable = Boolean(tournamentId && currentGroupId && groups && groups.length > 1)
  return (
    <div className="mb-6">
      <h3 className="mb-2 text-sm font-bold text-white">{groupName}</h3>
      <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-800 text-[11px] uppercase tracking-widest text-slate-500">
              <th className="whitespace-nowrap px-3 py-2.5 text-left">#</th>
              <th className="whitespace-nowrap px-2 py-2.5 text-left">{entryUnit === 'squad' ? 'Squad' : 'Player'}</th>
              <th className="whitespace-nowrap px-2 py-2.5 text-center">P</th>
              <th className="whitespace-nowrap px-2 py-2.5 text-center">W</th>
              <th className="whitespace-nowrap px-2 py-2.5 text-center">D</th>
              <th className="whitespace-nowrap px-2 py-2.5 text-center">L</th>
              <th className="whitespace-nowrap px-2 py-2.5 text-center">GF</th>
              <th className="whitespace-nowrap px-2 py-2.5 text-center">GA</th>
              <th className="whitespace-nowrap px-2 py-2.5 text-center">GD</th>
              <th className="whitespace-nowrap px-3 py-2.5 text-right">Pts</th>
              {movable && <th className="whitespace-nowrap px-3 py-2.5 text-right">Group</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const advancing = r.advancing && !sides
              const side = sides?.[r.username ?? '']
              return (
              <tr
                key={r.playerId}
                className={`border-b border-slate-800/50 last:border-0 ${advancing ? 'bg-emerald-500/[0.06]' : ''}`}
              >
                <td className="whitespace-nowrap px-3 py-2.5 font-bold text-slate-400">{advancing ? '✅' : r.rank}</td>
                <td className="whitespace-nowrap px-2 py-2.5 font-semibold text-white">{side && <span className="mr-1.5"><SideBadge side={side.side} sideName={side.sideName} /></span>}<PlayerName name={r.name} username={r.username} /></td>
                <td className="whitespace-nowrap px-2 py-2.5 text-center text-slate-400">{r.played}</td>
                <td className="whitespace-nowrap px-2 py-2.5 text-center text-slate-400">{r.wins}</td>
                <td className="whitespace-nowrap px-2 py-2.5 text-center text-slate-400">{r.draws}</td>
                <td className="whitespace-nowrap px-2 py-2.5 text-center text-slate-400">{r.losses}</td>
                <td className="whitespace-nowrap px-2 py-2.5 text-center text-slate-400">{r.goalsFor}</td>
                <td className="whitespace-nowrap px-2 py-2.5 text-center text-slate-400">{r.goalsAgainst}</td>
                <td className="whitespace-nowrap px-2 py-2.5 text-center text-slate-400">
                  {r.goalDiff > 0 ? `+${r.goalDiff}` : r.goalDiff}
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-right font-bold text-white">{r.points}</td>
                {movable && (
                  <td className="whitespace-nowrap px-3 py-2.5 text-right">
                    <MovePlayerForm
                      tournamentId={tournamentId as string}
                      playerId={r.playerId}
                      currentGroupId={currentGroupId as string}
                      groups={groups as { id: string; name: string }[]}
                    />
                  </td>
                )}
              </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

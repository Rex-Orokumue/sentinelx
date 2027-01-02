import { PlayerName } from '@/components/shared/PlayerName'
import Link from 'next/link'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { requireStaff } from '@/lib/admin/auth'
import { prefillScore, hasScoreMismatch } from '@/lib/matches/verify'
import { ResultReviewForms } from '@/components/admin/ResultReviewForms'
import { DeclareNoShowWinnerForm } from '@/components/admin/DeclareNoShowWinnerForm'
import { MarkBothNoShowForm } from '@/components/admin/MarkBothNoShowForm'
import { canMarkBothNoShow, mutualNoShowNotice } from '@/lib/matches/noshow-eligibility'
import { resolveBackLink } from '@/lib/nav/back-link'
import { checkInSummary, checkInVerdict, soleAttendee } from '@/lib/matches/check-in'
import { RosterAttendanceGrid, type SideInfo } from '@/components/admin/RosterAttendanceGrid'
import { MatchReportsPanel } from '@/components/admin/MatchReportsPanel'
import { StaffAgreedTimeForm } from '@/components/admin/StaffAgreedTimeForm'
import { StaffDeadlineForm } from '@/components/admin/StaffDeadlineForm'
import { ConfirmWalkoverButton } from '@/components/admin/ConfirmWalkoverButton'
import { formatDateTime } from '@/lib/format'
import type { ProposalReason } from '@/lib/matches/walkover-proposal'

export const metadata: Metadata = { title: 'Review · Admin · SentinelX' }

type ProfileRef = { id: string; username: string | null; display_name: string | null } | null
function nameOf(p: ProfileRef): string {
  return p?.display_name ?? p?.username ?? 'TBD'
}

// Server actions run under this page's route config. Confirming a result or
// closing/publishing a bracket does a long sequential chain (scores, events,
// advancement, notifications) that grows with roster size — a 4v4 final touches
// 8 players. 60 s is the most every Vercel plan allows; the platform default is
// shorter and a timeout here would cut an action off partway through.
export const maxDuration = 60

export default async function ReviewMatchPage({
  params,
  searchParams,
}: {
  params: { id: string }
  searchParams: { from?: string | string[] }
}) {
  await requireStaff()
  const supabase = createClient()
  const { data: mRaw } = await supabase
    .from('matches')
    .select(
      'id, status, agreed_at, play_by, resolution, admin_note, noshow_flagged_at, walkover_proposed_side, walkover_proposed_reason, tournament_id, team_a_id, team_b_id, ' +
        'player_a:profiles!matches_player_a_id_fkey(id, username, display_name), ' +
        'player_b:profiles!matches_player_b_id_fkey(id, username, display_name)',
    )
    .eq('id', params.id)
    .maybeSingle()
  if (!mRaw) notFound()
  const m = mRaw as unknown as {
    id: string
    status: string
    agreed_at: string | null
    play_by: string | null
    resolution: string | null
    admin_note: string | null
    noshow_flagged_at: string | null
    walkover_proposed_side: 'a' | 'b' | 'none' | null
    walkover_proposed_reason: ProposalReason | null
    tournament_id: string
    team_a_id: string | null
    team_b_id: string | null
    player_a: ProfileRef
    player_b: ProfileRef
  }

  // Reached from the global results queue, a tournament's results page, and the
  // no-show banner on its matches page — the back link follows whichever.
  const backLink = resolveBackLink(
    searchParams.from,
    {
      'tournament-results': {
        href: `/admin/tournaments/${m.tournament_id}/results`,
        label: 'Tournament results',
      },
      'tournament-matches': {
        href: `/admin/tournaments/${m.tournament_id}/matches`,
        label: 'Matches',
      },
    },
    { href: '/admin/results', label: 'Results queue' },
  )

  const { data: subs } = await supabase
    .from('match_results')
    .select('score_a, score_b, recording_url, screenshot_url, status, submitted_by')
    .eq('match_id', params.id)
    .order('created_at')

  const submissions = (subs ?? []) as {
    score_a: number
    score_b: number
    recording_url: string | null
    screenshot_url: string | null
    status: string
    submitted_by: string
  }[]

  // Signed URLs for each screenshot (service-role).
  const admin = createAdminClient()
  const withUrls = await Promise.all(
    submissions.map(async (s) => {
      let url: string | null = null
      if (s.screenshot_url) {
        const { data } = await admin.storage.from('match-evidence').createSignedUrl(s.screenshot_url, 3600)
        url = data?.signedUrl ?? null
      }
      return { ...s, signedUrl: url }
    }),
  )

  const s0 = submissions[0] ? { scoreA: submissions[0].score_a, scoreB: submissions[0].score_b } : null
  const s1 = submissions[1] ? { scoreA: submissions[1].score_a, scoreB: submissions[1].score_b } : null
  const prefill = prefillScore(s0, s1)
  const mismatch = hasScoreMismatch(submissions.map((s) => ({ scoreA: s.score_a, scoreB: s.score_b })))

  // Who marked themselves present. The decisive evidence when exactly one
  // side turned up — the case that used to be indistinguishable from a
  // mutual no-show.
  const { data: checkInRows } = await supabase
    .from('match_check_ins')
    .select('player_id, checked_in_at')
    .eq('match_id', params.id)
  const checkIns = (checkInRows ?? []) as { player_id: string; checked_in_at: string }[]
  const checkedInIds = new Set(checkIns.map((c) => c.player_id))

  type Name = { username: string | null } | { username: string | null }[] | null
  const usernameOf = (n: Name) => (Array.isArray(n) ? n[0] : n)?.username ?? 'Player'
  const { data: reportRows } = await supabase
    .from('match_reports')
    .select(
      'id, reason_code, note, resolved_at, resolution_note, ' +
        'reporter:profiles!match_reports_reporter_id_fkey(username), reported:profiles!match_reports_reported_id_fkey(username)',
    )
    .eq('match_id', params.id)
    .order('created_at')
  const reports = (
    (reportRows ?? []) as unknown as {
      id: string
      reason_code: string
      note: string | null
      resolved_at: string | null
      resolution_note: string | null
      reporter: Name
      reported: Name
    }[]
  ).map((r) => ({
    id: r.id,
    reporter: usernameOf(r.reporter),
    reported: usernameOf(r.reported),
    reason: r.reason_code,
    note: r.note,
    resolvedAt: r.resolved_at,
    resolutionNote: r.resolution_note,
  }))

  const isTeamMatch = !!(m.team_a_id || m.team_b_id)
  let playerA = nameOf(m.player_a)
  let playerB = nameOf(m.player_b)
  let sideA: SideInfo | null = null
  let sideB: SideInfo | null = null

  if (isTeamMatch) {
    const squadIds = [m.team_a_id, m.team_b_id].filter((id): id is string => id != null)
    const { data: squads } = await supabase.from('squads').select('id, name').in('id', squadIds)
    const nameBySquad = new Map((squads ?? []).map((s) => [s.id as string, s.name as string]))
    const { data: members } = await supabase
      .from('squad_members')
      .select('squad_id, player_id, profiles(username, display_name)')
      .in('squad_id', squadIds)

    const buildSide = (squadId: string | null): SideInfo | null => {
      if (!squadId) return null
      const roster = (members ?? [])
        .filter((mem) => mem.squad_id === squadId)
        .map((mem) => {
          const p = Array.isArray(mem.profiles) ? mem.profiles[0] : mem.profiles
          return {
            id: mem.player_id as string,
            name: p?.display_name ?? p?.username ?? 'Player',
            checkedIn: checkedInIds.has(mem.player_id as string),
          }
        })
      return { id: squadId, name: nameBySquad.get(squadId) ?? 'Squad', roster, anyCheckedIn: roster.some((r) => r.checkedIn) }
    }
    sideA = buildSide(m.team_a_id)
    sideB = buildSide(m.team_b_id)
    playerA = sideA?.name ?? 'TBD'
    playerB = sideB?.name ?? 'TBD'
  }

  const checkInState = {
    playerACheckedIn: isTeamMatch ? (sideA?.anyCheckedIn ?? false) : checkedInIds.has(m.player_a?.id ?? ''),
    playerBCheckedIn: isTeamMatch ? (sideB?.anyCheckedIn ?? false) : checkedInIds.has(m.player_b?.id ?? ''),
  }
  const verdict = checkInVerdict(checkInState)
  const sideAId = isTeamMatch ? m.team_a_id : (m.player_a?.id ?? null)
  const sideBId = isTeamMatch ? m.team_b_id : (m.player_b?.id ?? null)
  const { data: noShowReports } = await admin
    .from('match_noshow_reports')
    .select('id, reported_side, response_note, created_at')
    .eq('match_id', m.id)
    .order('created_at')
  const attendee = soleAttendee(checkInState, sideAId, sideBId)
  const attendeeName = attendee === sideAId ? playerA : attendee === sideBId ? playerB : null
  const mutualNoShow = mutualNoShowNotice({ status: m.status, resolution: m.resolution, adminNote: m.admin_note })
  const eligibleForMutualNoShow = canMarkBothNoShow({
    status: m.status,
    noshowFlaggedAt: m.noshow_flagged_at,
    submissionCount: submissions.length,
  })

  return (
    <section className="max-w-xl">
      <Link href={backLink.href} className="text-sm text-violet-400 hover:text-violet-300">
        ← {backLink.label}
      </Link>
      <h2 className="mb-1 mt-2 text-base font-bold text-white">
        <PlayerName name={playerA} username={m.player_a?.username} /> vs <PlayerName name={playerB} username={m.player_b?.username} />
      </h2>
      <p className="mb-4 text-xs text-slate-500">Status: {m.status}</p>

      <MatchReportsPanel reports={reports} />

      {mutualNoShow && (
        <p className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm font-semibold text-red-300">
          {mutualNoShow}
        </p>
      )}

      {m.admin_note && !mutualNoShow && (
        <p className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-300">
          Dispute note: {m.admin_note}
        </p>
      )}

      {mismatch && (
        <p className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm font-semibold text-amber-300">
          ⚠️ Players reported different scores — review the evidence carefully before confirming.
        </p>
      )}

      <div
        className={`mb-4 rounded-xl border p-3 text-sm ${
          verdict === 'one'
            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
            : 'border-slate-800 bg-slate-900 text-slate-400'
        }`}
      >
        <p className="text-[11px] font-bold uppercase tracking-widest text-slate-500">Check-in</p>
        <p className="mt-1">
          {verdict === 'one' ? (
            <>
              Only <span className="font-bold">{attendeeName}</span> checked in — their opponent never
              marked themselves present.
            </>
          ) : (
            checkInSummary(verdict, sideA, sideB)
          )}
        </p>
      </div>

      <h3 className="mb-2 text-[11px] font-bold uppercase tracking-widest text-slate-500">
        Submissions ({withUrls.length})
      </h3>
      <div className="mb-6 space-y-2">
        {withUrls.length === 0 ? (
          <p className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4 text-sm text-slate-500">
            No submissions — enter the official score below (e.g. a walkover) or chase the players.
          </p>
        ) : (
          withUrls.map((s, i) => (
            <div key={i} className="rounded-2xl border border-slate-800 bg-slate-900 p-4 text-sm">
              <p className="font-bold text-white">
                Reported {s.score_a} – {s.score_b}{' '}
                <span className="text-xs font-normal text-slate-500">({s.status})</span>
              </p>
              <div className="mt-1 flex gap-3 text-xs">
                {s.signedUrl && (
                  <a href={s.signedUrl} target="_blank" rel="noopener noreferrer" className="text-violet-400 hover:text-violet-300">
                    Screenshot →
                  </a>
                )}
                {s.recording_url && (
                  <a href={s.recording_url} target="_blank" rel="noopener noreferrer" className="text-violet-400 hover:text-violet-300">
                    Recording →
                  </a>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      <ResultReviewForms matchId={m.id} playerAName={playerA} playerBName={playerB} prefill={prefill} />

      {(m.status === 'scheduled' || m.status === 'live') && <StaffAgreedTimeForm matchId={m.id} agreedAt={m.agreed_at} />}
      {(m.status === 'scheduled' || m.status === 'live') && <StaffDeadlineForm matchId={m.id} playBy={m.play_by} />}

      {(noShowReports ?? []).length > 0 && (
        <div className="mb-4 space-y-2 rounded-2xl border border-slate-800 bg-slate-900 p-4">
          <h3 className="text-[11px] font-bold uppercase tracking-widest text-slate-500">No-show reports</h3>
          {(noShowReports ?? []).map((r) => (
            <div key={r.id} className="text-sm text-slate-300">
              <p>
                {r.reported_side === 'a' ? playerB : playerA} says {r.reported_side === 'a' ? playerA : playerB} did not show
                <span className="text-slate-500"> · {formatDateTime(r.created_at)} WAT</span>
              </p>
              <p className="text-xs text-slate-400">{r.response_note ? `Reply: ${r.response_note}` : 'No reply yet.'}</p>
            </div>
          ))}
        </div>
      )}
      {m.walkover_proposed_side && m.walkover_proposed_reason && (
        <div className="mb-4">
          <ConfirmWalkoverButton
            matchId={m.id}
            side={m.walkover_proposed_side}
            reason={m.walkover_proposed_reason}
            nameA={playerA}
            nameB={playerB}
          />
        </div>
      )}

      <RosterAttendanceGrid sideA={sideA} sideB={sideB} />

      {!(m.status === 'completed' && m.resolution === null) && (
        <div className="mt-4 space-y-4">
          <DeclareNoShowWinnerForm
            matchId={m.id}
            playerAId={sideAId ?? ''}
            playerAName={playerA}
            playerBId={sideBId ?? ''}
            playerBName={playerB}
          />
          {eligibleForMutualNoShow && <MarkBothNoShowForm matchId={m.id} />}
        </div>
      )}
    </section>
  )
}

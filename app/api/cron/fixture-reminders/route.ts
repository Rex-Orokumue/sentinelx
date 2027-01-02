import { createAdminClient } from '@/lib/supabase/admin'
import { notify } from '@/lib/notifications/notify'
import { notifyBoth } from '@/lib/notifications/send'
import { reminderKey, reminder60Key, reminder15Key, proposalNudgeKey, deadlineKey } from '@/lib/notifications/keys'
import { claimNotification } from '@/lib/notifications/claim'
import { PLATFORM_TIMEZONE } from '@/lib/time/zone'
import { isWithinReminderWindow } from '@/lib/notifications/window'
import { SITE_URL } from '@/lib/seo/site'
import { matchRosters } from '@/lib/tournaments/squad-roster'
import { withHeartbeat } from '@/lib/ops/with-heartbeat'

type NameRef =
  | { display_name: string | null; username: string | null }
  | { display_name: string | null; username: string | null }[]
  | null
function nameOf(x: NameRef): string {
  const r = Array.isArray(x) ? x[0] ?? null : x
  return r?.display_name ?? r?.username ?? 'Player'
}
type SquadRef = { name: string; captain_id?: string } | { name: string; captain_id?: string }[] | null
function squadNameOf(x: SquadRef): string {
  const r = Array.isArray(x) ? x[0] ?? null : x
  return r?.name ?? 'Squad'
}
type TitleRef = { title: string } | { title: string }[] | null
function titleOf(x: TitleRef): string {
  const r = Array.isArray(x) ? x[0] ?? null : x
  return r?.title ?? 'the tournament'
}

type ReminderRow = {
  id: string
  scheduled_at: string | null
  agreed_at?: string | null
  play_by?: string | null
  match_results?: { count: number }[]
  player_a_id: string | null
  player_b_id: string | null
  team_a_id: string | null
  team_b_id: string | null
  player_a: NameRef
  player_b: NameRef
  team_a: SquadRef
  team_b: SquadRef
  tournament: TitleRef
}

type Admin = ReturnType<typeof createAdminClient>

// With an agreed time: one reminder about an hour ahead, one about 15 minutes
// ahead. The cron runs every 15 minutes, so the later one uses a 20-minute reach.
const HOUR_REMINDER_MIN = 65
const LAST_REMINDER_MIN = 20
// An unanswered set of suggested times is chased once, halfway to its expiry.
const NUDGE_AFTER_HOURS = 12
const PROPOSAL_TTL_HOURS = 24

const MATCH_COLUMNS =
  'id, scheduled_at, agreed_at, player_a_id, player_b_id, team_a_id, team_b_id, ' +
  'player_a:profiles!matches_player_a_id_fkey(display_name, username), ' +
  'player_b:profiles!matches_player_b_id_fkey(display_name, username), ' +
  'team_a:squads!matches_team_a_id_fkey(name, captain_id), ' +
  'team_b:squads!matches_team_b_id_fkey(name, captain_id), ' +
  'tournament:tournaments(title)'

// The WhatsApp send dedupes itself on this key, but the bell and push (notifyBoth)
// have no key of their own. Without this gate every run inside a match's 65-minute
// window would re-send them. notify() inserts the keyed row before anything else,
// so its presence means this player was already reminded for this match.
async function alreadySent(admin: Admin, dedupeKey: string): Promise<boolean> {
  const { data } = await admin
    .from('notifications')
    .select('id')
    .eq('dedupe_key', dedupeKey)
    .maybeSingle()
  return !!data
}

const isTeamMatch = (m: ReminderRow) => !!(m.team_a_id || m.team_b_id)
const bothSidesSet = (m: ReminderRow) =>
  isTeamMatch(m) ? !!(m.team_a_id && m.team_b_id) : !!(m.player_a_id && m.player_b_id)

function sideNames(m: ReminderRow): { a: string; b: string } {
  return isTeamMatch(m)
    ? { a: squadNameOf(m.team_a), b: squadNameOf(m.team_b) }
    : { a: nameOf(m.player_a), b: nameOf(m.player_b) }
}

// Everyone to remind, each with the name of whoever they are playing.
async function recipients(admin: Admin, m: ReminderRow): Promise<{ playerId: string; opponent: string }[]> {
  const { a, b } = sideNames(m)
  if (isTeamMatch(m)) {
    const { rosterA, rosterB } = await matchRosters(admin, m.team_a_id, m.team_b_id)
    const rosterASet = new Set(rosterA)
    return [...rosterA, ...rosterB].map((playerId) => ({ playerId, opponent: rosterASet.has(playerId) ? b : a }))
  }
  return [
    { playerId: m.player_a_id as string, opponent: b },
    { playerId: m.player_b_id as string, opponent: a },
  ]
}

async function remindAgreed(admin: Admin, now: Date): Promise<number> {
  const { data } = await admin
    .from('matches')
    .select(MATCH_COLUMNS)
    .eq('status', 'scheduled')
    .gt('agreed_at', now.toISOString())
    .lte('agreed_at', new Date(now.getTime() + HOUR_REMINDER_MIN * 60_000).toISOString())

  let reminded = 0
  for (const m of (data ?? []) as unknown as ReminderRow[]) {
    if (!m.agreed_at || !bothSidesSet(m)) continue
    const minutesAway = (new Date(m.agreed_at).getTime() - now.getTime()) / 60_000
    if (minutesAway <= 0 || minutesAway > HOUR_REMINDER_MIN) continue

    const { a, b } = sideNames(m)
    const tournament = titleOf(m.tournament)
    const matchUrl = `${SITE_URL}/matches/${m.id}`
    const when = new Date(m.agreed_at).toLocaleTimeString('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: PLATFORM_TIMEZONE,
    })

    for (const { playerId, opponent } of await recipients(admin, m)) {
      if (minutesAway <= LAST_REMINDER_MIN) {
        const key = reminder15Key(m.id, playerId, m.agreed_at)
        if (!(await claimNotification(admin, { playerId, type: 'fixture_reminder', key }))) continue
      } else {
        const key = reminder60Key(m.id, playerId, m.agreed_at)
        if (await alreadySent(admin, key)) continue
        await notify({ type: 'fixture_reminder', playerId, dedupeKey: key, playerA: a, playerB: b, tournament, matchUrl })
      }
      void notifyBoth(playerId, { type: 'match_reminder_at', tournament, opponent, when }, 'match_reminder', { link: matchUrl })
      reminded += 1
    }
  }
  return reminded
}

// Warn a day and six hours before an unplayed fixture's deadline. In app and push
// only: WhatsApp has no template for this and costs money.
async function remindDeadlines(admin: Admin, now: Date): Promise<number> {
  const { data } = await admin
    .from('matches')
    .select(`play_by, match_results(count), ${MATCH_COLUMNS}`)
    .in('status', ['scheduled', 'live'])
    .gt('play_by', now.toISOString())
    .lte('play_by', new Date(now.getTime() + 24 * 3_600_000).toISOString())

  let reminded = 0
  for (const m of (data ?? []) as unknown as ReminderRow[]) {
    if (!m.play_by || !bothSidesSet(m) || (m.match_results?.[0]?.count ?? 0) > 0) continue
    const hoursLeft = (new Date(m.play_by).getTime() - now.getTime()) / 3_600_000
    if (hoursLeft <= 0 || hoursLeft > 24) continue
    const hours = hoursLeft <= 6 ? 6 : 24
    // The deadline is the first instant after the round; show the last minute of it.
    const when = new Date(new Date(m.play_by).getTime() - 60_000).toLocaleString('en-GB', {
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: PLATFORM_TIMEZONE,
    })
    const tournament = titleOf(m.tournament)
    for (const { playerId, opponent } of await recipients(admin, m)) {
      const key = deadlineKey(hours, m.id, playerId, m.play_by)
      if (!(await claimNotification(admin, { playerId, type: 'fixture_reminder', key }))) continue
      void notifyBoth(playerId, { type: 'match_deadline', tournament, opponent, when }, 'match_deadline', {
        link: `${SITE_URL}/matches/${m.id}`,
      })
      reminded += 1
    }
  }
  return reminded
}

type PendingProposal = {
  set_id: string
  proposer_side: string
  slot_at: string
  created_at: string
  match: (ReminderRow & { status: string }) | null
}

// Tell the side that has not answered a set of suggested times. Once per set.
async function nudgeUnanswered(admin: Admin, now: Date): Promise<number> {
  const { data } = await admin
    .from('match_time_proposals')
    .select(
      `set_id, proposer_side, slot_at, created_at, match:matches!match_time_proposals_match_id_fkey(status, ${MATCH_COLUMNS})`,
    )
    .eq('status', 'pending')
    .lte('created_at', new Date(now.getTime() - NUDGE_AFTER_HOURS * 3_600_000).toISOString())
    .gt('created_at', new Date(now.getTime() - PROPOSAL_TTL_HOURS * 3_600_000).toISOString())

  const rows = (data ?? []) as unknown as PendingProposal[]
  // A set whose earliest slot has passed is already expired.
  const dead = new Set(rows.filter((r) => new Date(r.slot_at).getTime() <= now.getTime()).map((r) => r.set_id))
  const seen = new Set<string>()
  let nudged = 0
  for (const r of rows) {
    const m = r.match
    if (seen.has(r.set_id) || dead.has(r.set_id)) continue
    seen.add(r.set_id)
    if (new Date(r.created_at).getTime() > now.getTime() - NUDGE_AFTER_HOURS * 3_600_000) continue
    if (!m || (m.status !== 'scheduled' && m.status !== 'live') || !bothSidesSet(m)) continue

    const responderIsA = r.proposer_side === 'b'
    const squad = responderIsA ? m.team_a : m.team_b
    const captain = (Array.isArray(squad) ? squad[0] : squad)?.captain_id
    const responder = (responderIsA ? m.player_a_id : m.player_b_id) ?? captain
    if (!responder) continue
    if (!(await claimNotification(admin, { playerId: responder, type: 'fixture_reminder', key: proposalNudgeKey(r.set_id, responder) }))) continue

    const { a, b } = sideNames(m)
    void notifyBoth(
      responder,
      { type: 'match_time_proposed', fromName: responderIsA ? b : a, tournament: titleOf(m.tournament) },
      'match_time_proposed',
      { link: `${SITE_URL}/matches/${m.id}` },
    )
    nudged += 1
  }
  return nudged
}

export const POST = withHeartbeat('fixture-reminders', async (req) => {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return new Response('Unauthorized', { status: 401 })
  }

  const admin = createAdminClient()
  const now = new Date()
  const horizon = new Date(now.getTime() + 65 * 60_000).toISOString()

  // Matches with an agreed time are reminded by that time instead (remindAgreed).
  const { data } = await admin
    .from('matches')
    .select(MATCH_COLUMNS)
    .eq('status', 'scheduled')
    .not('scheduled_at', 'is', null)
    .gt('scheduled_at', now.toISOString())
    .lte('scheduled_at', horizon)

  const rows = (data ?? []) as unknown as ReminderRow[]
  let reminded = 0
  for (const m of rows) {
    if (m.agreed_at || !isWithinReminderWindow(m.scheduled_at, now) || !bothSidesSet(m)) continue

    const { a, b } = sideNames(m)
    const tournament = titleOf(m.tournament)
    const matchUrl = `${SITE_URL}/matches/${m.id}`

    for (const { playerId, opponent } of await recipients(admin, m)) {
      const key = reminderKey(m.id, playerId)
      if (await alreadySent(admin, key)) continue
      await notify({ type: 'fixture_reminder', playerId, dedupeKey: key, playerA: a, playerB: b, tournament, matchUrl })
      void notifyBoth(playerId, { type: 'match_reminder', tournament, opponent }, 'match_reminder', { link: matchUrl })
      reminded += 1
    }
  }

  reminded += await remindAgreed(admin, now)
  reminded += await remindDeadlines(admin, now)
  const nudged = await nudgeUnanswered(admin, now)

  return Response.json(nudged > 0 ? { reminded, nudged } : { reminded })
})

import type { createAdminClient } from '@/lib/supabase/admin'
import { dayKeyWAT } from '@/lib/format'
import { addDays } from '@/lib/tournaments/template-dates'
import { weekStartsFrom, weeksWithoutAnnouncement } from './cadence'
import { ROUND_LABELS } from '@/lib/tournaments/bracket'

type Admin = ReturnType<typeof createAdminClient>

export interface CalendarEvent { id: string; title: string; label: string; at: string }
export interface CalendarWeek { start: string; gap: boolean; games: { game: string; events: CalendarEvent[] }[] }

const MOMENTS = [
  ['registration_start', 'Registration opens'],
  ['registration_end', 'Registration closes'],
  ['tournament_start', 'Starts'],
  ['tournament_end', 'Final'],
] as const

export async function getCalendar(admin: Admin, now: Date, weeks = 8): Promise<CalendarWeek[]> {
  const { data, error } = await admin
    .from('tournaments')
    .select('id, title, status, is_test, created_at, registration_start, registration_end, tournament_start, tournament_end, game:games(name)')
    .eq('is_test', false)
  if (error) throw new Error(`calendar: ${error.message}`)
  const cups = data ?? []
  const starts = weekStartsFrom(now, weeks)
  const gaps = new Set(weeksWithoutAnnouncement(cups, starts))
  const live = cups.filter((c) => c.status !== 'draft' && c.status !== 'cancelled')

  // One entry per round of each cup: its first fixture. Only fixtures inside the shown weeks.
  const rounds = new Map<string, Map<string, string>>()
  if (live.length && starts.length) {
    const { data: matches, error: matchError } = await admin
      .from('matches')
      .select('tournament_id, round, scheduled_at')
      .in('tournament_id', live.map((c) => c.id))
      // A day early so the first Lagos day is covered; days outside the grid are dropped below.
      .gte('scheduled_at', `${addDays(starts[0], -1)}T00:00:00Z`)
      .lt('scheduled_at', `${addDays(starts[starts.length - 1], 7)}T00:00:00Z`)
    if (matchError) throw new Error(`calendar: ${matchError.message}`)
    for (const m of matches ?? []) {
      if (!m.tournament_id || !m.scheduled_at) continue
      const cupRounds = rounds.get(m.tournament_id) ?? new Map<string, string>()
      const first = cupRounds.get(m.round)
      if (!first || Date.parse(m.scheduled_at) < Date.parse(first)) cupRounds.set(m.round, m.scheduled_at)
      rounds.set(m.tournament_id, cupRounds)
    }
  }

  return starts.map((start) => {
    const end = addDays(start, 7)
    const byGame = new Map<string, CalendarEvent[]>()
    for (const c of live) {
      const game = (Array.isArray(c.game) ? c.game[0] : c.game)?.name ?? 'Other'
      const moments: [string, string | null][] = [
        ...MOMENTS.map(([column, label]): [string, string | null] => [label, c[column]]),
        ...Array.from(rounds.get(c.id) ?? [], ([round, at]): [string, string] => [
          `Round: ${(ROUND_LABELS[round] ?? round.replace(/_/g, ' ')).toLowerCase()}`,
          at,
        ]),
      ]
      for (const [label, at] of moments) {
        const day = dayKeyWAT(at)
        if (!at || !day || day < start || day >= end) continue
        const events = byGame.get(game) ?? []
        events.push({ id: c.id, title: c.title, label, at })
        byGame.set(game, events)
      }
    }
    const games = Array.from(byGame, ([game, events]) => ({ game, events: events.sort((a, b) => Date.parse(a.at) - Date.parse(b.at)) }))
    return { start, gap: gaps.has(start), games: games.sort((a, b) => a.game.localeCompare(b.game)) }
  })
}

import type { createAdminClient } from '@/lib/supabase/admin'
import { dayKeyWAT } from '@/lib/format'
import { addDays } from '@/lib/tournaments/template-dates'
import { weekStartsFrom, weeksWithoutAnnouncement } from './cadence'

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

  return starts.map((start) => {
    const end = addDays(start, 7)
    const byGame = new Map<string, CalendarEvent[]>()
    for (const c of live) {
      const game = (Array.isArray(c.game) ? c.game[0] : c.game)?.name ?? 'Other'
      for (const [column, label] of MOMENTS) {
        const at = c[column]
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

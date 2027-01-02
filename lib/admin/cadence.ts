// One definition of "a new cup is announced every week", used by Today and the calendar.
// An announcement is a real (not test, draft or cancelled) cup's registration start.
import { dayKeyWAT } from '@/lib/format'
import { addDays } from '@/lib/tournaments/template-dates'

export const CADENCE_DAYS = 7

export interface CadenceCup {
  status: string
  registration_start: string | null
  created_at: string
  is_test: boolean
}

const announcedDays = (cups: CadenceCup[]) =>
  cups
    .filter((c) => !c.is_test && c.status !== 'draft' && c.status !== 'cancelled')
    .map((c) => dayKeyWAT(c.registration_start ?? c.created_at) as string)

const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000)

export function cadenceGap(cups: CadenceCup[], now: Date): { gap: boolean; daysSince: number | null } {
  const days = announcedDays(cups).sort()
  const latest = days[days.length - 1]
  const daysSince = latest ? daysBetween(latest, dayKeyWAT(now.toISOString()) as string) : null
  const anyOpen = cups.some((c) => !c.is_test && c.status === 'registration_open')
  return { gap: !anyOpen && (daysSince === null || daysSince >= CADENCE_DAYS), daysSince }
}

/** `count` Monday dates (YYYY-MM-DD, Lagos), starting with the week `from` falls in. */
export function weekStartsFrom(from: Date, count: number): string[] {
  const day = dayKeyWAT(from.toISOString()) as string
  const monday = addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7))
  return Array.from({ length: count }, (_, i) => addDays(monday, i * 7))
}

export function weeksWithoutAnnouncement(cups: CadenceCup[], weekStarts: string[]): string[] {
  const days = announcedDays(cups)
  return weekStarts.filter((start) => !days.some((d) => d >= start && d < addDays(start, 7)))
}

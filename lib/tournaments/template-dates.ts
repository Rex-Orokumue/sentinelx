// Cup dates as day offsets from a start date, with WAT wall-clock times.
import { toDateTimeLocal } from '@/lib/format'

export interface Offset { day: number; time: string }
export interface Schedule { regOpen: Offset; regClose: Offset; start: Offset; end: Offset }

export const DEFAULT_SCHEDULE: Schedule = {
  regOpen: { day: 0, time: '09:00' },
  regClose: { day: 5, time: '21:00' },
  start: { day: 6, time: '18:00' },
  end: { day: 13, time: '21:00' },
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)
}

/** `startDate` is YYYY-MM-DD; the result fills the form's datetime-local inputs. */
export function datesFromSchedule(startDate: string, s: Schedule) {
  const at = (o: Offset) => `${addDays(startDate, o.day)}T${o.time}`
  return {
    registrationStart: at(s.regOpen),
    registrationEnd: at(s.regClose),
    tournamentStart: at(s.start),
    tournamentEnd: at(s.end),
  }
}

export function scheduleFromDates(cup: {
  registration_start: string | null
  registration_end: string | null
  tournament_start: string | null
  tournament_end: string | null
}): Schedule {
  const open = toDateTimeLocal(cup.registration_start)
  if (!open) return DEFAULT_SCHEDULE
  const day0 = Date.parse(`${open.slice(0, 10)}T00:00:00Z`)
  const offset = (iso: string | null, fallback: Offset): Offset => {
    const local = toDateTimeLocal(iso)
    if (!local) return fallback
    return { day: Math.round((Date.parse(`${local.slice(0, 10)}T00:00:00Z`) - day0) / 86_400_000), time: local.slice(11) }
  }
  return {
    regOpen: offset(cup.registration_start, DEFAULT_SCHEDULE.regOpen),
    regClose: offset(cup.registration_end, DEFAULT_SCHEDULE.regClose),
    start: offset(cup.tournament_start, DEFAULT_SCHEDULE.start),
    end: offset(cup.tournament_end, DEFAULT_SCHEDULE.end),
  }
}

const MAX_TITLE = 120 // matches tournamentSchema

export function nextTitle(title: string): string {
  const match = title.match(/^(.*?)(?<!\d)(\d{1,3})$/)
  const next = match ? `${match[1]}${Number(match[2]) + 1}` : `${title} 2`
  return next.length <= MAX_TITLE ? next : `${title.slice(0, MAX_TITLE - 2)} 2`
}

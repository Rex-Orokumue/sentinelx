// The default promo checklist, created when a cup is published. Edit the list here.
export interface PromoDates {
  registrationStart: string | null
  registrationEnd: string | null
  tournamentStart: string | null
  tournamentEnd: string | null
}

type Anchor = keyof PromoDates

export const PROMO_STEPS: readonly { key: string; label: string; anchor: Anchor; offsetHours: number }[] = [
  { key: 'announce_community', label: 'Announce in the main WhatsApp community', anchor: 'registrationStart', offsetHours: 0 },
  { key: 'poster_status', label: 'Post the poster as a WhatsApp Status', anchor: 'registrationStart', offsetHours: 0 },
  { key: 'partner_groups', label: 'Share in 3 partner groups', anchor: 'registrationStart', offsetHours: 24 },
  { key: 'reminder', label: 'Post a reminder', anchor: 'registrationEnd', offsetHours: -48 },
  { key: 'last_call', label: 'Post the last call', anchor: 'registrationEnd', offsetHours: -6 },
  { key: 'post_draw', label: 'Post the draw / bracket', anchor: 'tournamentStart', offsetHours: 0 },
  { key: 'round_results', label: 'Post each round’s results', anchor: 'tournamentStart', offsetHours: 24 },
  { key: 'winners', label: 'Post the winners', anchor: 'tournamentEnd', offsetHours: 0 },
]

export function promoStepLabel(key: string): string {
  return PROMO_STEPS.find((s) => s.key === key)?.label ?? key
}

export function promoSteps(dates: PromoDates, now: Date): { step_key: string; due_at: string }[] {
  const opens = dates.registrationStart ? Date.parse(dates.registrationStart) : now.getTime()
  return PROMO_STEPS.flatMap(({ key, anchor, offsetHours }) => {
    const base = anchor === 'registrationStart' ? opens : dates[anchor] ? Date.parse(dates[anchor] as string) : null
    if (base === null) return []
    // A short window must not make a step due before there is anything to promote.
    return [{ step_key: key, due_at: new Date(Math.max(opens, base + offsetHours * 3_600_000)).toISOString() }]
  })
}

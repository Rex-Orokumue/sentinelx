// A template is the cup form's settings plus day offsets instead of dates.
import { z } from 'zod'
import { tournamentSchema } from './admin-schema'
import { EMPTY_TOURNAMENT_VALUES, valuesFromRow, type TournamentFormValues, type TournamentRow } from './form-values'
import { datesFromSchedule, nextTitle, scheduleFromDates, type Schedule } from './template-dates'

export const TEMPLATE_FIELDS = [
  'gameId', 'description', 'bannerUrl', 'cardImageUrl', 'registrationFee', 'acceptsCoins', 'prizePool', 'prizeSecond',
  'prizeThird', 'maxPlayers', 'rules', 'dataSupportText', 'dataSupportWhatsapp', 'tournamentType', 'seasonId', 'format',
  'competitionFormat', 'entryUnit', 'squadSize', 'modeId', 'formatId', 'defaultMapId', 'matchRuleId', 'matchTypeId',
  'manualKnockoutPairing', 'sponsorName', 'sponsorAmount', 'useAgreedTime', 'requiresConfirmation',
] as const

// Decided per cup, never carried by a template.
export const TEMPLATE_EXCLUDED = [
  'title', 'slug', 'registrationStart', 'registrationEnd', 'tournamentStart', 'tournamentEnd', 'isTest', 'sideAName', 'sideBName',
] as const

export type TemplateValues = Pick<TournamentFormValues, (typeof TEMPLATE_FIELDS)[number]>
export interface TemplateConfig { values: TemplateValues; schedule: Schedule }

const offset = z.object({ day: z.number().int().min(0).max(365), time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/) })
const configSchema = z.object({
  values: z.record(z.string(), z.union([z.string(), z.boolean()])),
  schedule: z.object({ regOpen: offset, regClose: offset, start: offset, end: offset }),
})

const pick = (v: TournamentFormValues) =>
  Object.fromEntries(TEMPLATE_FIELDS.map((k) => [k, v[k]])) as unknown as TemplateValues

export function templateFromCup(cup: TournamentRow): TemplateConfig {
  return { values: pick(valuesFromRow(cup)), schedule: scheduleFromDates(cup) }
}

/** null when the stored config would not pass the cup form's own rules. */
export function parseTemplateConfig(config: unknown): TemplateConfig | null {
  const shape = configSchema.safeParse(config)
  if (!shape.success) return null
  const values = pick({ ...EMPTY_TOURNAMENT_VALUES, ...(shape.data.values as Partial<TournamentFormValues>) })
  const asCup = tournamentSchema.safeParse({
    ...values, title: 'Template', slug: '', registrationStart: '', registrationEnd: '', tournamentStart: '', tournamentEnd: '',
  })
  return asCup.success ? { values, schedule: shape.data.schedule } : null
}

export function prefillFromTemplate(t: TemplateConfig, title: string, startDate: string | null): TournamentFormValues {
  return {
    ...EMPTY_TOURNAMENT_VALUES,
    ...t.values,
    title,
    isTest: false,
    ...(startDate ? datesFromSchedule(startDate, t.schedule) : {}),
  }
}

export function duplicateValues(cup: TournamentRow, startDate: string | null): TournamentFormValues {
  return prefillFromTemplate(templateFromCup(cup), nextTitle(cup.title), startDate)
}

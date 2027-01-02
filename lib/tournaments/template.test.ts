import { describe, it, expect } from 'vitest'
import { tournamentSchema } from './admin-schema'
import { TEMPLATE_FIELDS, TEMPLATE_EXCLUDED, templateFromCup, parseTemplateConfig, prefillFromTemplate, duplicateValues } from './template'
import type { TournamentRow } from './form-values'

const row = {
  id: 'c1', title: 'DLS Cup 3', slug: 'dls-cup-3', game_id: '11111111-1111-4111-8111-111111111111', status: 'completed',
  description: 'Weekly', banner_url: null, card_image_url: null, registration_fee: 500, accepts_coins: false,
  prize_pool: 6000, prize_second: 1500, prize_third: null, max_players: 24, rules: 'Be kind',
  registration_start: '2027-01-04T08:00:00Z', registration_end: '2027-01-07T20:00:00Z',
  tournament_start: '2027-01-08T17:00:00Z', tournament_end: '2027-01-14T20:00:00Z',
  data_support_text: null, data_support_whatsapp: null, tournament_type: 'open', season_id: null,
  format: 'group_knockout', manual_knockout_pairing: true, competition_format: 'head_to_head', entry_unit: 'solo',
  squad_size: null, mode_id: null, format_id: null, default_map_id: null, match_rule_id: null, match_type_id: null,
  is_test: true, sponsor_name: 'Zolarux', sponsor_amount: 2000,
} as unknown as TournamentRow

describe('template fields', () => {
  // Fails when a cup field is added without deciding whether templates carry it.
  it('accounts for every field of the cup schema', () => {
    expect([...TEMPLATE_FIELDS, ...TEMPLATE_EXCLUDED].sort()).toEqual(Object.keys((tournamentSchema.in as unknown as { shape: object }).shape).sort())
  })
})

describe('templateFromCup', () => {
  it('keeps the settings and turns the dates into day offsets', () => {
    const t = templateFromCup(row)
    expect(t.values).toMatchObject({ registrationFee: '500', prizePool: '6000', maxPlayers: '24', manualKnockoutPairing: true, acceptsCoins: false, sponsorName: 'Zolarux', sponsorAmount: '2000' })
    expect(Object.keys(t.values).sort()).toEqual([...TEMPLATE_FIELDS].sort())
    expect(t.schedule.regOpen).toEqual({ day: 0, time: '09:00' })
    expect(t.schedule.regClose).toEqual({ day: 3, time: '21:00' })
  })
})

describe('parseTemplateConfig', () => {
  it('accepts a template made from a cup and rejects one the form would reject', () => {
    const t = templateFromCup(row)
    expect(parseTemplateConfig(JSON.parse(JSON.stringify(t)))).toEqual(t)
    expect(parseTemplateConfig({ ...t, values: { ...t.values, registrationFee: '-1' } })).toBeNull()
    expect(parseTemplateConfig({ ...t, schedule: { ...t.schedule, start: { day: -1, time: '25:00' } } })).toBeNull()
    expect(parseTemplateConfig({})).toBeNull()
  })
})

describe('prefillFromTemplate', () => {
  it('computes WAT dates from the start date, and is a new draft', () => {
    const v = prefillFromTemplate(templateFromCup(row), 'Weekly DLS Cup', '2027-01-31')
    expect(v).toMatchObject({
      title: 'Weekly DLS Cup', slug: '', isTest: false,
      registrationStart: '2027-01-31T09:00', registrationEnd: '2027-02-03T21:00',
      tournamentStart: '2027-02-04T18:00', tournamentEnd: '2027-02-10T21:00',
    })
    expect(v.id).toBeUndefined()
  })
})

describe('duplicateValues', () => {
  it('keeps settings, clears dates and slug, and numbers the title', () => {
    const v = duplicateValues(row, null)
    expect(v).toMatchObject({ title: 'DLS Cup 4', slug: '', isTest: false, registrationFee: '500', registrationStart: '', tournamentEnd: '' })
    expect(v.id).toBeUndefined()
  })
  it('applies the cup’s own rhythm to a chosen start date', () => {
    expect(duplicateValues(row, '2027-03-01').registrationEnd).toBe('2027-03-04T21:00')
  })
})

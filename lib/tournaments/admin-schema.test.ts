import { describe, it, expect } from 'vitest'
import { tournamentSchema } from './admin-schema'
import { parseForm } from './admin-form'

const valid = {
  title: 'DLS Cup',
  gameId: '11111111-1111-4111-8111-111111111111',
  slug: '',
  description: '',
  bannerUrl: '',
  cardImageUrl: '',
  registrationFee: '500',
  prizePool: '0',
  maxPlayers: '16',
  registrationStart: '',
  registrationEnd: '',
  tournamentStart: '2026-08-01T18:00',
  tournamentEnd: '',
  rules: '',
  dataSupportText: '',
  dataSupportWhatsapp: '',
  tournamentType: 'open' as const,
  seasonId: '',
}

describe('tournamentSchema', () => {
  it('accepts a valid tournament and coerces numbers', () => {
    const r = tournamentSchema.safeParse(valid)
    expect(r.success).toBe(true)
    if (r.success) {
      expect(r.data.registrationFee).toBe(500)
      expect(r.data.maxPlayers).toBe(16)
    }
  })
  it('requires a title', () => {
    expect(tournamentSchema.safeParse({ ...valid, title: '  ' }).success).toBe(false)
  })
  it('requires a uuid game', () => {
    expect(tournamentSchema.safeParse({ ...valid, gameId: 'dls' }).success).toBe(false)
  })
  it('allows an empty maxPlayers but rejects out-of-range', () => {
    expect(tournamentSchema.safeParse({ ...valid, maxPlayers: '' }).success).toBe(true)
    expect(tournamentSchema.safeParse({ ...valid, maxPlayers: '1' }).success).toBe(false)
    expect(tournamentSchema.safeParse({ ...valid, maxPlayers: '65' }).success).toBe(false)
  })
  it('rejects a malformed date', () => {
    expect(tournamentSchema.safeParse({ ...valid, tournamentStart: 'next week' }).success).toBe(
      false,
    )
  })
  it('rejects a non-url banner', () => {
    expect(tournamentSchema.safeParse({ ...valid, bannerUrl: 'notaurl' }).success).toBe(false)
  })
  it('accepts a Markdown rules string and leaves it as-is', () => {
    const r = tournamentSchema.safeParse({ ...valid, rules: '**No smurfing.**\n\n- Best of 3' })
    expect(r.success).toBe(true)
    if (r.success) expect(r.data.rules).toBe('**No smurfing.**\n\n- Best of 3')
  })
  it('allows an empty rules field', () => {
    expect(tournamentSchema.safeParse({ ...valid, rules: '' }).success).toBe(true)
  })
  it('requires a season when tournamentType is not open', () => {
    expect(
      tournamentSchema.safeParse({ ...valid, tournamentType: 'community_club', seasonId: '' }).success,
    ).toBe(false)
  })
  it('accepts a season tournament with a seasonId', () => {
    expect(
      tournamentSchema.safeParse({
        ...valid,
        tournamentType: 'masters',
        seasonId: '11111111-1111-4111-8111-111111111111',
      }).success,
    ).toBe(true)
  })
  it('rejects an unknown tournamentType', () => {
    expect(tournamentSchema.safeParse({ ...valid, tournamentType: 'bogus' }).success).toBe(false)
  })
  it('defaults format to group_knockout when omitted, and accepts round_robin', () => {
    const r1 = tournamentSchema.safeParse(valid)
    expect(r1.success).toBe(true)
    if (r1.success) expect(r1.data.format).toBe('group_knockout')

    const r2 = tournamentSchema.safeParse({ ...valid, format: 'round_robin' })
    expect(r2.success).toBe(true)
    if (r2.success) expect(r2.data.format).toBe('round_robin')
  })
  it('accepts the intergroup format', () => {
    const r = tournamentSchema.safeParse({ ...valid, format: 'intergroup' })
    expect(r.success && r.data.format).toBe('intergroup')
  })
  it('rejects an unknown format', () => {
    expect(tournamentSchema.safeParse({ ...valid, format: 'bogus' }).success).toBe(false)
  })
  it('defaults manualKnockoutPairing to false and coerces a "true" checkbox value', () => {
    const r1 = tournamentSchema.safeParse(valid)
    expect(r1.success).toBe(true)
    if (r1.success) expect(r1.data.manualKnockoutPairing).toBe(false)

    const r2 = tournamentSchema.safeParse({ ...valid, manualKnockoutPairing: 'true' })
    expect(r2.success && r2.data.manualKnockoutPairing).toBe(true)

    const r3 = tournamentSchema.safeParse({ ...valid, manualKnockoutPairing: 'false' })
    expect(r3.success && r3.data.manualKnockoutPairing).toBe(false)
  })
  it('defaults prizeSecond/prizeThird to empty and accepts numeric values', () => {
    const r1 = tournamentSchema.safeParse(valid)
    expect(r1.success).toBe(true)
    if (r1.success) {
      expect(r1.data.prizeSecond).toBe('')
      expect(r1.data.prizeThird).toBe('')
    }

    const r2 = tournamentSchema.safeParse({ ...valid, prizePool: '15000', prizeSecond: '4000', prizeThird: '3000' })
    expect(r2.success).toBe(true)
    if (r2.success) {
      expect(r2.data.prizeSecond).toBe(4000)
      expect(r2.data.prizeThird).toBe(3000)
    }
  })
})

describe('tournamentSchema — competition format', () => {
  it('defaults to a solo head-to-head tournament when the fields are absent', () => {
    // Every tournament that existed before multi-format work is exactly this,
    // and the form must keep producing it without sending the new fields.
    const r = tournamentSchema.safeParse(valid)
    expect(r.success).toBe(true)
    if (r.success) {
      expect(r.data.competitionFormat).toBe('head_to_head')
      expect(r.data.entryUnit).toBe('solo')
      expect(r.data.squadSize).toBe('')
    }
  })

  it('accepts a solo points race', () => {
    const r = tournamentSchema.safeParse({ ...valid, competitionFormat: 'points_race', entryUnit: 'solo' })
    expect(r.success).toBe(true)
  })

  it('accepts a squad points race with a squad size', () => {
    const r = tournamentSchema.safeParse({
      ...valid,
      competitionFormat: 'points_race',
      entryUnit: 'squad',
      squadSize: '4',
    })
    expect(r.success).toBe(true)
    if (r.success) expect(r.data.squadSize).toBe(4)
  })

  it('requires a squad size when the entry unit is squad', () => {
    const r = tournamentSchema.safeParse({
      ...valid,
      competitionFormat: 'points_race',
      entryUnit: 'squad',
      squadSize: '',
    })
    expect(r.success).toBe(false)
    if (!r.success) expect(r.error.issues[0].path).toContain('squadSize')
  })

  it('accepts squads on a head-to-head tournament (team-vs-team)', () => {
    // Migration 20260913154729 dropped tournaments_squads_are_points_race, and the
    // catalogue offers Clash Squad 2v2/4v4 as available. This schema still carried
    // the old rule, so the admin form could pick those formats and then refuse to
    // create the tournament.
    const r = tournamentSchema.safeParse({
      ...valid,
      competitionFormat: 'head_to_head',
      entryUnit: 'squad',
      squadSize: '2',
    })
    expect(r.success).toBe(true)
    if (r.success) {
      expect(r.data.entryUnit).toBe('squad')
      expect(r.data.squadSize).toBe(2)
    }
  })

  it('rejects a squad size outside 2-6', () => {
    for (const squadSize of ['1', '7']) {
      const r = tournamentSchema.safeParse({
        ...valid,
        competitionFormat: 'points_race',
        entryUnit: 'squad',
        squadSize,
      })
      expect(r.success, squadSize).toBe(false)
    }
  })

  it('rejects an unknown format', () => {
    const r = tournamentSchema.safeParse({ ...valid, competitionFormat: 'battle_royale' })
    expect(r.success).toBe(false)
  })

  it('parses a points race that omits the head-to-head-only fields entirely', () => {
    // LOAD-BEARING. The form HIDES `format` and `manualKnockoutPairing` on a
    // points race, so they are never submitted and the schema's defaults fill
    // them. That coupling is invisible from either side: tighten `format` to
    // required and every points-race submit breaks with no other warning.
    //
    // The structural fix is a discriminated union on competitionFormat, so
    // `format` exists only in the head_to_head branch. Until then this test is
    // what turns that silent breakage into a red one.
    const r = tournamentSchema.safeParse({
      ...valid,
      competitionFormat: 'points_race',
      entryUnit: 'solo',
    })
    expect(r.success).toBe(true)
    if (r.success) expect(r.data.format).toBe('group_knockout')
  })
})

describe('intergroup side names', () => {
  const form = (extra: Record<string, string>) => {
    const f = new FormData()
    for (const [k, v] of Object.entries({ ...valid, ...extra })) if (typeof v === 'string') f.set(k, v)
    return f
  }

  it('reads both names off the submitted form, trimmed', () => {
    const r = parseForm(form({ format: 'intergroup', sideAName: ' Sentinel X ', sideBName: 'Rivals' }))
    expect(r.success && [r.data.sideAName, r.data.sideBName]).toEqual(['Sentinel X', 'Rivals'])
  })

  it('leaves them empty when the form does not send them', () => {
    const r = parseForm(form({}))
    expect(r.success && [r.data.sideAName, r.data.sideBName]).toEqual(['', ''])
  })

  it('refuses a name longer than 40 characters', () => {
    expect(parseForm(form({ sideAName: 'x'.repeat(41) })).success).toBe(false)
    expect(parseForm(form({ sideBName: 'x'.repeat(41) })).success).toBe(false)
  })
})

describe('requiresConfirmation', () => {
  it('is off unless the box is ticked', () => {
    expect(tournamentSchema.parse(valid).requiresConfirmation).toBe(false)
    expect(tournamentSchema.parse({ ...valid, requiresConfirmation: 'true' }).requiresConfirmation).toBe(true)
  })
})

describe('confirmation on invitation cups', () => {
  it('is dropped, so an invitation payment is never released', () => {
    const base = { ...valid, tournamentType: 'masters', seasonId: '11111111-1111-4111-8111-111111111111', requiresConfirmation: 'true' }
    const parsed = tournamentSchema.safeParse(base)
    expect(parsed.success).toBe(true)
    if (parsed.success) expect(parsed.data.requiresConfirmation).toBe(false)
  })
})

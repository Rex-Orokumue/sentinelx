import { describe, it, expect } from 'vitest'
import { parseUsernameList, matchSideLists, sidesReadiness, sideDisplayName } from './sides'

describe('parseUsernameList', () => {
  it('splits on newlines and commas, trims, drops blanks and a leading @', () => {
    expect(parseUsernameList('  Ada \r\n@Bola,  chidi,\n\n')).toEqual(['Ada', 'Bola', 'chidi'])
  })

  it('collapses duplicates that differ only by case', () => {
    expect(parseUsernameList('Ada\nada\n@ADA')).toEqual(['Ada'])
  })
})

const entrants = [
  { registrationId: 'r1', username: 'Ada' },
  { registrationId: 'r2', username: 'bola' },
  { registrationId: 'r3', username: 'Chidi' },
]

describe('matchSideLists', () => {
  it('matches names whatever their case and reports unknown ones without failing the rest', () => {
    expect(matchSideLists('@ada\nnobody', 'BOLA', entrants)).toEqual({
      a: ['r1'],
      b: ['r2'],
      unmatched: ['nobody'],
    })
  })

  it('refuses a name that is on both lists', () => {
    expect(matchSideLists('Ada\nbola', 'ada', entrants)).toEqual({
      error: 'These names are on both lists: Ada.',
    })
  })

  it('leaves entrants on neither list alone', () => {
    expect(matchSideLists('chidi', '', entrants)).toEqual({ a: ['r3'], b: [], unmatched: [] })
  })

  it('does not guess between two usernames that differ only by case', () => {
    const twins = [
      { registrationId: 'r1', username: 'Ada' },
      { registrationId: 'r2', username: 'ada' },
    ]
    expect(matchSideLists('ADA', '', twins)).toEqual({ a: [], b: [], unmatched: ['ADA'] })
    expect(matchSideLists('ada', '', twins)).toEqual({ a: ['r2'], b: [], unmatched: [] })
  })
})

describe('sidesReadiness', () => {
  const e = (username: string, side: string | null) => ({ username, side })

  it('is ready when everyone has a side and both sides have players', () => {
    expect(sidesReadiness([e('a1', 'a'), e('a2', 'a'), e('b1', 'b')])).toEqual({
      a: 2,
      b: 1,
      unassigned: [],
      problem: null,
    })
  })

  it('names the entrants without a side', () => {
    const r = sidesReadiness([e('a1', 'a'), e('b1', 'b'), e('zed', null), e('yam', null)])
    expect(r.unassigned).toEqual(['zed', 'yam'])
    expect(r.problem).toBe('Assign a side to: zed, yam.')
  })

  it('refuses a side with nobody on it', () => {
    expect(sidesReadiness([e('a1', 'a'), e('a2', 'a')]).problem).toBe('Both sides need at least one player.')
    expect(sidesReadiness([]).problem).toBe('Both sides need at least one player.')
  })
})

describe('sideDisplayName', () => {
  it('uses the tournament names and falls back to Group A / Group B', () => {
    const names = { side_a_name: 'Sentinel X', side_b_name: null }
    expect(sideDisplayName('a', names)).toBe('Sentinel X')
    expect(sideDisplayName('b', names)).toBe('Group B')
    expect(sideDisplayName('a', { side_a_name: '  ', side_b_name: null })).toBe('Group A')
  })
})

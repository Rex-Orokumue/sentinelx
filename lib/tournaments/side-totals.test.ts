import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { computeSideTotals, loadSideBadges } from './side-totals'
import { SideBadge } from '@/components/tournament/SideBadge'
import { SideTotalsBanner } from '@/components/tournament/SideTotalsBanner'

const sides = new Map([
  ['ada', 'a'],
  ['ben', 'a'],
  ['cy', 'b'],
] as const)
const match = (a: string | undefined, b: string | undefined, scoreA: number, scoreB: number) => ({
  score_a: scoreA,
  score_b: scoreB,
  playerA: { username: a },
  playerB: { username: b },
})

describe('computeSideTotals', () => {
  it('gives 3 for a win and 1 each for a draw', () => {
    expect(computeSideTotals([match('ada', 'cy', 2, 0), match('ben', 'cy', 1, 1), match('ada', 'cy', 0, 4)], sides)).toEqual({
      a: 4,
      b: 4,
    })
  })

  it('keeps the points of a player who has since been substituted', () => {
    // ben won before leaving; his replacement dee has played once. ben no
    // longer has a table row, but the side still owns the result.
    const withSub = new Map<string, 'a' | 'b'>([...Array.from(sides), ['dee', 'a']])
    expect(computeSideTotals([match('ben', 'cy', 1, 0), match('dee', 'cy', 2, 1)], withSub)).toEqual({ a: 6, b: 0 })
  })

  it('ignores a player with no side or no username', () => {
    expect(computeSideTotals([match('ada', 'stranger', 0, 3), match('ada', undefined, 1, 0)], sides)).toEqual({ a: 3, b: 0 })
  })

  it('is hidden until at least one match is confirmed', () => {
    expect(computeSideTotals([], sides)).toBeNull()
  })
})

describe('loadSideBadges', () => {
  // Returns more than was asked for, so the test proves the loader picks fields.
  const admin = {
    from(table: string) {
      const data: Record<string, unknown> = {
        tournaments: { side_a_name: 'Sentinel X', side_b_name: null, registration_fee: 500 },
        tournament_registrations: [
          { player_id: 'p1', side: 'a', reg_whatsapp: '0800', payment_status: 'paid' },
          { player_id: 'p2', side: 'b', reg_whatsapp: '0801', payment_status: 'paid' },
          { player_id: 'p3', side: null },
        ],
        profiles: [
          { id: 'p1', username: 'ada', phone: '0800' },
          { id: 'p2', username: 'cy' },
          { id: 'p3', username: 'dee' },
        ],
      }
      const q = {
        select: () => q,
        eq: () => q,
        in: () => q,
        maybeSingle: async () => ({ data: data[table] }),
        then: (resolve: (v: unknown) => unknown) => Promise.resolve({ data: data[table] }).then(resolve),
      }
      return q
    },
  }

  it('gives only username, side letter and side name', async () => {
    const result = await loadSideBadges(admin as never, 't1', ['p1', 'p2', 'p3'])
    expect(result.badges).toEqual({
      ada: { username: 'ada', side: 'a', sideName: 'Sentinel X' },
      cy: { username: 'cy', side: 'b', sideName: 'Group B' },
    })
    expect(Object.keys(result.badges.ada).sort()).toEqual(['side', 'sideName', 'username'])
    expect(result.names).toEqual({ a: 'Sentinel X', b: 'Group B' })
  })
})

describe('side display', () => {
  it('shows the letter and says the side name to a screen reader', () => {
    const html = renderToStaticMarkup(createElement(SideBadge, { side: 'b', sideName: 'Rivals' }))
    expect(html).toContain('>B</span>')
    expect(html).toContain('class="sr-only">Rivals</span>')
  })

  const names = { a: 'Sentinel X', b: 'Rivals' }

  it('shows the legend alone before any result', () => {
    const html = renderToStaticMarkup(createElement(SideTotalsBanner, { names, totals: null }))
    expect(html).toContain('Sentinel X')
    expect(html).not.toContain('data-total')
  })

  it('shows both totals once there are results', () => {
    const html = renderToStaticMarkup(createElement(SideTotalsBanner, { names, totals: { a: 142, b: 128 } }))
    expect(html).toContain('>142</span>')
    expect(html).toContain('>128</span>')
  })
})

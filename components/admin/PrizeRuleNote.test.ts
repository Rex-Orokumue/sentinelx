import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { PrizeRuleNote } from './PrizeRuleNote'

const render = (o: Partial<Parameters<typeof PrizeRuleNote>[0]> = {}) =>
  renderToStaticMarkup(createElement(PrizeRuleNote, { registrationFee: '500', maxPlayers: '24', prizePool: '9000', sponsorAmount: '0', ...o }))

describe('PrizeRuleNote', () => {
  it('shows the projected margin of a full cup', () => {
    expect(render()).toContain('₦3,000')
    expect(render()).not.toContain('more than 75%')
  })
  it('warns when fees fund more than 75%', () => {
    expect(render({ prizePool: '9001' })).toContain('more than 75%')
  })
  it('says it needs a maximum before it can check', () => {
    expect(render({ maxPlayers: '' })).toContain('Set max players')
  })
})

import { describe, it, expect, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

vi.mock('react-dom', async (orig) => ({
  ...(await orig<typeof import('react-dom')>()),
  useFormState: (_a: unknown, initial: unknown) => [initial, () => {}],
  useFormStatus: () => ({ pending: false }),
}))
vi.mock('@/lib/matches/walkover-actions', () => ({ confirmWalkoverProposal: vi.fn() }))

import { ConfirmWalkoverButton } from './ConfirmWalkoverButton'

const render = (side: 'a' | 'b' | 'none', reason: 'sole_check_in' | 'no_check_ins' | 'both_present_no_result') =>
  renderToStaticMarkup(createElement(ConfirmWalkoverButton, { matchId: 'm1', side, reason, nameA: 'Ada', nameB: 'Bayo' }))

describe('ConfirmWalkoverButton', () => {
  it('names the walkover winner', () => {
    const html = render('b', 'sole_check_in')
    expect(html).toContain('Bayo checked in; Ada did not.')
    expect(html).toContain('Confirm walkover to Bayo (1–0)')
  })
  it('offers the mutual no-show when nobody came', () => {
    expect(render('none', 'no_check_ins')).toContain('Confirm mutual no-show')
  })
  it('has no button when both turned up', () => {
    expect(render('none', 'both_present_no_result')).not.toContain('<button')
  })
})

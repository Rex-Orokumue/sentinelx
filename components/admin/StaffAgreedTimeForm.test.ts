import { describe, it, expect, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

vi.mock('react-dom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-dom')>()),
  useFormState: () => [undefined, () => {}],
  useFormStatus: () => ({ pending: false }),
}))
vi.mock('@/lib/matches/scheduling-actions', () => ({ staffSetAgreedAt: vi.fn() }))

import { StaffAgreedTimeForm } from './StaffAgreedTimeForm'

describe('StaffAgreedTimeForm', () => {
  it('prefills the time in WAT and requires a note', () => {
    const html = renderToStaticMarkup(createElement(StaffAgreedTimeForm, { matchId: 'm1', agreedAt: '2027-03-05T19:00:00.000Z' }))
    expect(html).toContain('value="m1"')
    expect(html).toContain('value="2027-03-05T20:00"')
    expect(html).toMatch(/<input[^>]*name="note"[^>]*required/)
  })
})

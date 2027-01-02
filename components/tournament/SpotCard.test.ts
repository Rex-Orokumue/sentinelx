import { describe, it, expect, vi } from 'vitest'
import { createElement, type ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { NextIntlClientProvider } from 'next-intl'
import messages from '@/messages/en.json'

vi.mock('react-dom', async (orig) => ({
  ...(await orig<typeof import('react-dom')>()),
  useFormState: (_a: unknown, initial: unknown) => [initial, () => {}],
  useFormStatus: () => ({ pending: false }),
}))
vi.mock('@/lib/tournaments/waitlist-offer-actions', () => ({ acceptSpot: vi.fn() }))

import { SpotCard } from './SpotCard'

const render = (offerExpiresAt: string | null) =>
  renderToStaticMarkup(
    createElement(
      NextIntlClientProvider,
      { locale: 'en', messages, timeZone: 'Africa/Lagos' } as unknown as ComponentProps<typeof NextIntlClientProvider>,
      createElement(SpotCard, { registrationId: 'w1', title: 'Cup', position: 3, offerExpiresAt }),
    ),
  )

describe('SpotCard', () => {
  it('shows the waitlist position with no offer', () => {
    const html = render(null)
    expect(html).toContain('#3 on the waitlist')
    expect(html).not.toContain('<button')
  })
  it('offers the spot with its expiry in WAT', () => {
    const html = render('2027-03-04T17:00:00.000Z')
    expect(html).toContain('Accept before Thu 18:00 WAT')
    expect(html).toContain('value="w1"')
  })
})

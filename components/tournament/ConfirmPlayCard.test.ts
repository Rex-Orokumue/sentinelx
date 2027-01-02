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
vi.mock('@/lib/tournaments/confirm-actions', () => ({ confirmMySpot: vi.fn() }))

import { ConfirmPlayCard } from './ConfirmPlayCard'

describe('ConfirmPlayCard', () => {
  it('asks the entrant to confirm before the release time, in WAT', () => {
    const html = renderToStaticMarkup(
      createElement(
        NextIntlClientProvider,
        { locale: 'en', messages, timeZone: 'Africa/Lagos' } as unknown as ComponentProps<typeof NextIntlClientProvider>,
        createElement(ConfirmPlayCard, { registrationId: 'r1', title: 'Cup', answerBy: '2027-03-04T17:00:00.000Z' }),
      ),
    )
    expect(html).toContain('Are you still in for Cup?')
    expect(html).toContain('Confirm before Thu 18:00 WAT')
    expect(html).toContain('value="r1"')
    expect(html).toContain('I&#x27;m in')
  })
})

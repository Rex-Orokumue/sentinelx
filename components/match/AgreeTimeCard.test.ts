import { describe, it, expect, vi } from 'vitest'
import { createElement, type ComponentProps, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { NextIntlClientProvider } from 'next-intl'

vi.mock('react-dom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-dom')>()),
  useFormState: () => [undefined, () => {}],
  useFormStatus: () => ({ pending: false }),
}))
vi.mock('@/lib/matches/scheduling-actions', () => ({
  proposeMatchTimes: vi.fn(),
  respondToMatchTime: vi.fn(),
  withdrawMatchTimes: vi.fn(),
}))

import { AgreeTimeCard, type AgreeTimeCardProps } from './AgreeTimeCard'
import { MatchStepBar } from './MatchStepBar'
import en from '@/messages/en.json'
import fr from '@/messages/fr.json'
import pcm from '@/messages/pcm.json'

const props: AgreeTimeCardProps = {
  matchId: 'm1',
  opponentName: 'Bo',
  view: 'none',
  canAct: true,
  limitReached: false,
  agreedLabel: null,
  suggestions: [{ value: '2027-03-05T17:00:00.000Z', label: 'Fri 18:00' }],
  pending: [],
  customMin: '2027-03-05T00:00',
  customMax: '2027-03-05T23:59',
}

// The provider's props type requires `children`, which lint wants passed as an argument.
const inEnglish = (child: ReactElement) =>
  renderToStaticMarkup(
    createElement(
      NextIntlClientProvider,
      { locale: 'en', messages: en, timeZone: 'Africa/Lagos' } as unknown as ComponentProps<typeof NextIntlClientProvider>,
      child,
    ),
  )

const render = (over: Partial<AgreeTimeCardProps> = {}) => inEnglish(createElement(AgreeTimeCard, { ...props, ...over }))

describe('AgreeTimeCard', () => {
  const pending = [{ id: 'pr1', label: 'Fri 20:00' }]

  it('offers slot chips and another time when nothing is suggested yet', () => {
    const html = render()
    expect(html).toContain('name="slot"')
    expect(html).toContain('Fri 18:00')
    expect(html).toContain('name="customSlot"')
    expect(html).toContain('Send to Bo')
  })

  it('shows what I suggested with a withdraw button while waiting', () => {
    const html = render({ view: 'waiting', pending })
    expect(html).toContain('Waiting for Bo')
    expect(html).toContain('Fri 20:00')
    expect(html).toContain('Withdraw')
    expect(html).not.toContain('name="slot"')
  })

  it('lets me accept one of their times or turn the set down', () => {
    const html = render({ view: 'received', pending })
    expect(html).toContain('value="accept"')
    expect(html).toContain('value="pr1"')
    expect(html).toContain('value="decline"')
    expect(html).toContain('None work')
  })

  it('shows the agreed kick-off with a way to change it', () => {
    const html = render({ view: 'agreed', agreedLabel: 'Fri 20:00' })
    expect(html).toContain('Kick-off Fri 20:00 WAT')
    expect(html).toContain('Change time')
    expect(html).not.toContain('name="slot"')
  })

  it('offers WhatsApp with the consent line once a time is agreed', () => {
    const html = render({ view: 'agreed', agreedLabel: 'Fri 20:00', whatsappUrl: 'https://wa.me/234?text=x' })
    expect(html).toContain('href="https://wa.me/234?text=x"')
    expect(html).toContain('Your opponent can see your WhatsApp number for this match.')
    expect(render({ view: 'agreed', agreedLabel: 'Fri 20:00' })).not.toContain('wa.me')
  })

  it('fixes the time once check-in has opened', () => {
    const html = render({ view: 'locked', agreedLabel: 'Fri 20:00' })
    expect(html).not.toContain('Change time')
    expect(html).toContain('this time is fixed')
  })

  it('sends a player with no suggestions left to an admin', () => {
    const html = render({ limitReached: true })
    expect(html).toContain('Contact an admin')
    expect(html).not.toContain('name="slot"')
    expect(render({ view: 'received', pending, limitReached: true })).toContain('value="accept"')
  })

  it('offers no buttons to a squad member who is not captain', () => {
    const html = render({ canAct: false, view: 'received', pending })
    expect(html).toContain('captain')
    expect(html).not.toContain('<button')
  })

  it('has the same keys in every language', () => {
    const keys = (o: object, prefix = ''): string[] =>
      Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`])).sort()
    expect(keys(fr.matchScheduling)).toEqual(keys(en.matchScheduling))
    expect(keys(pcm.matchScheduling)).toEqual(keys(en.matchScheduling))
  })
})

describe('MatchStepBar', () => {
  it('marks the current step', () => {
    const html = inEnglish(createElement(MatchStepBar, { current: 'checkIn' }))
    expect(html).toContain('Agree time')
    expect(html).toContain('Submit result')
    expect(html.match(/aria-current="step"/g)).toHaveLength(1)
    expect(html).toMatch(/aria-current="step"[^>]*>[^<]*(<[^>]*>[^<]*)*?Check in/)
  })
})

import { describe, it, expect, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

vi.mock('react-dom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-dom')>()),
  useFormState: () => [undefined, () => {}],
}))
vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }))
vi.mock('@/lib/tournaments/actions', () => ({ registerForTournament: vi.fn() }))
vi.mock('@/lib/tournaments/waitlist-actions', () => ({ joinWaitlist: vi.fn() }))
vi.mock('./RegistrationGate', () => ({ RegistrationGate: () => null }))
vi.mock('./SquadEntryFlow', () => ({ SquadEntryFlow: () => null }))
vi.mock('@/components/dashboard/NextMatchInvitationCard', () => ({ NextMatchInvitationCard: () => null }))

import { RegistrationPanel } from './RegistrationPanel'

const props = {
  tournamentId: 't1', slug: 'cup', fee: 0, entryUnit: 'solo' as const, squadSize: null, mySquad: null,
  loginHref: '/login', prefill: { username: 'ada', whatsapp: '' }, rules: [], gameName: 'DLS',
  tournamentTitle: 'Cup', loggedIn: true, coinBalance: 0, walletBalance: 0, invitation: null,
  hasUsername: true, registrationFields: [], acceptsCoins: true,
}

const nameInput = (html: string) => html.match(/<input[^>]*name="displayName"[^>]*>/)?.[0] ?? ''

describe('RegistrationPanel name field', () => {
  it.each([
    ['registration form', 'can_register' as const],
    ['waitlist form', 'closed' as const],
  ])('%s shows the username and cannot be edited', (_label, view) => {
    const input = nameInput(renderToStaticMarkup(createElement(RegistrationPanel, { ...props, view })))

    expect(input).toContain('value="ada"')
    expect(input).toContain('readonly=""')
  })
})

describe('RegistrationPanel SX Coins choice', () => {
  const paid = { ...props, view: 'can_register' as const, fee: 500, coinBalance: 2000 }

  it.each([[true, true], [false, false]])('acceptsCoins %s shows the choice: %s', (acceptsCoins, shown) => {
    const html = renderToStaticMarkup(createElement(RegistrationPanel, { ...paid, acceptsCoins }))

    expect(html.includes('name="coinsUsed"')).toBe(shown)
  })
})

import { createElement, Fragment, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createTranslator } from 'next-intl'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import en from '@/messages/en.json'
import fr from '@/messages/fr.json'
import pcm from '@/messages/pcm.json'
import { trackEvent } from './track'

let messages: typeof en = en
vi.mock('next-intl/server', () => ({
  getTranslations: async () => createTranslator({ locale: 'en', messages, namespace: 'privacy' }),
}))

// Page chrome and locale links are not what is under test.
vi.mock('@/i18n/navigation', () => ({ Link: () => null }))
vi.mock('@/components/static/LegalDocShell', () => ({ LegalDocShell: () => null }))

afterEach(() => vi.unstubAllGlobals())

// The name the browser code really sets, so renaming the cookie fails this test.
function cookieName(): string {
  const document = { cookie: '', documentElement: { lang: 'en' } }
  vi.stubGlobal('window', {})
  vi.stubGlobal('document', document)
  vi.stubGlobal('location', { pathname: '/', protocol: 'https:' })
  vi.stubGlobal('navigator', { sendBeacon: () => true })
  trackEvent('signup_start')
  return document.cookie.split('=')[0]
}

let Page: () => Promise<ReactElement>
beforeAll(async () => {
  Page = (await import('@/app/[locale]/(public)/privacy/page')).default as never
}, 60_000)

describe.each([['en', en], ['fr', fr], ['pcm', pcm]] as const)('privacy page (%s)', (_locale, catalogue) => {
  it('lists the processors production uses, and no inactive ones', async () => {
    const text = JSON.stringify(catalogue.privacy)
    for (const name of ['Resend', 'Zolarux']) expect(catalogue.privacy.s4List).toContain(name)
    expect(text).not.toMatch(/Termii|\bMeta\b/)
  })

  it('does not call the required WhatsApp number optional, or say Paystack alone keeps bank details', () => {
    const { s2ProfileList, s2TournamentList, dataUses } = catalogue.privacy
    const number = s2ProfileList.split('</li>').find((item) => item.includes('WhatsApp'))!
    expect(number).not.toMatch(/optional|facultatif|opt in|consentez/i)
    expect(number).toMatch(/opponent|adversaires/i)
    expect(dataUses.whatsapp.basis).not.toMatch(/opt in|adhérez/i)
    expect(s2TournamentList).not.toMatch(/not by us|pas par nous|no be us/i)
  })

  it('is dated January 2027 and states one legal basis for the number throughout', () => {
    const { metaUpdated, dataUses, s6List } = catalogue.privacy
    expect(metaUpdated).toMatch(/2027/)
    // Consent covers only the optional updates, in the table and in the rights list alike.
    expect(dataUses.whatsapp.basis).toMatch(/contract|contrat/i)
    expect(dataUses.whatsapp.basis).toMatch(/consent/i)
    const withdraw = s6List.split('</li>').find((item) => /consent/i.test(item))!
    expect(withdraw).not.toMatch(/remove your WhatsApp number|supprimer votre numéro/i)
  })

  it('says a full event log stops recording instead of deleting early', () => {
    expect(catalogue.privacy.s2AutoList).not.toMatch(/oldest first|plus anciens|old ones first/i)
    expect(catalogue.privacy.s2AutoList).toMatch(/500,000|500 000/)
  })

  it('names the hosting provider, Supabase and Paystack, and not Vercel', async () => {
    messages = catalogue as typeof en
    const page = (await Page()) as ReactElement<{ sections: { id: string; body: ReactNode }[] }>
    const body = page.props.sections.find((s) => s.id === 'who-we-share-with')!.body
    const text = renderToStaticMarkup(createElement(Fragment, null, body))

    expect(text).not.toContain('Vercel')
    for (const name of ['Listed Hosting', 'Supabase', 'Paystack', 'YouTube', (catalogue === fr ? 'Connexion Google' : 'Google sign-in')]) expect(text).toContain(name)
  })

  it('explains the visit-counting cookie', async () => {
    const name = cookieName()
    vi.unstubAllGlobals()
    messages = catalogue as typeof en
    const page = (await Page()) as ReactElement<{ sections: { id: string; body: ReactNode }[] }>
    const body = page.props.sections.find((s) => s.id === 'what-we-collect')!.body
    const text = renderToStaticMarkup(createElement(Fragment, null, body))

    expect(name).toBe('sx_aid')
    for (const fact of [name, '180', '13', 'Do Not Track']) expect(text).toContain(fact)
    expect(text).toMatch(/500[,  ]000/)
  })
})

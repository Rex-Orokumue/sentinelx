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
  it('names the hosting provider, Supabase and Paystack, and not Vercel', async () => {
    messages = catalogue as typeof en
    const page = (await Page()) as ReactElement<{ sections: { id: string; body: ReactNode }[] }>
    const body = page.props.sections.find((s) => s.id === 'who-we-share-with')!.body
    const text = renderToStaticMarkup(createElement(Fragment, null, body))

    expect(text).not.toContain('Vercel')
    // The placeholder is replaced by the provider's name before any deploy.
    for (const name of ['[HOSTING PROVIDER]', 'Supabase', 'Paystack']) expect(text).toContain(name)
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

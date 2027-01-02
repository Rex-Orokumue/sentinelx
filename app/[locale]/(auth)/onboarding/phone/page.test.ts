// With no WhatsApp sender the web action still reports success, so the form must not be shown at all.
import { beforeEach, describe, expect, it, vi } from 'vitest'

let configured = false
vi.mock('@/lib/notifications/whatsapp-cloud-api', () => ({ isWhatsAppOtpConfigured: () => configured }))
vi.mock('next/navigation', () => ({
  notFound: () => { throw new Error('NOT_FOUND') },
  redirect: (to: string) => { throw new Error(`REDIRECT ${to}`) },
}))
vi.mock('next-intl/server', () => ({ getTranslations: async () => (key: string) => key }))
vi.mock('@/lib/supabase/server', () => ({ createClient: () => ({ auth: { getUser: async () => ({ data: { user: null } }) } }) }))
vi.mock('./OnboardingPhoneClient', () => ({ OnboardingPhoneClient: () => null }))

import OnboardingPhonePage from './page'

beforeEach(() => { configured = false })

describe('/onboarding/phone', () => {
  it('is not found when no sender is configured', async () => {
    await expect(OnboardingPhonePage()).rejects.toThrow('NOT_FOUND')
  })

  it('carries on as before when a sender is configured', async () => {
    configured = true
    await expect(OnboardingPhonePage()).rejects.toThrow('REDIRECT /login?next=/onboarding/phone')
  })
})

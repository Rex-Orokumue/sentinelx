import { describe, expect, it } from 'vitest'
import { assertNotProduction } from './production-guard.mjs'

const PRODUCTION = 'https://itxubrkbropttfdackmi.supabase.co'
const STAGING = 'https://ofxmoxpvwbemfouaowoa.supabase.co'

describe('assertNotProduction', () => {
  it('refuses the production project', () => {
    expect(() => assertNotProduction('tests', { NEXT_PUBLIC_SUPABASE_URL: PRODUCTION })).toThrow(
      /refusing to run tests/i,
    )
  })

  it('refuses the production project however the URL is cased or suffixed', () => {
    const url = 'HTTPS://ITXUBRKBROPTTFDACKMI.SUPABASE.CO/rest/v1'
    expect(() => assertNotProduction('build', { NEXT_PUBLIC_SUPABASE_URL: url })).toThrow(/production/i)
  })

  it('allows staging and an unset URL', () => {
    expect(() => assertNotProduction('build', { NEXT_PUBLIC_SUPABASE_URL: STAGING })).not.toThrow()
    expect(() => assertNotProduction('tests', {})).not.toThrow()
  })

  it('lets the deploy workflow build against production, only when it says so', () => {
    const env = { NEXT_PUBLIC_SUPABASE_URL: PRODUCTION, ALLOW_PRODUCTION_BUILD: '1' }
    expect(() => assertNotProduction('build', env)).not.toThrow()
  })

  it('never lets the allow flag open tests to production', () => {
    const env = { NEXT_PUBLIC_SUPABASE_URL: PRODUCTION, ALLOW_PRODUCTION_BUILD: '1' }
    expect(() => assertNotProduction('tests', env)).toThrow(/refusing to run tests/i)
  })

  it('does not echo the URL or any key in its message', () => {
    const env = { NEXT_PUBLIC_SUPABASE_URL: PRODUCTION, SUPABASE_SERVICE_ROLE_KEY: 'secret-value' }
    let message = ''
    try {
      assertNotProduction('build', env)
    } catch (error) {
      message = (error as Error).message
    }
    expect(message).toMatch(/refusing/i)
    expect(message).not.toContain('secret-value')
    expect(message).not.toContain('https:')
  })
})

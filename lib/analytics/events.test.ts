import { describe, expect, it } from 'vitest'
import { EVENT_NAMES, isBot, parseEvent } from './events'

const ANON = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890'
const body = (over: Record<string, unknown> = {}) => JSON.stringify({ name: 'join_click', anon_id: ANON, ...over })

describe('parseEvent', () => {
  it('accepts exactly the six event names', () => {
    expect([...EVENT_NAMES]).toEqual([
      'cup_page_view', 'join_click', 'signup_start', 'signup_step', 'share_click', 'card_link_visit',
    ])
    for (const name of EVENT_NAMES) expect(parseEvent(body({ name }))?.name).toBe(name)
    expect(parseEvent(body({ name: 'purchase' }))).toBeNull()
  })

  it('keeps only allow-listed props', () => {
    const props = {
      cup_slug: 'cup', game_slug: 'dls', src: 's', ref: 'sam', medium: 'm', referrer_host: 'wa.me',
      device_class: 'mobile', step: 2, email: 'x@y.z', username: 'sam', nested: { a: 1 },
    }
    expect(parseEvent(body({ props }))?.props).toEqual({
      cup_slug: 'cup', game_slug: 'dls', src: 's', ref: 'sam', medium: 'm', referrer_host: 'wa.me',
      device_class: 'mobile', step: 2,
    })
  })

  it('drops allowed keys whose value is not a short scalar', () => {
    expect(parseEvent(body({ props: { cup_slug: { a: 1 }, src: ['x'], step: null } }))?.props).toEqual({})
  })

  it('caps string lengths', () => {
    const event = parseEvent(body({ path: '/' + 'p'.repeat(500), locale: 'e'.repeat(50), props: { src: 's'.repeat(500) } }))
    expect(event?.path).toHaveLength(200)
    expect(event?.locale).toHaveLength(10)
    expect(event?.props.src).toHaveLength(100)
  })

  it('strips the query string and fragment from the path', () => {
    expect(parseEvent(body({ path: '/signup?email=a@b.c#x' }))?.path).toBe('/signup')
  })

  it('never returns a client-sent user_id', () => {
    const event = parseEvent(body({ user_id: 'someone-else', props: { user_id: 'x' } }))
    expect(JSON.stringify(event)).not.toContain('someone-else')
    expect(event?.props).toEqual({})
  })

  it('rejects oversized, malformed and incomplete bodies', () => {
    expect(parseEvent(body({ path: 'é'.repeat(1100) }))).toBeNull() // over 2 KB in bytes, not characters
    expect(parseEvent('{"name":')).toBeNull()
    expect(parseEvent('[]')).toBeNull()
    expect(parseEvent('null')).toBeNull()
    expect(parseEvent(JSON.stringify({ name: 'join_click' }))).toBeNull()
    expect(parseEvent(body({ anon_id: 'not an id!' }))).toBeNull()
    expect(parseEvent(body({ anon_id: 'a'.repeat(65) }))).toBeNull()
  })
})

describe('isBot', () => {
  it('recognizes crawlers and link previewers', () => {
    for (const ua of ['Googlebot/2.1', 'Mozilla/5.0 (compatible; bingbot/2.0)', 'WhatsApp/2.23.20 A',
      'facebookexternalhit/1.1', 'TelegramBot (like TwitterBot)', 'HeadlessChrome/120', ''])
      expect(isBot(ua), ua).toBe(true)
  })

  it('lets real phones through, including Cubot handsets', () => {
    expect(isBot('Mozilla/5.0 (Linux; Android 10; CUBOT KINGKONG) Chrome/120 Mobile')).toBe(false)
    expect(isBot('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1')).toBe(false)
  })
})

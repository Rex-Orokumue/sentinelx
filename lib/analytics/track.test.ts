import { afterEach, describe, expect, it, vi } from 'vitest'
import { trackEvent } from './track'

const sendBeacon = vi.fn((_url: string, _data: Blob) => true)
const fetchMock = vi.fn((_url: string, _init: RequestInit) => Promise.resolve(new Response(null)))

function browser(over: { doNotTrack?: string; sendBeacon?: unknown; cookie?: string } = {}) {
  const jar: string[] = over.cookie ? [over.cookie] : []
  const writes: string[] = []
  vi.stubGlobal('window', {})
  vi.stubGlobal('document', {
    get cookie() { return jar.join('; ') },
    set cookie(value: string) { writes.push(value); jar.push(value.split(';')[0]) },
    documentElement: { lang: 'pcm' },
  })
  vi.stubGlobal('location', { pathname: '/tournaments/cup', protocol: 'https:', search: '?email=a@b.c' })
  vi.stubGlobal('navigator', { doNotTrack: over.doNotTrack, sendBeacon: 'sendBeacon' in over ? over.sendBeacon : sendBeacon })
  vi.stubGlobal('fetch', fetchMock)
  return writes
}

const sent = async (call = 0) => JSON.parse(await sendBeacon.mock.calls[call][1].text())

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('trackEvent', () => {
  it('sends a JSON beacon with the path only, never the query', async () => {
    browser()
    trackEvent('cup_page_view', { cup_slug: 'cup', game_slug: 'dls' })
    expect(sendBeacon.mock.calls[0][0]).toBe('/api/events')
    expect(sendBeacon.mock.calls[0][1].type).toBe('application/json')
    const body = await sent()
    expect(body).toEqual({
      name: 'cup_page_view', anon_id: body.anon_id, path: '/tournaments/cup', locale: 'pcm',
      props: { cup_slug: 'cup', game_slug: 'dls' },
    })
    expect(body.anon_id).toMatch(/^[A-Za-z0-9_-]{8,64}$/)
  })

  it('sets the cookie once and reuses it', async () => {
    const writes = browser()
    trackEvent('join_click')
    trackEvent('join_click')
    expect(writes).toHaveLength(1)
    expect(writes[0]).toMatch(/^sx_aid=[^;]+; Max-Age=15552000; Path=\/; SameSite=Lax; Secure$/)
    expect((await sent(0)).anon_id).toBe((await sent(1)).anon_id)
  })

  it('does nothing under Do Not Track, not even the cookie', () => {
    const writes = browser({ doNotTrack: '1' })
    trackEvent('join_click')
    expect(sendBeacon).not.toHaveBeenCalled()
    expect(writes).toHaveLength(0)
  })

  it.each([['missing', undefined], ['refusing', () => false]])('falls back to a keepalive fetch when sendBeacon is %s', (_, beacon) => {
    browser({ sendBeacon: beacon })
    trackEvent('share_click')
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'POST', keepalive: true })
  })

  it('never throws', async () => {
    expect(() => trackEvent('join_click')).not.toThrow() // on the server
    browser({ sendBeacon: () => { throw new Error('blocked') } })
    expect(() => trackEvent('join_click')).not.toThrow()
    browser({ sendBeacon: undefined })
    fetchMock.mockRejectedValueOnce(new Error('offline'))
    expect(() => trackEvent('join_click')).not.toThrow()
    await Promise.resolve()
  })
})

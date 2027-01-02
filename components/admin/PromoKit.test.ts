import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { PromoKit } from './PromoKit'
import { PromoChecklist } from './PromoChecklist'

describe('PromoKit', () => {
  it('shows both texts, their WhatsApp links and the poster', () => {
    const html = renderToStaticMarkup(createElement(PromoKit, { text: { en: 'Join now', pcm: 'Enter now' }, url: 'https://x.test/t/a', posterHref: '/admin/tournaments/c1/poster' }))
    expect(html).toContain('Join now')
    expect(html).toContain('https://wa.me/?text=Enter%20now')
    expect(html).toContain('href="/admin/tournaments/c1/poster"')
    expect(html).toContain('Copy Pidgin')
  })
})

describe('PromoChecklist', () => {
  it('marks ticked and overdue steps', () => {
    const html = renderToStaticMarkup(createElement(PromoChecklist, {
      tournamentId: 'c1', now: new Date('2027-01-10T00:00:00Z'), toggle: async () => {},
      steps: [
        { step_key: 'reminder', due_at: '2027-01-08T20:00:00Z', done_at: null },
        { step_key: 'poster_status', due_at: '2027-01-04T08:00:00Z', done_at: '2027-01-04T09:00:00Z' },
      ],
    }))
    expect(html).toContain('Overdue — was due')
    expect(html).toContain('Tick Post a reminder')
    expect(html).toContain('Untick Post the poster as a WhatsApp Status')
  })
})

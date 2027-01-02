import { describe, it, expect } from 'vitest'
import { announcementText, campaignUrl, whatsappShareUrl, MAX_ANNOUNCEMENT_LENGTH } from './announcement-text'

const cup = {
  title: 'Weekly DLS Cup 4', gameName: 'Dream League Soccer', prizePool: 12000, registrationFee: 500,
  spotsLeft: 7, closesAt: '2027-01-10T20:00:00.000Z', url: 'https://sentinelxesports.com/tournaments/weekly-dls-cup-4',
}

describe('announcementText', () => {
  it('gives prize, fee, spots, closing time in WAT and the tagged link in English', () => {
    const text = announcementText('en', cup)
    for (const part of ['Weekly DLS Cup 4', '₦12,000', '₦500', '7 spots left', '21:00', `${cup.url}?src=wa&medium=announce`]) {
      expect(text).toContain(part)
    }
  })
  it('has a Pidgin version with the same facts', () => {
    const text = announcementText('pcm', cup)
    expect(text).toContain('Wetin you go win: ₦12,000')
    expect(text).toContain('7 space remain')
    expect(text).toContain('?src=wa&medium=announce')
    expect(text).not.toBe(announcementText('en', cup))
  })
  it('words a free, unlimited, full or undated cup', () => {
    expect(announcementText('en', { ...cup, registrationFee: 0 })).toContain('Entry: Free')
    expect(announcementText('en', { ...cup, spotsLeft: 1 })).toContain('1 spot left')
    expect(announcementText('en', { ...cup, spotsLeft: 0 })).toContain('Full')
    expect(announcementText('en', { ...cup, spotsLeft: 0 })).not.toMatch(/waitlist/i)
    expect(announcementText('pcm', { ...cup, spotsLeft: 0 })).not.toMatch(/waitlist/i)
    const open = announcementText('en', { ...cup, spotsLeft: null, closesAt: null, prizePool: 0 })
    expect(open).not.toMatch(/spot|closes|Prize/i)
  })
  it('stays within the length cap and keeps the link', () => {
    const text = announcementText('en', { ...cup, title: 'x'.repeat(2000) })
    expect(text.length).toBeLessThanOrEqual(MAX_ANNOUNCEMENT_LENGTH)
    expect(text).toContain('medium=announce')
  })
})

describe('links', () => {
  it('appends the campaign tag to a URL that already has a query', () => {
    expect(campaignUrl('https://x.test/t/a?x=1')).toBe('https://x.test/t/a?x=1&src=wa&medium=announce')
  })
  it('builds a wa.me share link', () => {
    expect(whatsappShareUrl('a b&c')).toBe('https://wa.me/?text=a%20b%26c')
  })
})

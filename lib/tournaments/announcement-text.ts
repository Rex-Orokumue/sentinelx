// Ready-to-paste announcement wording. Edit the strings here.
import { formatDateTime, formatNaira } from '@/lib/format'

export type AnnouncementLanguage = 'en' | 'pcm'

export interface AnnouncementCup {
  title: string
  gameName: string
  prizePool: number
  registrationFee: number
  spotsLeft: number | null // null = no limit
  closesAt: string | null
  url: string
}

export const MAX_ANNOUNCEMENT_LENGTH = 900 // keeps the wa.me URL well within limits
const MAX_TITLE = 80

const COPY = {
  en: {
    head: (game: string) => `🏆 ${game} tournament is open!`,
    prize: 'Prize pool',
    fee: 'Entry',
    free: 'Free',
    spots: (n: number) => (n === 0 ? 'Full — join the waitlist' : `${n} ${n === 1 ? 'spot' : 'spots'} left`),
    closes: (when: string) => `Registration closes ${when} (WAT)`,
    how: 'How to join: open the link, sign in and tap Register.',
  },
  pcm: {
    head: (game: string) => `🏆 ${game} tournament don open!`,
    prize: 'Wetin you go win',
    fee: 'Money to enter',
    free: 'Free',
    spots: (n: number) => (n === 0 ? 'E don full — join waitlist' : `${n} space remain`),
    closes: (when: string) => `Registration go close ${when} (WAT)`,
    how: 'How to join: open the link, sign in, press Register.',
  },
} as const

export function campaignUrl(url: string): string {
  return `${url}${url.includes('?') ? '&' : '?'}src=wa&medium=announce`
}

export function whatsappShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`
}

export function announcementText(language: AnnouncementLanguage, cup: AnnouncementCup): string {
  const c = COPY[language]
  const title = cup.title.length > MAX_TITLE ? `${cup.title.slice(0, MAX_TITLE - 1)}…` : cup.title
  const closes = formatDateTime(cup.closesAt)
  return [
    c.head(cup.gameName),
    title,
    '',
    cup.prizePool > 0 ? `${c.prize}: ${formatNaira(cup.prizePool)}` : null,
    `${c.fee}: ${cup.registrationFee > 0 ? formatNaira(cup.registrationFee) : c.free}`,
    cup.spotsLeft === null ? null : c.spots(cup.spotsLeft),
    closes ? c.closes(closes) : null,
    '',
    c.how,
    campaignUrl(cup.url),
  ]
    .filter((line) => line !== null)
    .join('\n')
}

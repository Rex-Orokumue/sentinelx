import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { TodayList } from './TodayList'
import { buildItem } from '@/lib/admin/today'

const now = new Date('2027-01-10T12:00:00Z')
const item = buildItem(
  { kind: 'withdrawal', title: 'Withdrawal request', subtitle: 'ada — ₦1,000', createdAt: '2027-01-09T10:00:00Z', dueAt: '2027-01-10T10:00:00Z', href: '/admin/wallet' },
  now,
)
const render = (props: Parameters<typeof TodayList>[0]) => renderToStaticMarkup(createElement(TodayList, props))

describe('TodayList', () => {
  it('shows the title, who it is about, its age, that it is overdue, and links to it', () => {
    const html = render({ items: [item], nextClosing: null })
    expect(html).toContain('href="/admin/wallet"')
    expect(html).toContain('Withdrawal request')
    expect(html).toContain('ada — ₦1,000')
    expect(html).toContain('1d')
    expect(html).toContain('Overdue')
  })
  it('says nothing is overdue and when the next cup closes', () => {
    const html = render({ items: [], nextClosing: { title: 'DLS Cup', registrationEnd: '2027-01-15T20:00:00Z' } })
    expect(html).toContain('Nothing needs doing')
    expect(html).toContain('DLS Cup')
    expect(html).toContain('15 Jan')
  })
})

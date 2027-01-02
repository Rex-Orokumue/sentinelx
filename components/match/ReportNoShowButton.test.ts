import { describe, it, expect, vi } from 'vitest'
import { createElement, type ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { NextIntlClientProvider } from 'next-intl'
import messages from '@/messages/en.json'

vi.mock('react-dom', async (orig) => ({
  ...(await orig<typeof import('react-dom')>()),
  useFormState: (_a: unknown, initial: unknown) => [initial, () => {}],
  useFormStatus: () => ({ pending: false }),
}))
vi.mock('@/lib/matches/report-noshow-actions', () => ({ reportNoShow: vi.fn(), respondToNoShowReport: vi.fn() }))

import { ReportNoShowButton } from './ReportNoShowButton'

const base = { matchId: 'm1', canReport: false, alreadyReported: false, reportedMe: null, deadline: null }
const render = (over: Record<string, unknown>) =>
  renderToStaticMarkup(
    createElement(
      NextIntlClientProvider,
      { locale: 'en', messages, timeZone: 'Africa/Lagos' } as unknown as ComponentProps<typeof NextIntlClientProvider>,
      createElement(ReportNoShowButton, { ...base, ...over } as ComponentProps<typeof ReportNoShowButton>),
    ),
  )

// 2027-03-05 00:00 WAT: the round ends on Thursday night.
const deadline = '2027-03-04T23:00:00.000Z'

describe('ReportNoShowButton', () => {
  it('offers nothing when there is nothing to report or answer', () => {
    expect(render({})).toBe('')
  })
  it('shows the deadline as the last minute of the round', () => {
    expect(render({ deadline })).toContain('Play by Thu 23:59 WAT')
  })
  it('shows the report button only to someone who may report', () => {
    expect(render({ canReport: true })).toContain('Report no-show')
    expect(render({ deadline })).not.toContain('Report no-show')
  })
  it('confirms a report that has been made', () => {
    expect(render({ alreadyReported: true })).toContain('Report sent')
  })
  it('asks the reported player to answer, then says it was sent', () => {
    expect(render({ reportedMe: 'unanswered' })).toContain('<textarea')
    const done = render({ reportedMe: 'answered' })
    expect(done).not.toContain('<textarea')
    expect(done).toContain('Your reply was sent')
  })
})

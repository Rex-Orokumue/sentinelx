import { isValidElement, type ReactElement, type ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PostView } from '@/lib/community/feed-query'

const trackEvent = vi.fn()
vi.mock('@/lib/analytics/track', () => ({ trackEvent: (...a: unknown[]) => trackEvent(...a) }))
vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  useEffect: (effect: () => void) => effect(),
  useRef: (value: unknown) => ({ current: value }),
}))

import { TrackOnMount } from './TrackOnMount'
import { TrackedShareLink } from './TrackedShareLink'
import { ShareButton } from '@/components/community/ShareButton'
import { RegistrationPanel } from '@/components/tournament/RegistrationPanel'

type Clickable = ReactElement<{ onClick?: () => void; children?: ReactNode }>
function clickable(node: ReactNode): Clickable | undefined {
  if (Array.isArray(node)) return node.map(clickable).find(Boolean)
  if (!isValidElement(node)) return undefined
  const element = node as Clickable
  return element.props.onClick ? element : clickable(element.props.children)
}

beforeEach(() => trackEvent.mockClear())

describe('event emitters', () => {
  it('TrackOnMount fires its event', () => {
    TrackOnMount({ event: 'cup_page_view', props: { cup_slug: 'cup' } })
    expect(trackEvent.mock.calls).toEqual([['cup_page_view', { cup_slug: 'cup' }]])
  })

  it('ShareButton fires share_click with no post details', () => {
    const post = { id: 'p1', postType: 'general', content: 'hello', matchResult: null } as unknown as PostView
    clickable(ShareButton({ post }))!.props.onClick!()
    expect(trackEvent.mock.calls).toEqual([['share_click']])
  })

  it('the signed-out Register link fires join_click for that cup', () => {
    const panel = RegistrationPanel({
      view: 'guest', tournamentId: 't', slug: 'cup', fee: 500, entryUnit: 'solo', squadSize: null, mySquad: null,
      loginHref: '/login', prefill: { username: '', whatsapp: '' }, rules: [], gameName: 'DLS', tournamentTitle: 'Cup',
      loggedIn: false, coinBalance: 0, walletBalance: 0, invitation: null, hasUsername: false, registrationFields: [], acceptsCoins: true,
    })
    clickable(panel)!.props.onClick!()
    expect(trackEvent.mock.calls).toEqual([['join_click', { cup_slug: 'cup' }]])
  })

  it('the cup page share link fires share_click marked with the cup', () => {
    const link = TrackedShareLink({ href: 'https://wa.me/?text=x', props: { cup_slug: 'cup' }, children: 'Share' })
    clickable(link)!.props.onClick!()
    expect(trackEvent.mock.calls).toEqual([['share_click', { cup_slug: 'cup' }]])
  })
})

import { describe, it, expect, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

vi.mock('@/components/shared/HexAvatar', () => ({ HexAvatar: () => null }))
vi.mock('./ProfilePlayerActions', () => ({ ProfilePlayerActions: () => null }))

import { ProfileHeader } from './ProfileHeader'

describe('ProfileHeader', () => {
  it('shows the name with the @username under it', () => {
    const profile = {
      id: 'p1', username: 'Yvonne', displayName: 'HOOLIGANS', country: null, createdAt: null,
      sentinelTier: null, membershipTier: 'recruit', seasonRank: null, followerCount: 0, followingCount: 0,
    }
    const html = renderToStaticMarkup(createElement(ProfileHeader, { profile, viewerId: 'p1' } as never))

    expect(html).toMatch(/HOOLIGANS<\/h1>.*@Yvonne/)
  })
})

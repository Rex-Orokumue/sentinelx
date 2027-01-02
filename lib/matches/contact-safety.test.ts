import { describe, it, expect } from 'vitest'
import { blockedOpponentIds } from './contact-safety'

const client = (rows: { blocker_id: string; blocked_id: string }[]) =>
  ({ from: () => ({ select: () => ({ or: async () => ({ data: rows, error: null }) }) }) }) as never

describe('blockedOpponentIds', () => {
  it('counts a block in either direction, only for the given opponents', async () => {
    const rows = [
      { blocker_id: 'me', blocked_id: 'o1' },
      { blocker_id: 'o2', blocked_id: 'me' },
      { blocker_id: 'me', blocked_id: 'someone' },
    ]
    expect(Array.from(await blockedOpponentIds(client(rows), 'me', ['o1', 'o2', 'o3'])).sort()).toEqual(['o1', 'o2'])
  })

  it('treats every opponent as blocked when the block list cannot be read', async () => {
    const broken = { from: () => ({ select: () => ({ or: async () => ({ data: null, error: { message: 'x' } }) }) }) } as never
    expect(Array.from(await blockedOpponentIds(broken, 'me', ['o1']))).toEqual(['o1'])
  })
})

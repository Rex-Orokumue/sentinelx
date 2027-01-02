import type { createAdminClient } from '@/lib/supabase/admin'

type Admin = ReturnType<typeof createAdminClient>

// Which of `opponentIds` have a block with `userId`, in either direction. Fails
// closed: if the block list cannot be read, no number is shown.
export async function blockedOpponentIds(admin: Admin, userId: string, opponentIds: string[]): Promise<Set<string>> {
  if (opponentIds.length === 0) return new Set()
  const { data, error } = await admin
    .from('dm_blocks')
    .select('blocker_id, blocked_id')
    .or(`blocker_id.eq.${userId},blocked_id.eq.${userId}`)
  if (error) return new Set(opponentIds)
  const others = new Set((data ?? []).map((b) => (b.blocker_id === userId ? b.blocked_id : b.blocker_id)))
  return new Set(opponentIds.filter((id) => others.has(id)))
}

// The events table is capped by not recording, never by deleting history early.
// POST /api/events is the only writer, so the cap is enforced here.
import { createAdminClient } from '@/lib/supabase/admin'

export const MAX_EVENT_ROWS = 500_000
const REFRESH_MS = 60_000

let known: { count: number; at: number } | null = null

export async function countEvents(): Promise<number | null> {
  try {
    const { count, error } = await createAdminClient()
      .from('analytics_events')
      .select('id', { count: 'exact', head: true })
    return error ? null : count
  } catch {
    return null
  }
}

/** Counted at most once a minute. An unreadable count never stops recording by itself. */
export async function eventsFull(now = Date.now()): Promise<boolean> {
  if (!known || now - known.at >= REFRESH_MS) {
    // Claimed before awaiting, so a burst of requests counts only once.
    known = { count: known?.count ?? 0, at: now }
    const count = await countEvents()
    if (count !== null) known.count = count
    if (known.count >= MAX_EVENT_ROWS) console.warn('[events] table is full; new events are not recorded')
  }
  return known.count >= MAX_EVENT_ROWS
}

export function noteInserted(): void {
  if (known) known.count++
}

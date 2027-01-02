import { createAdminClient } from '@/lib/supabase/admin'
import { resolvePendingNoShowMatches } from '@/lib/matches/noshow-actions'
import { withHeartbeat } from '@/lib/ops/with-heartbeat'

export const POST = withHeartbeat('resolve-noshow-matches', async (req) => {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return new Response('Unauthorized', { status: 401 })
  }

  const admin = createAdminClient()
  const { flagged } = await resolvePendingNoShowMatches(admin)

  return Response.json({ flagged })
})

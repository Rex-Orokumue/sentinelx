import { createAdminClient } from '@/lib/supabase/admin'
import { withHeartbeat } from '@/lib/ops/with-heartbeat'
import { runConfirmToPlay } from '@/lib/tournaments/confirm-run'
import { sweepWaitlistOffers } from '@/lib/tournaments/waitlist-offer-service'

export const POST = withHeartbeat('confirm-to-play', async (req) => {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return new Response('Unauthorized', { status: 401 })
  }
  const admin = createAdminClient()
  const counts = await runConfirmToPlay(admin, new Date())
  // After releases, so a freed spot is offered in the same run.
  return Response.json({ ...counts, offered: await sweepWaitlistOffers(admin) })
})

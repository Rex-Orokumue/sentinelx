import { createAdminClient } from '@/lib/supabase/admin'
import { withHeartbeat } from '@/lib/ops/with-heartbeat'
import { runConfirmToPlay } from '@/lib/tournaments/confirm-run'

export const POST = withHeartbeat('confirm-to-play', async (req) => {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return new Response('Unauthorized', { status: 401 })
  }
  return Response.json(await runConfirmToPlay(createAdminClient(), new Date()))
})

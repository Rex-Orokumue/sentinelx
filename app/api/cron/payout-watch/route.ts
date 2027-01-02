import { createAdminClient } from '@/lib/supabase/admin'
import { withHeartbeat } from '@/lib/ops/with-heartbeat'
import { runPayoutWatch } from '@/lib/wallet/payout-watch'

export const POST = withHeartbeat('payout-watch', async (req) => {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return new Response('Unauthorized', { status: 401 })
  }
  return Response.json(await runPayoutWatch(createAdminClient(), new Date()))
})

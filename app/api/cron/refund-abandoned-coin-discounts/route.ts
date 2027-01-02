import { createAdminClient } from '@/lib/supabase/admin'
import { refundAbandonedCoinDiscounts } from '@/lib/tournaments/coin-discount-refund'
import { withHeartbeat } from '@/lib/ops/with-heartbeat'

export const POST = withHeartbeat('refund-abandoned-coin-discounts', async (req) => {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return new Response('Unauthorized', { status: 401 })
  }
  const admin = createAdminClient()
  const result = await refundAbandonedCoinDiscounts(admin)
  return Response.json(result)
})

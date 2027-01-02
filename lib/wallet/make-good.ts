// The consequence of missing the 24h payout promise. Never touches naira: wallet debits and
// refunds are unchanged, and SX Coins cannot be cashed out.
import type { createAdminClient } from '@/lib/supabase/admin'
import { recordCoinTransaction } from '@/lib/coins/service'
import { notifyInAppOf } from '@/lib/notifications/inbox'
import { pushToPlayer } from '@/lib/notifications/push'
import { isLate } from '@/lib/admin/payout-timer'

export const MAKE_GOOD_COINS = 200 // ₦100 value

export async function applyMakeGood(
  admin: ReturnType<typeof createAdminClient>,
  w: { withdrawalId: string; playerId: string; requestedAt: string; resolvedAt: string },
): Promise<void> {
  if (!isLate(w.requestedAt, w.resolvedAt)) return
  // A unique index allows one 'payout_make_good' row per withdrawal, so a repeat returns null here.
  const balance = await recordCoinTransaction(admin, w.playerId, MAKE_GOOD_COINS, 'payout_make_good', w.withdrawalId, 'Apology for a late bank payout')
  if (balance === null) return
  const message = { type: 'payout_late' as const, coins: MAKE_GOOD_COINS }
  await notifyInAppOf(w.playerId, message, 'wallet_credited', '/dashboard/wallet')
  await pushToPlayer(w.playerId, message, { url: '/dashboard/wallet' })
}

'use server'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { requireAdmin } from '@/lib/admin/auth'
import { notifyInApp } from '@/lib/notifications/inbox'
import { notifyBoth } from '@/lib/notifications/send'
import { formatNaira } from '@/lib/format'
import { creditWallet } from './service'
import { applyMakeGood } from './make-good'

export type WalletWithdrawalResolveState = { error?: string; success?: boolean } | undefined

export async function resolveWalletWithdrawal(
  _prev: WalletWithdrawalResolveState,
  formData: FormData,
): Promise<WalletWithdrawalResolveState> {
  await requireAdmin()
  const id = String(formData.get('id') ?? '')
  const action = String(formData.get('action') ?? '')
  const note = String(formData.get('note') ?? '').trim()
  if (!id) return { error: 'Missing request.' }
  if (action !== 'paid' && action !== 'rejected') return { error: 'Choose paid or rejected.' }
  if (action === 'rejected' && !note) return { error: 'Enter a reason for the rejection.' }

  const admin = createAdminClient()
  const { data: wr } = await admin
    .from('withdrawal_requests')
    .select('status, player_id, amount, requested_at')
    .eq('id', id)
    .maybeSingle()
  if (!wr) return { error: 'Request not found.' }
  if (wr.status !== 'pending') return { error: 'This request has already been resolved.' }

  // Only a request that is still pending can change, so of two admins acting at once exactly
  // one gets a row back. Everything after this (refund, notices) is that admin's alone.
  const resolvedAt = new Date().toISOString()
  const { data: changed, error } = await admin
    .from('withdrawal_requests')
    .update({
      status: action === 'paid' ? 'paid' : 'rejected',
      admin_note: note || null,
      resolved_at: resolvedAt,
    })
    .eq('id', id)
    .eq('status', 'pending')
    .select('id')
  if (error) return { error: 'Could not resolve the request. Please try again.' }
  if (!changed?.length) return { error: 'This request has already been resolved.' }

  let refundFailed = false

  if (action === 'rejected') {
    // The debited amount was reserved at request time — give it back.
    const refund = await creditWallet(admin, wr.player_id, wr.amount, 'withdrawal_reversal', id, note)
    refundFailed = !refund.ok
  }

  if (action === 'paid') {
    void notifyBoth(wr.player_id, { type: 'prize_credited', amount: formatNaira(wr.amount) }, 'prize_credited', {
      link: '/dashboard/wallet',
    })
    await applyMakeGood(admin, {
      withdrawalId: id,
      playerId: wr.player_id,
      requestedAt: wr.requested_at,
      resolvedAt,
    })
  } else {
    void notifyInApp({
      playerId: wr.player_id,
      type: 'withdrawal_rejected',
      title: 'Withdrawal rejected',
      body: note ? `Your withdrawal request was rejected: ${note}` : 'Your withdrawal request was rejected.',
      link: '/dashboard/wallet',
    })
  }

  if (refundFailed) {
    // The request cannot be rejected again, so leave a trace that outlives this screen. No
    // revalidate here: it would drop the row from the queue and the error with it.
    const { error: noteError } = await admin
      .from('withdrawal_requests')
      .update({ admin_note: `${note} — REFUND FAILED, check the wallet` })
      .eq('id', id)
    if (noteError) console.error('[wallet] could not mark a failed refund', { id, message: noteError.message })
    return {
      error: `The request is rejected, but the ${formatNaira(wr.amount)} refund failed. Check the player’s wallet history, and credit it by hand if the refund is not there.`,
    }
  }

  revalidatePath('/admin/wallet')
  revalidatePath('/dashboard')
  return { success: true }
}

export type AdminCreditState = { error?: string; success?: boolean } | undefined

export async function adminCreditWallet(
  _prev: AdminCreditState,
  formData: FormData,
): Promise<AdminCreditState> {
  await requireAdmin()
  const username = String(formData.get('username') ?? '').trim()
  const amount = Number(formData.get('amount'))
  const note = String(formData.get('note') ?? '').trim()
  if (!username) return { error: 'Enter a username.' }
  if (!Number.isInteger(amount) || amount <= 0) return { error: 'Enter a whole naira amount greater than 0.' }
  if (!note) return { error: 'Enter a note explaining this credit.' }

  const supabase = createClient()
  const { data: player } = await supabase
    .from('profiles')
    .select('id')
    .eq('username', username)
    .maybeSingle()
  if (!player) return { error: `No player found with username "${username}".` }

  const admin = createAdminClient()
  const credit = await creditWallet(admin, player.id, amount, 'admin_credit', null, note)
  if (!credit.ok) {
    // Nothing was credited: say so, and do not tell the player their wallet was topped up.
    return { error: 'The credit failed and nothing was added. Check the player’s wallet history before trying again.' }
  }
  await notifyInApp({
    playerId: player.id,
    type: 'wallet_credited',
    title: 'Wallet credited',
    body: `${formatNaira(amount)} was added to your wallet: ${note}`,
    link: '/dashboard/wallet',
  })

  revalidatePath('/admin/wallet')
  revalidatePath('/dashboard')
  return { success: true }
}

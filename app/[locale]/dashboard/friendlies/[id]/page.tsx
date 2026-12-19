import { PlayerName } from '@/components/shared/PlayerName'
import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { MatchRoom } from '@/components/friendly/MatchRoom'
import { toWhatsAppNumber } from '@/lib/phone/number'

export const metadata: Metadata = {
  title: 'Match Room · SentinelX',
  robots: { index: false, follow: false },
}

type ProfileRef =
  | { username: string | null; display_name: string | null; country: string | null }
  | { username: string | null; display_name: string | null; country: string | null }[]
  | null
function first(p: ProfileRef) {
  return Array.isArray(p) ? p[0] ?? null : p
}
function nameOf(p: ReturnType<typeof first>): string {
  return p?.display_name ?? p?.username ?? 'Player'
}

export default async function MatchRoomPage({ params }: { params: { id: string } }) {
  const supabase = createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect(`/login?next=/dashboard/friendlies/${params.id}`)

  const { data: raw } = await supabase
    .from('friendly_matches')
    .select(
      'id, challenger_id, opponent_id, stake_amount, stake_currency, status, challenger_paid, opponent_paid, ' +
        'game_code, score_challenger, score_opponent, winner_id, ' +
        'challenger:profiles!friendly_matches_challenger_id_fkey(username, display_name, country), ' +
        'opponent:profiles!friendly_matches_opponent_id_fkey(username, display_name, country)',
    )
    .eq('id', params.id)
    .maybeSingle()
  if (!raw) notFound()
  // Two profile FK embeds in one select exceed the type-level select parser
  // (a known gotcha in this codebase) — cast to an explicit row shape.
  const data = raw as unknown as {
    id: string
    challenger_id: string
    opponent_id: string
    stake_amount: number | null
    stake_currency: 'naira' | 'coins' | null
    status: string
    challenger_paid: boolean
    opponent_paid: boolean
    game_code: string | null
    score_challenger: number | null
    score_opponent: number | null
    winner_id: string | null
    challenger: ProfileRef
    opponent: ProfileRef
  }
  if (user.id !== data.challenger_id && user.id !== data.opponent_id) notFound()

  const { data: myResultRow } = await supabase
    .from('friendly_match_results')
    .select('id')
    .eq('friendly_match_id', params.id)
    .eq('submitted_by', user.id)
    .maybeSingle()
  const mySubmitted = !!myResultRow
  const outcome: 'win' | 'loss' | 'draw' =
    data.winner_id === null ? 'draw' : data.winner_id === user.id ? 'win' : 'loss'

  const isChallenger = user.id === data.challenger_id
  const me = isChallenger ? first(data.challenger as ProfileRef) : first(data.opponent as ProfileRef)
  const opponent = isChallenger ? first(data.opponent as ProfileRef) : first(data.challenger as ProfileRef)
  const opponentId = isChallenger ? data.opponent_id : data.challenger_id
  const { data: opponentPrivate } = await createAdminClient()
    .from('profiles')
    .select('whatsapp_number')
    .eq('id', opponentId)
    .maybeSingle()
  const opponentWhatsappUrl = (() => {
    const num = toWhatsAppNumber(opponentPrivate?.whatsapp_number, { country: opponent?.country })
    if (!num) return null
    return `https://wa.me/${num}?text=${encodeURIComponent("Hey! Let's coordinate our friendly match on Sentinel X")}`
  })()

  return (
    <div className="mx-auto max-w-lg px-4 pb-20 pt-6">
      <h1 className="mb-1 text-xl font-black text-white">Match Room</h1>
      <p className="mb-6 text-sm text-slate-400">
        <PlayerName name={nameOf(me)} username={me?.username} /> vs <PlayerName name={nameOf(opponent)} username={opponent?.username} />
        {data.stake_amount
          ? data.stake_currency === 'coins'
            ? ` · ${data.stake_amount} coins stake`
            : ` · ₦${data.stake_amount} stake`
          : ' · Free friendly'}
      </p>
      <MatchRoom
        matchId={data.id}
        status={data.status}
        stakeAmount={data.stake_amount}
        stakeCurrency={data.stake_currency}
        isChallenger={isChallenger}
        challengerPaid={data.challenger_paid}
        opponentPaid={data.opponent_paid}
        gameCode={data.game_code}
        opponentWhatsappUrl={opponentWhatsappUrl}
        scoreChallenger={data.score_challenger}
        scoreOpponent={data.score_opponent}
        mySubmitted={mySubmitted}
        outcome={outcome}
      />
    </div>
  )
}

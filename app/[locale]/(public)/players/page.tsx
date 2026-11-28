import { createClient } from '@/lib/supabase/server'
import { PlayerCard } from '@/components/player/PlayerCard'
import { searchPlayers } from '@/lib/players/service'
import { buildMetadata } from '@/lib/seo/metadata'
import type { Locale } from '@/i18n/locales'
import { DEFAULT_OG_IMAGE } from '@/lib/seo/site'

export async function generateMetadata({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params
  return buildMetadata({
    title: 'Players · SentinelX Esports',
    description: 'Browse and search Sentinel X players by username or name.',
    path: '/players', // canonical intentionally omits the `q` filter param
    image: DEFAULT_OG_IMAGE,
    locale,
  })
}

export default async function PlayersPage(props: { searchParams: Promise<{ q?: string }> }) {
  const searchParams = await props.searchParams;
  const q = (searchParams.q ?? '').trim()
  const supabase = createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const players = await searchPlayers(supabase, q, user?.id ?? null)

  return (
    <div className="mx-auto max-w-2xl px-4 pb-20 pt-6">
      <h1 className="mb-6 text-xl font-black text-white">Players</h1>
      <form action="/players" className="mb-6">
        <input
          type="search"
          name="q"
          defaultValue={q}
          placeholder="Search by username or name…"
          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:border-violet-500 focus:outline-none"
        />
      </form>
      {players.length === 0 ? (
        <p className="rounded-2xl border border-slate-800 bg-slate-900/50 p-6 text-center text-sm text-slate-500">
          No players found.
        </p>
      ) : (
        <div className="space-y-2">
          {players.map((p) => (
            <PlayerCard key={p.username} player={p} />
          ))}
        </div>
      )}
    </div>
  )
}

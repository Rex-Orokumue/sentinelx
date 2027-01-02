import Link from 'next/link'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { SpotCard } from '@/components/tournament/SpotCard'
import { loadMyWaitlist } from '@/lib/tournaments/waitlist-offer-service'
import { ConfirmPlayCard } from '@/components/tournament/ConfirmPlayCard'
import { loadPendingConfirmations } from '@/lib/tournaments/confirm-view'
import { heldSpots, offerLapsed } from '@/lib/tournaments/capacity'
import { resolveRegistrationView } from '@/lib/tournaments/view'
import { RegistrationPanel } from '@/components/tournament/RegistrationPanel'
import { TrackOnMount } from '@/components/analytics/TrackOnMount'
import { TrackedShareLink } from '@/components/analytics/TrackedShareLink'
import { formatDate, formatNaira } from '@/lib/format'
import ReactMarkdown from 'react-markdown'
import { RegistrationCountdown } from '@/components/tournament/RegistrationCountdown'
import { buildMetadata, hiddenMetadata } from '@/lib/seo/metadata'
import type { Locale } from '@/i18n/locales'
import { SITE_URL } from '@/lib/seo/site'
import { JsonLd } from '@/components/seo/JsonLd'
import { buildTournamentJsonLd } from '@/lib/seo/schema/event'
import { buildBreadcrumbJsonLd } from '@/lib/seo/schema/breadcrumb'
import { getCoinBalance } from '@/lib/coins/service'
import { GameBadge } from '@/components/game/GameBadge'
import { resolveGameIconUrl } from '@/lib/games/icon'
import { ChampionBanner } from '@/components/tournaments/ChampionBanner'
import { NoWinnerBanner } from '@/components/tournaments/NoWinnerBanner'
import { fetchChampions } from '@/lib/tournaments/champions'
import { isClosedWithoutWinner } from '@/lib/tournaments/no-winner'
import { gameGenreEmoji } from '@/lib/games/genre-emoji'
import { splitRules } from '@/lib/tournaments/split-rules'
import { safeFetchRegistrationFields } from '@/lib/tournaments/registration-fields'

const STATUS: Record<string, { label: string; cls: string }> = {
  active:              { label: 'LIVE',        cls: 'bg-red-500/20 text-red-400 border-red-500/30' },
  registration_open:   { label: 'OPEN',        cls: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30' },
  registration_closed: { label: 'REG. CLOSED', cls: 'bg-violet-500/20 text-violet-400 border-violet-500/30' },
  completed:           { label: 'ENDED',       cls: 'bg-slate-500/20 text-slate-400 border-slate-500/30' },
}

async function getTournament(slug: string) {
  const supabase = createClient()
  const { data } = await supabase
    .from('tournaments')
    .select(
      'id, title, slug, is_test, description, banner_url, card_image_url, prize_pool, registration_fee, status, format, max_players, registration_end, tournament_start, tournament_end, rules, invitation_only, entry_unit, squad_size, accepts_coins, game_id, games(name, icon_url, slug, category), game_modes(name), game_mode_formats(name), game_mode_maps(name), game_mode_match_rules(name)',
    )
    .eq('slug', slug)
    .maybeSingle()
  return data
}

export async function generateMetadata({
  params,
}: {
  params: { slug: string; locale: Locale }
}): Promise<Metadata> {
  const t = await getTournament(params.slug)
  if (!t || t.status === 'draft') return { title: 'Tournament — Sentinel X' }
  if (t.is_test) return hiddenMetadata('Tournament — Sentinel X')
  const title = `${t.title} — Sentinel X`
  const description =
    t.description?.slice(0, 160) ??
    `${formatNaira(t.prize_pool)} prize pool. Entry ${formatNaira(t.registration_fee)}. Compete on Sentinel X.`
  return buildMetadata({
    title,
    description,
    path: `/tournaments/${t.slug}`,
    image: t.banner_url ?? undefined,
    locale: params.locale,
  })
}

export default async function TournamentDetailPage({
  params,
  searchParams,
}: {
  params: { slug: string }
  searchParams: { paid?: string; payment?: string }
}) {
  const supabase = createClient()
  const t = await getTournament(params.slug)
  if (!t || t.status === 'draft') notFound()

  // The paidCount query uses the service-role client because the RLS policy on
  // tournament_registrations restricts SELECT to own-row + staff. A regular
  // user's client would return count = 0 or 1 instead of the real total.
  const admin = createAdminClient()
  const [{ count: paidCount }, { data: { user } }] = await Promise.all([
    admin
      .from('tournament_registrations')
      .select('id', { count: 'exact', head: true })
      .eq('tournament_id', t.id)
      .eq('payment_status', 'paid'),
    supabase.auth.getUser(),
  ])

  let existingStatus: string | null = null
  let registrationStatus: string | null = null
  let prefill = { username: '', whatsapp: '' }
  let coinBalance = 0
  let walletBalance = 0
  let invitation: { id: string; rank: number; deadline: string; tournamentTitle: string; fee: number; status: string; slug: string } | null = null
  let hasUsername = true
  if (user) {
    const [{ data: reg }, { data: profile }, balance, { data: wallet }, { data: invite }] = await Promise.all([
      supabase
        .from('tournament_registrations')
        .select('payment_status, status, offered_at, offer_expires_at')
        .eq('tournament_id', t.id)
        .eq('player_id', user.id)
        .maybeSingle(),
      admin
        .from('profiles')
        .select('whatsapp_number, username')
        .eq('id', user.id)
        .maybeSingle(),
      getCoinBalance(admin, user.id),
      supabase.from('wallets').select('balance').eq('player_id', user.id).maybeSingle(),
      supabase.from('tournament_invitations').select('id, status, rank_at_invite, expires_at')
        .eq('tournament_id', t.id).eq('player_id', user.id).maybeSingle(),
    ])
    const lapsed = offerLapsed(reg, t.registration_fee)
    existingStatus = lapsed ? null : (reg?.payment_status ?? null)
    registrationStatus = lapsed ? null : (reg?.status ?? null)
    prefill = { username: profile?.username ?? '', whatsapp: profile?.whatsapp_number ?? '' }
    coinBalance = balance
    walletBalance = wallet?.balance ?? 0
    if (invite && (invite.status === 'accepted' && reg?.payment_status !== 'paid' || invite.status === 'pending' && new Date(invite.expires_at) > new Date())) {
      invitation = { id: invite.id, rank: invite.rank_at_invite, deadline: invite.expires_at, tournamentTitle: t.title,
        fee: t.registration_fee, status: invite.status, slug: t.slug }
    }
    hasUsername = !!profile?.username
  }

  const registrationFields = await safeFetchRegistrationFields(supabase, t.game_id)

  const held = await heldSpots(admin, t.id, t.registration_fee)
  const view = resolveRegistrationView({
    status: t.status,
    loggedIn: !!user,
    paidCount: (paidCount ?? 0) + held,
    maxPlayers: t.max_players,
    existingStatus,
    registrationStatus,
    invitationOnly: t.invitation_only,
  })

  let mySquad: { name: string; inviteCode: string; memberCount: number; teamSize: number } | null = null
  if (user && t.entry_unit === 'squad' && view === 'registered') {
    const { data: membership } = await supabase
      .from('squad_members')
      .select('squad_id, squads(name, invite_code)')
      .eq('tournament_id', t.id)
      .eq('player_id', user.id)
      .maybeSingle()
    if (membership) {
      const squad = Array.isArray(membership.squads) ? membership.squads[0] : membership.squads
      const { count } = await supabase
        .from('squad_members')
        .select('*', { count: 'exact', head: true })
        .eq('squad_id', membership.squad_id)
      if (squad) {
        mySquad = { name: squad.name, inviteCode: squad.invite_code, memberCount: count ?? 0, teamSize: t.squad_size ?? 0 }
      }
    }
  }

  const status = STATUS[t.status] ?? STATUS.completed
  const start = formatDate(t.tournament_start)
  const game = t.games as { name: string; icon_url: string | null; slug: string; category: string | null } | null

  // Mode-based tournaments (Free Fire, PUBG Mobile, …) carry Mode / Format /
  // Map / Rules; football ones have NULL in all four and must render no line
  // at all — not an empty separator.
  const modeLine = [
    (t.game_modes as { name: string } | null)?.name,
    (t.game_mode_formats as { name: string } | null)?.name,
    (t.game_mode_maps as { name: string } | null)?.name,
    (t.game_mode_match_rules as { name: string } | null)?.name,
  ]
    .filter(Boolean)
    .join(' · ')
  // Detail-page hero: the tournament's own upload, else its banner, else the
  // game's artwork. Falls to the genre emoji only if a game has no art at all.
  const heroImage = t.card_image_url?.trim() || t.banner_url || resolveGameIconUrl(game)
  const shareText = `${t.title} on Sentinel X — ${formatNaira(t.prize_pool)} prize pool 🎮 ${SITE_URL}/tournaments/${t.slug}`

  // Lead a finished tournament with its result. Undecided tournaments resolve
  // to nothing and keep the plain presentation.
  const championEntry =
    t.status === 'completed' ? (await fetchChampions(supabase, { tournamentId: t.id }))[0] ?? null : null
  // A completed tournament with no champion may have been closed with its
  // final left disputed — say so rather than leaving the top of the page bare.
  let noWinner = false
  if (t.status === 'completed' && !championEntry) {
    const { data: finalRows } = await supabase
      .from('matches')
      .select('round, status')
      .eq('tournament_id', t.id)
      .eq('round', 'final')
    noWinner = isClosedWithoutWinner(t.status, finalRows ?? [])
  }

  return (
    <div className="mx-auto max-w-3xl px-4 pb-20">
      <TrackOnMount key={t.slug} event="cup_page_view" props={{ cup_slug: t.slug, game_slug: game?.slug }} />
      {championEntry && <ChampionBanner entry={championEntry} />}
      {noWinner && <NoWinnerBanner />}
      {!t.is_test && (
        <JsonLd
          data={buildTournamentJsonLd({
            title: t.title,
            slug: t.slug,
            description: t.description,
            status: t.status,
            tournamentStart: t.tournament_start,
            tournamentEnd: t.tournament_end,
            registrationFee: t.registration_fee,
          })}
        />
      )}
      {!t.is_test && (
        <JsonLd
          data={buildBreadcrumbJsonLd([
            { name: 'Tournaments', path: '/tournaments' },
            { name: t.title, path: `/tournaments/${t.slug}` },
          ])}
        />
      )}
      <Link
        href="/tournaments"
        className="mt-6 mb-4 inline-block text-sm text-violet-400 hover:text-violet-300"
      >
        ← All tournaments
      </Link>

      {searchParams.paid === '1' && (
        <div className="mb-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm font-semibold text-emerald-400">
          🎉 Payment confirmed — you&apos;re registered!
        </div>
      )}
      {searchParams.payment === 'failed' && (
        <div className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-semibold text-red-400">
          Payment was not completed. You can try again below.
        </div>
      )}

      {heroImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={heroImage}
          alt={game?.name ? `${game.name} — ${t.title}` : t.title}
          className="mb-5 aspect-video max-h-72 w-full rounded-2xl border border-slate-800 object-cover"
        />
      ) : (
        <div className="mb-5 flex aspect-video max-h-72 w-full items-center justify-center rounded-2xl border border-slate-800 bg-gradient-to-br from-violet-600/25 to-slate-900 text-6xl">
          {gameGenreEmoji(game?.category)}
        </div>
      )}

      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <p className="mb-1 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-slate-500">
            <GameBadge
              name={game?.name ?? 'Mobile Esports'}
              iconUrl={resolveGameIconUrl(game)}
              category={game?.category}
            />
            {game?.name ?? 'Mobile Esports'}
          </p>
          <h1 className="text-2xl font-black leading-tight text-white">{t.title}</h1>
          {modeLine && <p className="mt-1 text-sm text-slate-400">{modeLine}</p>}
        </div>
        <span className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-bold ${status.cls}`}>
          {status.label}
        </span>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-4 rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:grid-cols-4">
        <Stat label="Prize Pool" value={formatNaira(t.prize_pool)} accent />
        <Stat label="Entry Fee" value={formatNaira(t.registration_fee)} />
        <Stat
          label="Players"
          value={t.max_players != null ? `${paidCount ?? 0}/${t.max_players}` : `${paidCount ?? 0}`}
        />
        <Stat
          label="Format"
          value={t.format === 'group_knockout' ? 'Groups + KO' : t.format === 'round_robin' ? 'Round Robin' : t.format}
        />
      </div>

      {t.rules && (
        <div className="mb-6 rounded-2xl border border-violet-500/20 bg-violet-500/5 p-5 text-sm leading-relaxed text-slate-300 [&_a]:text-violet-400 [&_a]:underline [&_li]:mt-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_strong]:text-white [&_ul]:list-disc [&_ul]:pl-5">
          <h2 className="mb-2 text-base font-bold text-white">Tournament Rules</h2>
          <ReactMarkdown>{t.rules}</ReactMarkdown>
        </div>
      )}

      {user &&
        (await loadPendingConfirmations(admin, user.id, t.id)).map((c) => (
          <ConfirmPlayCard key={c.registrationId} registrationId={c.registrationId} title={c.title} answerBy={c.answerBy} />
        ))}

      {user &&
        view === 'waitlisted' &&
        (await loadMyWaitlist(admin, user.id, t.id)).map((w) => <SpotCard key={w.registrationId} {...w} />)}

      <div className="mb-6">
        {(t.status === 'registration_open' || t.status === 'registration_closed') && (
          <RegistrationCountdown registrationEnd={t.registration_end} />
        )}
        <RegistrationPanel
          view={view}
          tournamentId={t.id}
          slug={t.slug}
          fee={t.registration_fee}
          entryUnit={t.entry_unit as 'solo' | 'squad'}
          squadSize={t.squad_size}
          mySquad={mySquad}
          loginHref={`/login?next=/tournaments/${t.slug}`}
          prefill={prefill}
          rules={splitRules(t.rules)}
          gameName={game?.name ?? 'Mobile Esports'}
          tournamentTitle={t.title}
          loggedIn={!!user}
          coinBalance={coinBalance}
          acceptsCoins={t.accepts_coins}
          walletBalance={walletBalance}
          invitation={invitation}
          hasUsername={hasUsername}
          registrationFields={registrationFields}
        />
      </div>

      {/* Bracket + Results are this tournament's primary sub-pages — they sit
          directly under the registration panel, not buried below the share CTA. */}
      <div className="mb-6 grid grid-cols-2 gap-3">
        <Link
          href={`/tournaments/${t.slug}/bracket`}
          className="rounded-xl border border-slate-700 px-6 py-3 text-center text-sm font-bold text-white transition-colors hover:border-slate-500"
        >
          Bracket
        </Link>
        <Link
          href={`/tournaments/${t.slug}/results`}
          className="rounded-xl border border-slate-700 px-6 py-3 text-center text-sm font-bold text-white transition-colors hover:border-slate-500"
        >
          Results
        </Link>
      </div>

      {start && (
        <div className="mb-6 flex flex-wrap gap-x-8 gap-y-2 text-sm text-slate-400">
          <span>🗓️ Starts {start}</span>
        </div>
      )}

      {t.description && (
        <div className="mb-8">
          <h2 className="mb-2 text-base font-bold text-white">About</h2>
          <p className="whitespace-pre-line text-sm leading-relaxed text-slate-300">{t.description}</p>
        </div>
      )}

      <TrackedShareLink
        href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
        props={{ cup_slug: t.slug, game_slug: game?.slug }}
        className="inline-flex items-center gap-2 rounded-xl border border-[#25D366]/30 px-6 py-3 text-sm font-bold text-[#25D366] transition-colors hover:bg-[#25D366]/10"
      >
        Share on WhatsApp
      </TrackedShareLink>
    </div>
  )
}

function Stat({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
  return (
    <div>
      <p className="text-[11px] text-slate-500">{label}</p>
      <p className={`font-black ${accent ? 'text-lg text-violet-400' : 'text-lg text-white'}`}>{value}</p>
    </div>
  )
}

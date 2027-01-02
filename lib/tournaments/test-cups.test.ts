import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeSupabase } from '@/lib/testing/fake-supabase'
import { serializeTree } from '@/lib/testing/serialize-tree'

let db: ReturnType<typeof fakeSupabase>['client']
vi.mock('@/lib/supabase/server', () => ({ createClient: () => db }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => db }))

// One real and one test cup in each public state. Every test cup row, match and
// post carries "zzTEST" (or "zz-test"), so a leak anywhere shows up in the output.
const STATES = [
  ['open', 'registration_open'],
  ['active', 'active'],
  ['done', 'completed'],
] as const
const KINDS = [
  { key: 'real', name: 'REAL', prize: 1000, isTest: false },
  { key: 'zz-test', name: 'zzTEST', prize: 999_999, isTest: true },
]
const game = { id: 'g1', name: 'DLS', slug: 'dls', category: 'football', active: true, icon_url: null, supported_formats: [] }
const profile = (id: string) => ({
  id, username: id, display_name: id, avatar_url: null, country: 'NG', wins: 5, losses: 1, total_matches: 9,
  goals_scored: 3, goals_conceded: 1, total_titles: 0, sx_score: 700, updated_at: '2026-01-01',
})

function fixtures() {
  const tournaments = KINDS.flatMap((k) => STATES.map(([state, status]) => ({
    id: `t-${k.key}-${state}`, slug: `${k.key}-${state}`, title: `${k.name} ${state} cup`, status, is_test: k.isTest,
    prize_pool: k.prize, registration_fee: 500, game_id: 'g1', season_id: 's1', tournament_type: 'community_club',
    entry_unit: 'solo', tournament_start: '2026-02-01T10:00:00Z', tournament_end: '2026-02-02T10:00:00Z',
    updated_at: '2026-02-02T10:00:00Z', created_at: '2026-01-01T00:00:00Z', games: game, season: null,
  })))
  const matches = tournaments.filter((t) => t.status !== 'registration_open').map((t) => {
    const ref = { id: t.id, title: t.title, slug: t.slug, is_test: t.is_test, game, games: game, tournament_end: t.tournament_end }
    const [a, b] = t.is_test ? ['other-a', 'other-b'] : ['real-a', 'real-b']
    return {
      id: `m-${t.slug}`, tournament_id: t.id, tournament: ref, tournaments: ref, round: 'final',
      status: t.status === 'active' ? 'live' : 'completed', score_a: 2, score_b: 0, player_a_id: a, player_b_id: b,
      team_a_id: null, team_b_id: null, player_a: profile(a), player_b: profile(b), team_a: null, team_b: null,
      youtube_stream_url: 'https://youtu.be/aaaaaaaaaaa', replay_url: 'https://youtu.be/bbbbbbbbbbb',
      completed_at: '2026-02-02T09:00:00Z', updated_at: '2026-02-02T09:00:00Z', scheduled_at: null,
    }
  })
  return {
    tournaments,
    matches,
    games: [game],
    seasons: [{ id: 's1', slug: 's1', name: 'S1' }],
    profiles: ['real-a', 'real-b', 'other-a', 'other-b'].map(profile),
    tournament_registrations: tournaments.map((t) => ({
      id: `r-${t.slug}`, tournament_id: t.id, player_id: 'real-a', payment_status: 'paid', status: 'active',
      tournaments: { status: t.status, game_id: t.game_id, is_test: t.is_test },
    })),
    community_posts: matches.map((m) => ({
      id: `post-${m.id}`, author_id: null, content: m.tournament.title, image_url: null, post_type: 'match_result',
      reference_id: m.id, is_pinned: false, is_deleted: false, boosted_until: null, created_at: '2026-02-02', author: null,
    })),
  }
}

const show = (value: unknown) => JSON.stringify(value)
const clean = (output: unknown) => {
  const text = show(output)
  expect(text).not.toMatch(/zz-?test|999999|999,999/i)
  return text
}

beforeEach(() => {
  db = fakeSupabase(fixtures(), { rpc: { player_rank: () => [] } }).client
})

describe('a test cup is absent from every public surface', () => {
  it('sitemap: neither the cup nor its matches', async () => {
    const { default: sitemap } = await import('@/app/sitemap')
    const urls = clean(await sitemap())
    expect(urls).toContain('/tournaments/real-open')
    expect(urls).toContain('/tournaments/real-done')
    expect(urls).toContain('/matches/m-real-done')
  }, 30_000)

  it.each(['all', 'live', 'upcoming', 'completed'])('tournament listing, %s tab, with its totals', async (tab) => {
    const { default: Page } = await import('@/app/[locale]/(public)/tournaments/page')
    expect(clean(serializeTree(await Page({ searchParams: { tab } })))).toContain('REAL')
  }, 30_000)

  it('games page counts', async () => {
    const { default: Page } = await import('@/app/[locale]/(public)/games/page')
    const tree = clean(serializeTree(await Page({ searchParams: {} })))
    expect(tree).toContain('DLS')
    expect(tree).not.toMatch(/"tournamentCount":6/)
  }, 30_000)

  it('home summary, web and mobile', async () => {
    const { buildHomeSummary } = await import('@/lib/home/summary')
    const home = await buildHomeSummary(db as never)
    clean(home)
    expect(home.stats).toMatchObject({ tournamentCount: 3, prizesPaidOut: 1000 })
  }, 30_000)

  it('champions, but a test cup still shows its own champion on its own page', async () => {
    const { fetchChampions } = await import('@/lib/tournaments/champions')
    expect(clean(await fetchChampions(db))).toContain('real-done')
    expect(await fetchChampions(db, { tournamentId: 't-zz-test-done' })).toHaveLength(1)
  })

  it('hall of fame and rankings', async () => {
    const { getHallOfFame } = await import('@/lib/hall-of-fame/service')
    const { getRankings } = await import('@/lib/rankings/service')
    clean(await getHallOfFame(db as never, { gameSlug: null }))
    const rankings = await getRankings(db as never, { gameSlug: null, region: null, page: 1 }, { mode: 'id', id: null })
    expect(show(rankings)).toContain('"prizesAwarded":1000')
    expect(show(rankings)).not.toContain('999999')
  })

  it('player profile history', async () => {
    const { buildPlayerProfile } = await import('@/lib/players/service')
    // real-a also entered and played in test cups.
    const data = fixtures()
    for (const m of data.matches.filter((x) => x.tournament.is_test)) m.player_a_id = 'real-a'
    db = fakeSupabase(data, { rpc: { player_rank: () => [] } }).client
    const result = await buildPlayerProfile(db as never, () => db as never, profile('real-a') as never, null)
    expect(show(result)).not.toMatch(/zzTEST/)
    expect(show(result)).toContain('REAL done cup')
  })

  it('TV', async () => {
    const { default: Page } = await import('@/app/[locale]/(public)/tv/page')
    expect(clean(serializeTree(await Page()))).toContain('m-real-done')
  }, 30_000)

  it('TV search and share description, when the only live match is a test one', async () => {
    const data = fixtures()
    data.matches = data.matches.filter((m) => m.tournament.is_test)
    db = fakeSupabase(data).client
    const { generateMetadata } = await import('@/app/[locale]/(public)/tv/page')
    const meta = clean(await generateMetadata({ params: Promise.resolve({ locale: 'en' }) }))
    expect(meta).not.toContain('is live now')
  }, 30_000)

  it('an old link to a test cup result post is not found, not a crash', async () => {
    const { fetchPostDetail } = await import('@/lib/community/feed-query')
    expect(await fetchPostDetail(db as never, 'post-m-zz-test-done', null)).toBeNull()
    expect((await fetchPostDetail(db as never, 'post-m-real-done', null))?.post.content).toContain('REAL')
  })

  it('season boards and season cup list', async () => {
    const { getSeasonSections } = await import('@/lib/seasons/service')
    const [section] = await getSeasonSections(db as never, db as never, 's1')
    expect(clean(section.tournaments)).toContain('real-open')
  })

  it('community feed, events and totals', async () => {
    const { fetchFeedPage } = await import('@/lib/community/feed-query')
    const { fetchUpcomingCommunityEvents } = await import('@/lib/community/upcoming-events-query')
    const { fetchCommunityStats } = await import('@/lib/community/stats-query')
    const feed = await fetchFeedPage(db as never, { offset: 0, limit: 20, viewerId: null })
    expect(clean(feed)).toContain('post-m-real-done')
    expect(clean(await fetchUpcomingCommunityEvents(9))).toContain('real-open')
    expect((await fetchCommunityStats()).tournamentCount).toBe(3)
  })
})

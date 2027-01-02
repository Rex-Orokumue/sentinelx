import { beforeEach, describe, expect, it, vi, beforeAll } from 'vitest'
import { fakeSupabase } from '@/lib/testing/fake-supabase'
import { serializeTree } from '@/lib/testing/serialize-tree'

let db: ReturnType<typeof fakeSupabase>['client']
vi.mock('@/lib/supabase/server', () => ({ createClient: () => db }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => db }))
const renderOgImage = vi.fn((input: unknown) => input)
vi.mock('@/lib/og/template', () => ({ OG_SIZE: {}, renderOgImage: (input: unknown) => renderOgImage(input) }))
const renderMatchCard = vi.fn((input: unknown) => input)
vi.mock('@/lib/og/match-card', () => ({ renderMatchCard: (input: unknown) => renderMatchCard(input) }))

const game = { name: 'DLS', icon_url: null, slug: 'dls', category: 'football' }
const cup = (slug: string, title: string, is_test: boolean) => ({
  id: `t-${slug}`, slug, title, status: 'completed', is_test, prize_pool: 1000, registration_fee: 0, description: null,
  rules: null, format: 'group_knockout', max_players: 8, game_id: 'g1', invitation_only: false, entry_unit: 'solo',
  squad_size: null, banner_url: null, card_image_url: null, tournament_start: '2026-02-01T10:00:00Z',
  tournament_end: '2026-02-02T10:00:00Z', registration_end: null, tournament_type: 'open', games: game, season: null,
})
const match = (t: ReturnType<typeof cup>) => ({
  id: `m-${t.slug}`, tournament_id: t.id, tournaments: t, tournament: t, round: 'final', status: 'completed',
  score_a: 1, score_b: 0, scheduled_at: null, is_full_day: false, youtube_stream_url: null, replay_url: null,
  player_a_id: 'a', player_b_id: 'b', team_a_id: null, team_b_id: null, team_a: null, team_b: null,
  completed_at: '2026-02-02T09:00:00Z', group_id: null,
  player_a: { username: 'ada', display_name: 'Ada', avatar_url: null }, player_b: { username: 'bo', display_name: 'Bo', avatar_url: null },
})

beforeEach(() => {
  const cups = [cup('real', 'REAL cup', false), cup('hidden', 'zzTEST cup', true)]
  db = fakeSupabase({ tournaments: cups, matches: cups.map(match) }).client
  renderOgImage.mockClear()
  renderMatchCard.mockClear()
})

const PAGES = [
  ['cup', () => import('@/app/[locale]/(public)/tournaments/[slug]/page'), (kind: string) => ({ slug: kind })],
  ['bracket', () => import('@/app/[locale]/(public)/tournaments/[slug]/bracket/page'), (kind: string) => ({ slug: kind })],
  ['results', () => import('@/app/[locale]/(public)/tournaments/[slug]/results/page'), (kind: string) => ({ slug: kind })],
  ['match', () => import('@/app/[locale]/(public)/matches/[id]/page'), (kind: string) => ({ id: `m-${kind}` })],
] as const

// Loading the code under test can take longer than one test's time limit on a
// cold, busy run, so it is loaded once here.
beforeAll(async () => {
  for (const [, load] of PAGES) await load()
  await import('@/app/[locale]/(public)/tournaments/[slug]/opengraph-image')
  await import('@/app/[locale]/(public)/matches/[id]/opengraph-image')
}, 300_000)

describe.each(PAGES)('%s page of a test cup', (_name, load, params) => {
  const args = (kind: string) => ({ params: { ...params(kind), locale: 'en' }, searchParams: {} }) as never

  it('is noindex, with no share preview of the cup', async () => {
    const { generateMetadata } = await load()
    const hidden = await generateMetadata(args('hidden'))
    expect(hidden.robots).toEqual({ index: false, follow: false })
    expect(JSON.stringify(hidden)).not.toMatch(/zzTEST|openGraph|twitter/)
    expect((await generateMetadata(args('real'))).robots).toBeUndefined()
  }, 60_000)

  it('still opens, without structured data', async () => {
    const { default: Page } = await load()
    const tree = async (kind: string) => JSON.stringify(serializeTree(await Page(args(kind))))
    expect(await tree('hidden')).not.toContain('"t":"JsonLd"')
    expect(await tree('real')).toContain('"t":"JsonLd"')
  }, 60_000)
})

describe('share images of a test cup', () => {
  it('cup image is generic', async () => {
    const { default: Image } = await import('@/app/[locale]/(public)/tournaments/[slug]/opengraph-image')
    await Image({ params: { slug: 'hidden' } })
    expect(renderOgImage.mock.calls[0][0]).toEqual({ title: 'Tournament', subtitle: undefined })
  }, 60_000)

  it('match image is generic', async () => {
    const { default: Image } = await import('@/app/[locale]/(public)/matches/[id]/opengraph-image')
    await Image({ params: { id: 'm-hidden' } })
    expect(JSON.stringify(renderMatchCard.mock.calls)).not.toMatch(/zzTEST|Ada/)
    await Image({ params: { id: 'm-real' } })
    expect(JSON.stringify(renderMatchCard.mock.calls)).toContain('REAL cup')
  }, 60_000)
})

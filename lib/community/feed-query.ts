import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/types'
import { isBoostLive } from './boost'
import { frameUrlFor } from '@/lib/store/cosmetics'
import { ROUND_LABELS } from '@/lib/tournaments/bracket'
import type { ReactionType } from './schema'
import { REACTIONS } from './schema'

type Client = SupabaseClient<Database>

export type PostType = 'manual' | 'match_result' | 'achievement' | 'announcement'

export interface PlayerRef {
  id: string | null
  username: string | null
  displayName: string | null
  avatarUrl: string | null
  membershipTier: string
  sentinelTier: string | null
  /** Equipped store frame artwork, already resolved from the slug. */
  frameUrl: string | undefined
}

export interface MatchResultDetail {
  matchId: string
  tournamentTitle: string
  roundLabel: string
  scoreA: number | null
  scoreB: number | null
  playerA: PlayerRef | null
  playerB: PlayerRef | null
  scheduledAt: string | null
}

export interface PostView {
  id: string
  postType: PostType
  content: string
  imageUrl: string | null
  imageUrls: string[]
  referenceId: string | null
  isPinned: boolean
  boostedUntil: string | null
  createdAt: string
  author: PlayerRef
  canDelete: boolean
  canBoost: boolean
  reactionCounts: Record<ReactionType, number>
  myReaction: ReactionType | null
  commentCount: number
  matchResult: MatchResultDetail | null
  // Whether the viewer has silenced push about this thread (migration 082).
  mutedByViewer: boolean
}

type ProfileRow = {
  id: string
  username: string | null
  display_name: string | null
  avatar_url: string | null
  membership_tier: string
  sentinel_tier: string | null
  equipped_avatar_border: string | null
}
type ProfileRef = ProfileRow | ProfileRow[] | null
function firstProfile(p: ProfileRef): ProfileRow | null {
  return Array.isArray(p) ? (p[0] ?? null) : p
}
function toPlayerRef(p: ProfileRow | null): PlayerRef {
  return {
    id: p?.id ?? null,
    username: p?.username ?? null,
    displayName: p?.display_name ?? null,
    avatarUrl: p?.avatar_url ?? null,
    membershipTier: p?.membership_tier ?? 'recruit',
    sentinelTier: p?.sentinel_tier ?? null,
    frameUrl: frameUrlFor(p?.equipped_avatar_border),
  }
}
type SquadRef = { id: string; name: string } | { id: string; name: string }[] | null
function firstSquad(s: SquadRef): { id: string; name: string } | null {
  return Array.isArray(s) ? s[0] ?? null : s
}
function toSquadPlayerRef(s: { id: string; name: string } | null): PlayerRef | null {
  if (!s) return null
  return {
    id: s.id,
    username: null,
    displayName: s.name,
    avatarUrl: null,
    membershipTier: 'recruit',
    sentinelTier: null,
    frameUrl: undefined,
  }
}

const PROFILE_FIELDS =
  'id, username, display_name, avatar_url, membership_tier, sentinel_tier, equipped_avatar_border'

type RawPost = {
  id: string
  author_id: string | null
  content: string
  image_url: string | null
  post_type: PostType
  reference_id: string | null
  is_pinned: boolean
  boosted_until: string | null
  created_at: string
  author: ProfileRef
}

// Shared by the feed page and the post detail page. Fetches posts + author
// profiles + reaction counts + comment counts + (for match_result posts)
// the underlying match in a fixed small number of round trips — never one
// query per post (spec §14).
async function hydratePosts(supabase: Client, rows: RawPost[], viewerId: string | null): Promise<PostView[]> {
  const postIds = rows.map((r) => r.id)
  if (postIds.length === 0) return []

  const [{ data: reactions }, { data: comments }, { data: extraImages }] = await Promise.all([
    supabase.from('post_reactions').select('post_id, player_id, reaction').in('post_id', postIds),
    supabase.from('post_comments').select('post_id').in('post_id', postIds).eq('is_deleted', false),
    // Images 2-5 only — a post's first image lives on community_posts.image_url
    // itself (createPost, lib/community/post-actions.ts).
    supabase
      .from('community_post_images')
      .select('post_id, image_url, display_order')
      .in('post_id', postIds)
      .order('display_order', { ascending: true }),
  ])

  const extraImagesByPost = new Map<string, string[]>()
  for (const img of extraImages ?? []) {
    const list = extraImagesByPost.get(img.post_id) ?? []
    list.push(img.image_url)
    extraImagesByPost.set(img.post_id, list)
  }

  const reactionCountsByPost = new Map<string, Record<ReactionType, number>>()
  const myReactionByPost = new Map<string, ReactionType>()
  for (const r of reactions ?? []) {
    const counts = reactionCountsByPost.get(r.post_id) ?? { fire: 0, crown: 0, strong: 0, wow: 0 }
    counts[r.reaction as ReactionType]++
    reactionCountsByPost.set(r.post_id, counts)
    if (viewerId && r.player_id === viewerId) myReactionByPost.set(r.post_id, r.reaction as ReactionType)
  }
  const commentCountByPost = new Map<string, number>()
  for (const c of comments ?? []) {
    commentCountByPost.set(c.post_id, (commentCountByPost.get(c.post_id) ?? 0) + 1)
  }

  // Only live mutes, so a lapsed one shows as unmuted without anything having
  // to clean it up. Request-scoped client, so RLS scopes this to the viewer.
  const mutedPostIds = new Set<string>()
  if (viewerId) {
    const { data: mutes } = await supabase
      .from('notification_mutes')
      .select('post_id')
      .eq('player_id', viewerId)
      .in('post_id', postIds)
      .gt('muted_until', new Date().toISOString())
    for (const m of mutes ?? []) if (m.post_id) mutedPostIds.add(m.post_id)
  }

  const matchIds = rows.filter((r) => r.post_type === 'match_result' && r.reference_id).map((r) => r.reference_id as string)
  const matchDetailById = new Map<string, MatchResultDetail>()
  const testMatchIds = new Set<string>()
  if (matchIds.length > 0) {
    const { data: matches } = await supabase
      .from('matches')
      .select(
        'id, round, score_a, score_b, scheduled_at, ' +
          'player_a:profiles!matches_player_a_id_fkey(' + PROFILE_FIELDS + '), ' +
          'player_b:profiles!matches_player_b_id_fkey(' + PROFILE_FIELDS + '), ' +
          'team_a:squads!matches_team_a_id_fkey(id, name), ' +
          'team_b:squads!matches_team_b_id_fkey(id, name), ' +
          'tournament:tournaments(title, is_test)',
      )
      .in('id', matchIds)
    type TournamentRef = { title: string; is_test: boolean } | { title: string; is_test: boolean }[] | null
    for (const m of (matches ?? []) as unknown as {
      id: string
      round: string
      score_a: number | null
      score_b: number | null
      scheduled_at: string | null
      player_a: ProfileRef
      player_b: ProfileRef
      team_a: SquadRef
      team_b: SquadRef
      tournament: TournamentRef
    }[]) {
      const t = Array.isArray(m.tournament) ? m.tournament[0] : m.tournament
      if (t?.is_test) testMatchIds.add(m.id)
      const teamA = firstSquad(m.team_a)
      const teamB = firstSquad(m.team_b)
      matchDetailById.set(m.id, {
        matchId: m.id,
        tournamentTitle: t?.title ?? 'SentinelX',
        roundLabel: ROUND_LABELS[m.round] ?? m.round,
        scoreA: m.score_a,
        scoreB: m.score_b,
        playerA: teamA ? toSquadPlayerRef(teamA) : firstProfile(m.player_a) ? toPlayerRef(firstProfile(m.player_a)) : null,
        playerB: teamB ? toSquadPlayerRef(teamB) : firstProfile(m.player_b) ? toPlayerRef(firstProfile(m.player_b)) : null,
        scheduledAt: m.scheduled_at,
      })
    }
  }

  // Result posts from test cups are never shown.
  return rows.filter((r) => !testMatchIds.has(r.reference_id ?? '')).map((r) => ({
    id: r.id,
    postType: r.post_type,
    content: r.content,
    imageUrl: r.image_url,
    imageUrls: r.image_url ? [r.image_url, ...(extraImagesByPost.get(r.id) ?? [])] : (extraImagesByPost.get(r.id) ?? []),
    referenceId: r.reference_id,
    isPinned: r.is_pinned,
    boostedUntil: r.boosted_until,
    createdAt: r.created_at,
    author: toPlayerRef(firstProfile(r.author)),
    canDelete: r.post_type === 'manual' && viewerId != null && viewerId === r.author_id,
    canBoost:
      r.post_type === 'manual' &&
      viewerId != null &&
      viewerId === r.author_id &&
      !isBoostLive(r.boosted_until, new Date()),
    reactionCounts: reactionCountsByPost.get(r.id) ?? { fire: 0, crown: 0, strong: 0, wow: 0 },
    myReaction: myReactionByPost.get(r.id) ?? null,
    commentCount: commentCountByPost.get(r.id) ?? 0,
    matchResult: r.reference_id ? (matchDetailById.get(r.reference_id) ?? null) : null,
    mutedByViewer: mutedPostIds.has(r.id),
  }))
}

const POST_SELECT =
  'id, author_id, content, image_url, post_type, reference_id, is_pinned, boosted_until, created_at, ' +
  `author:profiles!community_posts_author_id_fkey(${PROFILE_FIELDS})`

export interface FeedPage {
  pinned: PostView[]
  posts: PostView[]
  hasMore: boolean
}

// Pinned announcements always first (spec §4 "Feed order"), then the rest
// reverse-chronological, paginated. Pinned posts are fetched separately and
// excluded from the paginated set so "Load more" never re-shows them.
export async function fetchFeedPage(supabase: Client, opts: { offset: number; limit: number; viewerId: string | null }): Promise<FeedPage> {
  // Live boosts are fetched separately, exactly as pinned posts are, because
  // PostgREST cannot order by an expression. The previous single query used
  // `.order('boosted_until', { nullsFirst: false })`, which ranked ANY
  // non-null value above every unboosted post — so an expired boost kept its
  // top slot forever. One post boosted on 17 August was still first three
  // weeks later, its badge long gone.
  const nowIso = new Date().toISOString()
  const notLiveBoosted = `boosted_until.is.null,boosted_until.lte.${nowIso}`

  const [{ data: pinnedRows }, { data: boostedRows }, { data: rows }] = await Promise.all([
    supabase.from('community_posts').select(POST_SELECT).eq('is_deleted', false).eq('is_pinned', true).order('created_at', { ascending: false }),
    // Only on the first page: prepended to `posts`, so paging further must not
    // show them again.
    opts.offset === 0
      ? supabase
          .from('community_posts')
          .select(POST_SELECT)
          .eq('is_deleted', false)
          .eq('is_pinned', false)
          .gt('boosted_until', nowIso)
          .order('boosted_until', { ascending: false })
      : Promise.resolve({ data: [] as unknown[] }),
    supabase
      .from('community_posts')
      .select(POST_SELECT)
      .eq('is_deleted', false)
      .eq('is_pinned', false)
      .or(notLiveBoosted)
      .order('created_at', { ascending: false })
      .range(opts.offset, opts.offset + opts.limit), // fetch one extra to detect "has more"
  ])

  const rawRows = (rows ?? []) as unknown as RawPost[]
  const hasMore = rawRows.length > opts.limit
  const pageRows = hasMore ? rawRows.slice(0, opts.limit) : rawRows

  const [pinned, boosted, posts] = await Promise.all([
    hydratePosts(supabase, (pinnedRows ?? []) as unknown as RawPost[], opts.viewerId),
    hydratePosts(supabase, (boostedRows ?? []) as unknown as RawPost[], opts.viewerId),
    hydratePosts(supabase, pageRows, opts.viewerId),
  ])

  return { pinned, posts: [...boosted, ...posts], hasMore }
}

export interface CommentView {
  id: string
  content: string
  createdAt: string
  author: PlayerRef
  canDelete: boolean
}

export async function fetchPostDetail(
  supabase: Client,
  postId: string,
  viewerId: string | null,
): Promise<{ post: PostView; comments: CommentView[] } | null> {
  const { data: postRow } = await supabase.from('community_posts').select(POST_SELECT).eq('id', postId).eq('is_deleted', false).maybeSingle()
  if (!postRow) return null
  const [post] = await hydratePosts(supabase, [postRow as unknown as RawPost], viewerId)
  // Hydration drops posts that must not be shown, such as test cup results.
  if (!post) return null

  const { data: commentRows } = await supabase
    .from('post_comments')
    .select(`id, content, created_at, author_id, author:profiles!post_comments_author_id_fkey(${PROFILE_FIELDS})`)
    .eq('post_id', postId)
    .eq('is_deleted', false)
    .order('created_at', { ascending: true })
    .limit(50) // spec §7: assume ≤ 50 comments per post, no pagination in Phase 3

  const comments: CommentView[] = ((commentRows ?? []) as unknown as {
    id: string
    content: string
    created_at: string
    author_id: string
    author: ProfileRef
  }[]).map((c) => ({
    id: c.id,
    content: c.content,
    createdAt: c.created_at,
    author: toPlayerRef(firstProfile(c.author)),
    canDelete: viewerId != null && viewerId === c.author_id,
  }))

  return { post, comments }
}

export { REACTIONS }

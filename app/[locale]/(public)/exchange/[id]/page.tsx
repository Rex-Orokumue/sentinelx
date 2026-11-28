import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { ImageGallery } from '@/components/exchange/ImageGallery'
import { BuyButton } from '@/components/exchange/BuyButton'
import { formatNaira } from '@/lib/format'
import { CATEGORY_LABELS, type ListingCategory } from '@/lib/exchange/schema'
import { primaryImageUrl } from '@/lib/exchange/images'
import { buildMetadata } from '@/lib/seo/metadata'
import type { Locale } from '@/i18n/locales'
import { JsonLd } from '@/components/seo/JsonLd'
import { buildListingJsonLd } from '@/lib/seo/schema/listing'
import { buildBreadcrumbJsonLd } from '@/lib/seo/schema/breadcrumb'

type NameRef = { username: string | null } | { username: string | null }[] | null
type GameRef = { name: string } | { name: string }[] | null
type ListingRow = {
  id: string
  title: string
  description: string | null
  price: number
  category: ListingCategory
  status: string
  seller_id: string
  seller: NameRef
  games: GameRef
  listing_images: { image_url: string; display_order: number }[] | null
}
function first<T>(x: T | T[] | null): T | null {
  return Array.isArray(x) ? x[0] ?? null : x
}
const COLS =
  'id, title, description, price, category, status, seller_id, ' +
  'seller:profiles!marketplace_listings_seller_id_fkey(username), ' +
  'games(name), listing_images(image_url, display_order)'

async function load(id: string): Promise<ListingRow | null> {
  const supabase = createClient()
  const { data } = await supabase.from('marketplace_listings').select(COLS).eq('id', id).maybeSingle()
  return (data as unknown as ListingRow | null) ?? null
}

export async function generateMetadata(props: { params: Promise<{ id: string; locale: Locale }> }): Promise<Metadata> {
  const params = await props.params;
  const l = await load(params.id)
  if (!l) return { title: 'Listing not found — SentinelX Esports' }
  const title = `${l.title} — ${formatNaira(l.price)} · Gaming Exchange`
  const image = primaryImageUrl(l.listing_images ?? [])
  return buildMetadata({
    title,
    description: l.description ?? 'On the Sentinel X Gaming Exchange.',
    path: `/exchange/${l.id}`,
    image: image ?? undefined,
    locale: params.locale,
  })
}

export default async function ListingDetailPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const l = await load(params.id)
  if (!l) notFound()

  const supabase = createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  const isOwner = !!user && user.id === l.seller_id

  // Only active listings are public; the owner can also view their own
  // pending/removed listing (e.g. right after submitting it for review).
  if (l.status !== 'active' && !isOwner) notFound()

  // Ranks the Trending Now panel on /exchange. Owner views don't count — a
  // seller refreshing their own page shouldn't climb the rankings. A view
  // counter must never take the page down, so failures are swallowed.
  if (!isOwner) {
    void supabase
      .rpc('increment_listing_view', { p_listing_id: params.id })
      .then(
        () => undefined,
        () => undefined,
      )
  }

  const images = [...(l.listing_images ?? [])]
    .sort((a, b) => a.display_order - b.display_order)
    .map((i) => i.image_url)
  const sellerName = first(l.seller)?.username ?? null
  const game = first(l.games)?.name ?? null

  const viewerState: 'guest' | 'owner' | 'buyable' = !user ? 'guest' : isOwner ? 'owner' : 'buyable'

  return (
    <div className="mx-auto max-w-2xl px-4 pb-20 pt-6">
      <JsonLd
        data={buildListingJsonLd({
          id: l.id,
          title: l.title,
          description: l.description,
          price: l.price,
          image: primaryImageUrl(l.listing_images ?? []),
          status: l.status,
        })}
      />
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: 'Gaming Exchange', path: '/exchange' },
          { name: l.title, path: `/exchange/${l.id}` },
        ])}
      />
      <ImageGallery images={images} title={l.title} />

      <div className="mt-5">
        <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] font-bold uppercase text-slate-300">
          {CATEGORY_LABELS[l.category]}
        </span>
        {l.status !== 'active' && (
          <span className="ml-2 rounded-full bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-bold uppercase text-amber-400">
            {l.status === 'pending' ? 'Awaiting review' : l.status}
          </span>
        )}
        <h1 className="mt-2 text-2xl font-black text-white">{l.title}</h1>
        <p className="mt-1 text-2xl font-black text-violet-400">{formatNaira(l.price)}</p>
        {game && <p className="mt-1 text-sm text-slate-400">{game}</p>}
        {/* Seller: @username only, plain link — no other profile info surfaced. */}
        {sellerName && (
          <p className="mt-2 text-sm text-slate-400">
            Seller:{' '}
            <Link href={`/players/${sellerName}`} className="font-semibold text-violet-400 hover:text-violet-300">
              @{sellerName}
            </Link>
          </p>
        )}
      </div>

      {l.description && <p className="mt-4 whitespace-pre-wrap text-sm text-slate-300">{l.description}</p>}

      <div className="mt-6">
        <BuyButton listingId={l.id} viewerState={viewerState} />
      </div>
    </div>
  )
}

// The cup's Open Graph image at a fixed URL: Next's own URL for it carries a build-specific suffix.
import Image from '@/app/[locale]/(public)/tournaments/[slug]/opengraph-image'
import { requireStaff } from '@/lib/admin/auth'
import { createAdminClient } from '@/lib/supabase/admin'

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  await requireStaff()
  const { data } = await createAdminClient().from('tournaments').select('slug').eq('id', params.id).maybeSingle()
  if (!data) return new Response('Not found', { status: 404 })
  return Image({ params: { slug: data.slug } })
}

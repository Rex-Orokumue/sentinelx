import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import type { Database } from './types'

export function createClient() {
  // Called here, not inside the cookie methods, so Next marks the route dynamic as
  // soon as the client is created. The methods await it (@supabase/ssr allows
  // async ones), which keeps createClient() itself synchronous for its callers.
  const cookiePromise = cookies()

  return createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        async getAll() {
          return (await cookiePromise).getAll()
        },
        async setAll(cookiesToSet) {
          try {
            const cookieStore = await cookiePromise
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            )
          } catch {
            // Called from a Server Component — cookie writes are no-ops
          }
        },
      },
    }
  )
}

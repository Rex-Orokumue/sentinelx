import type { createAdminClient } from '@/lib/supabase/admin'

type Admin = ReturnType<typeof createAdminClient>

// The once-only gate for a bell/push notification, which have no dedupe key of
// their own. Inserts a keyed row in the `notifications` log and reports whether
// this call was the first. The row says 'skipped' because nothing is sent to
// WhatsApp for it. `type` must satisfy notifications_type_check.
export async function claimNotification(
  admin: Admin,
  input: { playerId: string; type: 'fixture_reminder' | 'fixture_assigned'; key: string },
): Promise<boolean> {
  const { data, error } = await admin
    .from('notifications')
    .upsert(
      {
        player_id: input.playerId,
        type: input.type,
        template_name: 'in_app_only',
        body: input.key,
        status: 'skipped',
        dedupe_key: input.key,
      },
      { onConflict: 'dedupe_key', ignoreDuplicates: true },
    )
    .select('id')
    .maybeSingle()
  return !error && !!data
}

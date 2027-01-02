-- One-row totals for /admin/growth. Read-only view; same access pattern as the other Spec 0 views.
CREATE VIEW public.v_user_totals WITH (security_invoker = true) AS
SELECT count(*)::int AS registered,
       (count(*) FILTER (WHERE u.email_confirmed_at IS NOT NULL))::int AS confirmed,
       (count(*) FILTER (WHERE u.email_confirmed_at IS NOT NULL AND p.profile_completed_at IS NOT NULL))::int AS profile_completed,
       (count(*) FILTER (WHERE u.email_confirmed_at IS NOT NULL AND EXISTS (
          SELECT 1 FROM public.tournament_registrations r
            JOIN public.v_real_tournaments t ON t.id = r.tournament_id
           WHERE r.player_id = u.id AND r.payment_status = 'paid')))::int AS entered_any,
       (count(*) FILTER (WHERE u.last_sign_in_at >= now() - interval '7 days'))::int AS active_7d
  FROM public.analytics_auth_users() u JOIN public.profiles p ON p.id = u.id;

-- Supabase grants new views to every API role by default.
REVOKE ALL ON public.v_user_totals FROM anon, authenticated;

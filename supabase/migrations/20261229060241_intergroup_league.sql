-- Intergroup league format: two sides, every player meets every player on the
-- other side, one league table.
-- docs/superpowers/specs/2026-12-30-intergroup-league-design.md §4A

ALTER TABLE public.tournaments DROP CONSTRAINT tournaments_format_check;
ALTER TABLE public.tournaments ADD CONSTRAINT tournaments_format_check
  CHECK (format IN ('group_knockout', 'round_robin', 'intergroup'));

-- Which side an entrant plays for. NULL for every other format. No new grants:
-- the table already has no INSERT/UPDATE for anon or authenticated, so only
-- the service role writes it, and RLS keeps reads to the player and staff.
ALTER TABLE public.tournament_registrations
  ADD COLUMN side text CONSTRAINT tournament_registrations_side_check CHECK (side IN ('a', 'b'));

-- Public display names of the two sides. NULL shows "Group A" / "Group B".
ALTER TABLE public.tournaments
  ADD COLUMN side_a_name text CONSTRAINT tournaments_side_a_name_check CHECK (char_length(side_a_name) <= 40),
  ADD COLUMN side_b_name text CONSTRAINT tournaments_side_b_name_check CHECK (char_length(side_b_name) <= 40);

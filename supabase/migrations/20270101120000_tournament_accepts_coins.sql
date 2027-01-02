-- Lets an admin decide, per tournament, whether SX Coins can pay the entry fee.
-- Defaults to true so every existing tournament behaves as it did before.
alter table public.tournaments
  add column if not exists accepts_coins boolean not null default true;

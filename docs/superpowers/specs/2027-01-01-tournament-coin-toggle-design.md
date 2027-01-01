# Per-tournament "Accept SX Coins for entry"

Approved 2027-01-01.

**Why:** a community cup is about to be published and the admin needs to choose whether coins can pay its entry.

**Goals:** a tick box on the tournament form; `tournaments.accepts_coins`, default true. When false the web form and
mobile registration state offer no coins and the server refuses `coinsUsed > 0` (`coins_not_accepted`).
Registrations that already used coins keep the discount, including when a pending one is retried.

**Non-goals:** a site-wide switch; changing coin use elsewhere (store, wagers, friendlies).

**Approaches:** per tournament (chosen) or one site-wide switch (would turn coins off for every cup at once).

**Release:** apply the migration before deploying the code that reads the column.

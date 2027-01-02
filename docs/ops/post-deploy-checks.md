# Checks to run after a deploy

## Event endpoint: the per-source limit cannot be dodged

`POST /api/events` allows 120 events a minute from one address. It reads the last
`X-Forwarded-For` entry, which is safe only if our web server appends the real
address after whatever the caller sent. Run this once from your own machine
(Git Bash or any Linux shell) after the first deploy, and again after any change
of host, proxy or CDN. It takes under a minute.

```bash
seq 1 130 | xargs -P 10 -I{} curl -s -o /dev/null -w '%{http_code}\n' \
  -A 'Mozilla/5.0 (Linux; Android 13) Chrome/120 Mobile' \
  -H 'X-Forwarded-For: 10.0.{}.1' \
  -H 'Origin: https://sentinelxesports.com.ng' \
  -d '{"name":"card_link_visit","anon_id":"zzqa-probe-{}"}' \
  https://sentinelxesports.com.ng/api/events | sort | uniq -c
```

- **Pass:** about 120 × `204` and 10 × `429`.
- **Fail:** 130 × `204`. The header is forgeable (or never set), so the limit does nothing.

Then send one event the same way from a **second network** (for example mobile data)
while the first is still limited. It must get `204`: if it gets `429`, every visitor is
sharing one allowance because the proxy is not passing addresses through.

## Event endpoint: what protects it

- 30 events a minute per visitor ID, 120 a minute and 20,000 a day per address, 600 a minute in total. The counts are in memory and restart with the app.
- A same-site check answers `403` to requests that do not come from our pages. **It is only a speed bump:** anything that is not a browser can fake the `Origin` header, as the command above does.
- At 500,000 stored events it records nothing new. Nothing is deleted early.

Keep the browser `User-Agent`: requests that look like bots get `204` before any
limit is checked, which would look like a failure.

Then delete the test rows in the production SQL editor:

```sql
delete from public.analytics_events where anon_id like 'zzqa-probe-%';
```

## Privacy notice for the visit cookie

The `sx_aid` cookie must never be live without its notice.

```bash
for l in "" /fr /pcm; do curl -s "https://sentinelxesports.com.ng$l/privacy" | grep -c sx_aid; done
```

- **Pass:** every line is 1 or more.

The wording is **pending legal review**. If it changes, keep the cookie name, the
180-day cookie lifetime, the 13-month and 500,000-row limits and the Do Not Track
statement true to the code.

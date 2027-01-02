// Sliding-window limiter held in memory: production is a single Node process, and
// a database-backed limiter would double the writes of every anonymous beacon.
export type Rule = readonly [key: string, limit: number]

export function createLimiter({ global, windowMs }: { global: number; windowMs: number }) {
  const byKey = new Map<string, number[]>()
  let all: number[] = []
  let timer: ReturnType<typeof setInterval> | null = null

  function sweep(since: number) {
    byKey.forEach((hits, key) => {
      if (hits[hits.length - 1] <= since) byKey.delete(key)
    })
    if (byKey.size === 0 && timer) {
      clearInterval(timer)
      timer = null
    }
  }

  return {
    // Accepts only if every rule and the global ceiling have room. Refused hits
    // are not recorded, so one noisy source cannot use up the ceiling, and the
    // ceiling also bounds memory.
    allow(rules: readonly Rule[], now = Date.now()): boolean {
      const since = now - windowMs
      all = all.filter((t) => t > since)
      if (all.length >= global) return false
      const next = rules.map(([key, limit]) => {
        const hits = (byKey.get(key) ?? []).filter((t) => t > since)
        return { key, limit, hits }
      })
      if (next.some(({ hits, limit }) => hits.length >= limit)) return false
      for (const { key, hits } of next) byKey.set(key, [...hits, now])
      all.push(now)
      // Entries must expire even if no further request ever arrives.
      if (!timer) {
        timer = setInterval(() => sweep(Date.now() - windowMs), windowMs)
        timer.unref?.()
      }
      return true
    },
    size: () => byKey.size,
  }
}

const DAY_MS = 86_400_000

// A plain count per key per UTC day: keeping a timestamp for every hit of a day
// would cost far more memory than this protects.
export function createDailyCounter(limit: number, maxKeys = 50_000) {
  const counts = new Map<string, number>()
  let day = -1
  let timer: ReturnType<typeof setInterval> | null = null

  function roll(now: number) {
    const today = Math.floor(now / DAY_MS)
    if (today === day) return
    counts.clear()
    day = today
    if (timer) {
      clearInterval(timer)
      timer = null
    }
  }

  return {
    full(key: string, now = Date.now()): boolean {
      roll(now)
      return (counts.get(key) ?? 0) >= limit
    },
    hit(key: string, now = Date.now()): void {
      roll(now)
      // Bounds memory. Past this, a new address is left to the per-minute limits.
      if (!counts.has(key) && counts.size >= maxKeys) return
      counts.set(key, (counts.get(key) ?? 0) + 1)
      // Yesterday's entries must go even if no further request ever arrives.
      if (!timer) {
        timer = setInterval(() => roll(Date.now()), 3_600_000)
        timer.unref?.()
      }
    },
    size: () => counts.size,
  }
}

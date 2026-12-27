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

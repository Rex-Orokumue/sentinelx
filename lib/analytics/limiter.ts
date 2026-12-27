// Sliding-window limiter held in memory: production is a single Node process, and
// a database-backed limiter would double the writes of every anonymous beacon.
export function createLimiter({ perKey, global, windowMs }: { perKey: number; global: number; windowMs: number }) {
  const byKey = new Map<string, number[]>()
  let all: number[] = []
  let sweptAt = 0

  return {
    allow(key: string, now = Date.now()): boolean {
      const since = now - windowMs
      all = all.filter((t) => t > since)
      if (now - sweptAt >= windowMs) {
        byKey.forEach((hits, k) => {
          if (hits[hits.length - 1] <= since) byKey.delete(k)
        })
        sweptAt = now
      }
      const hits = (byKey.get(key) ?? []).filter((t) => t > since)
      // Refused hits are not recorded, so the global ceiling also bounds memory.
      if (hits.length >= perKey || all.length >= global) return false
      hits.push(now)
      byKey.set(key, hits)
      all.push(now)
      return true
    },
    size: () => byKey.size,
  }
}

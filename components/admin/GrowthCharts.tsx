import type { GrowthCup, WeekPoint } from '@/lib/admin/growth'

const shortDay = (value: string) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`))

// Server-rendered SVG, no client code. Each chart is followed by a table so screen readers get the same numbers.
export function WeeklyBars({ points }: { points: WeekPoint[] }) {
  const max = Math.max(1, ...points.map((p) => Math.max(p.signups, p.entered)))
  const W = 340
  const H = 120
  const slot = W / Math.max(points.length, 1)
  const bar = Math.max(4, slot / 2 - 3)
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H + 18}`} role="img" aria-label="Weekly confirmed sign-ups and entries within 7 days" className="w-full">
        {points.map((p, i) => {
          const x = i * slot + 2
          const hs = (p.signups / max) * H
          const he = (p.entered / max) * H
          return (
            <g key={p.weekStart}>
              <rect x={x} y={H - hs} width={bar} height={hs} rx={2} className="fill-violet-500" />
              <rect x={x + bar + 2} y={H - he} width={bar} height={he} rx={2} className={p.settled ? 'fill-emerald-400' : 'fill-emerald-400/30'} />
              {p.signups > 0 && <text x={x + bar / 2} y={H - hs - 2} textAnchor="middle" className="fill-slate-300 text-[8px]">{p.signups}</text>}
              {p.entered > 0 && <text x={x + bar * 1.5 + 2} y={H - he - 2} textAnchor="middle" className="fill-slate-300 text-[8px]">{p.entered}</text>}
              {(i === 0 || i === points.length - 1 || i % 3 === 0) && (
                <text x={x + bar} y={H + 12} textAnchor="middle" className="fill-slate-500 text-[8px]">{shortDay(p.weekStart)}</text>
              )}
            </g>
          )
        })}
      </svg>
      <p className="mt-1 text-xs text-slate-400">
        <span className="text-violet-400">■</span> Confirmed sign-ups · <span className="text-emerald-400">■</span> of them, entered a cup within 7 days
        (faded = that week&apos;s 7 days are not over yet).
      </p>
      {/* sr-only goes on a wrapper, not the table: a table ignores overflow, so its wide rows would still stretch the page on a phone. */}
      <div className="sr-only">
        <table>
          <caption>Weekly sign-ups and entries</caption>
          <thead><tr><th>Week from</th><th>Confirmed sign-ups</th><th>Entered within 7 days</th></tr></thead>
          <tbody>{points.map((p) => <tr key={p.weekStart}><td>{p.weekStart}</td><td>{p.signups}</td><td>{p.entered}</td></tr>)}</tbody>
        </table>
      </div>
    </div>
  )
}

export function FillBars({ cups }: { cups: GrowthCup[] }) {
  return (
    <div className="space-y-2">
      {cups.map((cup) => {
        const fill = Math.min(100, cup.fillPct ?? 0)
        return (
          <div key={cup.id}>
            <div className="flex justify-between gap-2 text-xs text-slate-300">
              <span className="break-words">{cup.title}</span>
              <span className="shrink-0">{cup.entrants}{cup.maxPlayers ? `/${cup.maxPlayers}` : ''}</span>
            </div>
            <div className="mt-1 h-2 rounded-full bg-slate-800" role="img" aria-label={`${cup.title}: ${cup.fillPct ?? 0}% full`}>
              <div className="h-2 rounded-full bg-violet-500" style={{ width: `${fill}%` }} />
            </div>
          </div>
        )
      })}
    </div>
  )
}

export function RetentionBars({ buckets }: { buckets: { label: string; count: number }[] }) {
  const max = Math.max(1, ...buckets.map((b) => b.count))
  return (
    <div className="space-y-2">
      {buckets.map((b) => (
        <div key={b.label} className="flex items-center gap-2 text-xs text-slate-300">
          <span className="w-20 shrink-0">{b.label}</span>
          <div className="h-2 flex-1 rounded-full bg-slate-800" role="img" aria-label={`${b.label}: ${b.count} players`}>
            <div className="h-2 rounded-full bg-emerald-400" style={{ width: `${(b.count / max) * 100}%` }} />
          </div>
          <span className="w-8 shrink-0 text-right">{b.count}</span>
        </div>
      ))}
    </div>
  )
}

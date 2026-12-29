import type { Side } from '@/lib/tournaments/sides'

const COLOUR: Record<Side, string> = {
  a: 'border-violet-500/40 bg-violet-500/15 text-violet-300',
  b: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
}

// Letter plus colour, never colour alone; the side's name is read out and shown
// on hover.
export function SideBadge({ side, sideName }: { side: Side; sideName: string }) {
  return (
    <span title={sideName} className="inline-flex shrink-0 align-middle">
      <span
        aria-hidden="true"
        className={`inline-flex h-4 w-4 items-center justify-center rounded border text-[10px] font-black ${COLOUR[side]}`}
      >
        {side.toUpperCase()}
      </span>
      <span className="sr-only">{sideName}</span>
    </span>
  )
}

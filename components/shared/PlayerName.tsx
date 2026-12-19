// The one way a player is named on screen: their name with @username under it.
// Spans only, so it can sit inside links, table cells and buttons. The name
// inherits the surrounding text style; the @username is always small and muted.
export function PlayerName({ name, username }: { name: string; username?: string | null }) {
  return (
    <span className="inline-block min-w-0 max-w-full align-middle leading-tight">
      <span className="block truncate">{name}</span>
      {username && !username.startsWith('deleted_') && <span className="block truncate text-[11px] font-normal text-slate-500">@{username}</span>}
    </span>
  )
}

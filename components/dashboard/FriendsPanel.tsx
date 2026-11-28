'use client'
import Link from 'next/link'
import { useFormState } from 'react-dom'
import {
  acceptFriendRequest,
  removeFriend,
  type FriendActionState,
} from '@/lib/friends/actions'
import { Avatar } from '@/components/shared/Avatar'
import { SubmitButton } from '@/components/ui/submit-button'
import { ActionForm } from '@/components/ui/action-form'

export interface FriendRequestRow {
  id: string
  requesterName: string
  requesterUsername: string | null
  requesterAvatarUrl: string | null
  requesterFrameUrl?: string
}

export interface FriendRow {
  id: string
  friendName: string
  friendUsername: string | null
  friendAvatarUrl: string | null
  friendFrameUrl?: string
}

export function FriendsPanel({
  incoming,
  friends,
}: {
  incoming: FriendRequestRow[]
  friends: FriendRow[]
}) {
  return (
    <>
      {incoming.length > 0 && (
        <div className="mb-3 space-y-2">
          <p className="text-xs font-bold uppercase tracking-widest text-slate-500">Requests</p>
          {incoming.map((r) => (
            <IncomingRequestRow key={r.id} req={r} />
          ))}
        </div>
      )}

      {friends.length === 0 ? (
        <p className="rounded-2xl border border-slate-800 bg-slate-900/50 p-6 text-center text-sm text-slate-500">
          No friends yet — send a request from a player's profile.
        </p>
      ) : (
        <div className="space-y-2">
          {friends.map((f) => (
            <FriendRow key={f.id} friend={f} />
          ))}
        </div>
      )}
    </>
  )
}

function ProfileLink({
  username,
  avatarUrl,
  name,
  frameUrl,
}: {
  username: string | null
  avatarUrl: string | null
  name: string
  frameUrl?: string
}) {
  const label = (
    <>
      <Avatar avatarUrl={avatarUrl} displayName={name} username={username} size={32} frameUrl={frameUrl} />
      <p className="min-w-0 truncate text-sm font-semibold text-white">
        {name} {username ? `(@${username})` : ''}
      </p>
    </>
  )
  if (!username) {
    return <div className="flex min-w-0 items-center gap-2">{label}</div>
  }
  return (
    <Link href={`/players/${username}`} className="flex min-w-0 items-center gap-2 hover:opacity-80">
      {label}
    </Link>
  )
}

function IncomingRequestRow({ req }: { req: FriendRequestRow }) {
  const [state, action] = useFormState<FriendActionState, FormData>(acceptFriendRequest, undefined)
  const [declineState, declineAction] = useFormState<FriendActionState, FormData>(removeFriend, undefined)
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900 p-4">
      <ProfileLink
        username={req.requesterUsername}
        avatarUrl={req.requesterAvatarUrl}
        name={req.requesterName}
        frameUrl={req.requesterFrameUrl}
      />
      <div className="flex shrink-0 gap-2">
        <ActionForm action={action}>
          <input type="hidden" name="id" value={req.id} />
          <SubmitButton pendingLabel="Accepting…" className="rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-violet-500">
            Accept
          </SubmitButton>
        </ActionForm>
        <ActionForm action={declineAction}>
          <input type="hidden" name="id" value={req.id} />
          <SubmitButton pendingLabel="Declining…" className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:border-slate-500">
            Decline
          </SubmitButton>
        </ActionForm>
      </div>
      {(state?.error || declineState?.error) && (
        <p className="text-xs text-red-400">{state?.error || declineState?.error}</p>
      )}
    </div>
  )
}

function FriendRow({ friend }: { friend: FriendRow }) {
  const [state, action] = useFormState<FriendActionState, FormData>(removeFriend, undefined)
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900 p-4">
      <ProfileLink
        username={friend.friendUsername}
        avatarUrl={friend.friendAvatarUrl}
        name={friend.friendName}
        frameUrl={friend.friendFrameUrl}
      />
      <ActionForm action={action}>
        <input type="hidden" name="id" value={friend.id} />
        <SubmitButton pendingLabel="Removing…" className="shrink-0 text-xs font-semibold text-red-400 hover:text-red-300">
          Remove
        </SubmitButton>
      </ActionForm>
      {state?.error && <p className="text-xs text-red-400">{state.error}</p>}
    </div>
  )
}

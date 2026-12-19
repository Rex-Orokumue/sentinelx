'use client'
import { PlayerName } from '@/components/shared/PlayerName'
import { useState, useRef, useEffect } from 'react'
import Link from 'next/link'
import { ChevronDown } from 'lucide-react'
import { signOut } from '@/lib/auth/actions'
import { Avatar } from '@/components/shared/Avatar'
import type { NavSession } from '@/lib/nav/session'
import { SubmitButton } from '@/components/ui/submit-button'

export function AccountMenu({ session }: { session: NavSession }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    function onEsc(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onEsc)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onEsc)
    }
  }, [])

  if (!session.isLoggedIn) {
    return (
      <div className="flex items-center gap-2">
        <Link
          href="/login"
          className="rounded-lg border border-sx-border px-3 py-1.5 text-sm font-bold text-white/80 transition-colors hover:border-white/30 hover:text-white"
        >
          Login
        </Link>
        <Link
          href="/signup"
          className="rounded-lg bg-sx-purple px-3 py-1.5 text-sm font-bold text-white transition-colors hover:bg-sx-purple-light"
        >
          Register
        </Link>
      </div>
    )
  }

  const name = session.displayName ?? session.username ?? 'Account'

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Account menu"
        aria-expanded={open}
        className="flex max-w-[10rem] items-center gap-1.5 rounded-full py-1 pl-1 pr-2.5 ring-1 ring-sx-border transition hover:ring-sx-purple/40"
      >
        <Avatar
          avatarUrl={session.avatarUrl}
          displayName={session.displayName}
          username={session.username}
          size={26}
          frameUrl={session.frameUrl}
        />
        <span className="min-w-0 text-left text-sm font-semibold text-white/90"><PlayerName name={name} username={session.username} /></span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-sx-gray transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-44 rounded-xl border border-sx-border bg-sx-surface py-1 shadow-xl">
          <MenuLink
            href={session.username ? `/players/${session.username}` : '/dashboard'}
            onNavigate={() => setOpen(false)}
          >
            My Profile
          </MenuLink>
          <MenuLink href="/players" onNavigate={() => setOpen(false)}>Find Players</MenuLink>
          <MenuLink href="/messages" onNavigate={() => setOpen(false)}>
            <span className="flex items-center justify-between gap-2">
              Messages
              {session.unreadMessageCount > 0 && (
                <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1.5 text-[10px] font-bold text-white">
                  {session.unreadMessageCount > 99 ? '99+' : session.unreadMessageCount}
                </span>
              )}
            </span>
          </MenuLink>
          <MenuLink href="/dashboard" onNavigate={() => setOpen(false)}>Dashboard</MenuLink>
          <MenuLink href="/dashboard/wallet" onNavigate={() => setOpen(false)}>Wallet</MenuLink>
          <MenuLink href="/dashboard/friendlies" onNavigate={() => setOpen(false)}>Friendlies</MenuLink>
          {session.isStaff && (
            <MenuLink href="/admin" onNavigate={() => setOpen(false)}>Admin</MenuLink>
          )}
          <form action={signOut}>
            <SubmitButton
              pendingLabel="Signing out…"
              className="block w-full px-4 py-2 text-left text-sm text-white/70 transition-colors hover:bg-white/5 hover:text-white"
            >
              Sign out
            </SubmitButton>
          </form>
        </div>
      )}
    </div>
  )
}

function MenuLink({
  href,
  onNavigate,
  children,
}: {
  href: string
  onNavigate: () => void
  children: React.ReactNode
}) {
  return (
    <Link
      href={href}
      onClick={onNavigate}
      className="block px-4 py-2 text-sm text-white/70 transition-colors hover:bg-white/5 hover:text-white"
    >
      {children}
    </Link>
  )
}

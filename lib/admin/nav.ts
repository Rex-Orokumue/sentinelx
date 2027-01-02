import type { AdminNotificationItem } from './notification-copy'

export interface AdminNavItem {
  label: string
  href: string
  adminOnly: boolean
}

// Nav lists only built pages. Later admin sub-projects append their entry here.
export const ADMIN_NAV: AdminNavItem[] = [
  { label: 'Overview', href: '/admin', adminOnly: false },
  { label: 'Today', href: '/admin/today', adminOnly: false },
  { label: 'Growth', href: '/admin/growth', adminOnly: true },
  { label: 'Tournaments', href: '/admin/tournaments', adminOnly: false },
  { label: 'Templates', href: '/admin/templates', adminOnly: false },
  { label: 'Calendar', href: '/admin/calendar', adminOnly: false },
  { label: 'Finance', href: '/admin/finance', adminOnly: true },
  { label: 'Banner', href: '/admin/banners', adminOnly: false },
  { label: 'Games', href: '/admin/games', adminOnly: false },
  { label: 'Results', href: '/admin/results', adminOnly: false },
  { label: 'Players', href: '/admin/players', adminOnly: false },
  { label: 'Game Interest', href: '/admin/players/game-interest', adminOnly: true },
  { label: 'Community', href: '/admin/community', adminOnly: false },
  { label: 'Challenges', href: '/admin/community/challenges', adminOnly: true },
  { label: 'Messages', href: '/admin/messages', adminOnly: false },
  { label: 'TV', href: '/admin/tv', adminOnly: false },
  { label: 'Exchange', href: '/admin/exchange', adminOnly: false },
  { label: 'Buy requests', href: '/admin/exchange/requests', adminOnly: true },
  { label: 'Store', href: '/admin/store', adminOnly: true },
  { label: 'Wallet', href: '/admin/wallet', adminOnly: true },
  { label: 'Referrals', href: '/admin/referrals', adminOnly: true },
  { label: 'Friendlies', href: '/admin/friendlies', adminOnly: true },
  { label: 'Account recovery', href: '/admin/account-recovery', adminOnly: true },
  { label: 'Settings', href: '/admin/settings', adminOnly: true },
]

// Returns items in original order, dropping adminOnly items for non-admins.
export function visibleNav(items: AdminNavItem[], isAdmin: boolean): AdminNavItem[] {
  return items.filter((item) => isAdmin || !item.adminOnly)
}

// Overview's href ('/admin') is a prefix of every other admin route, so it
// needs an exact match — otherwise it reads as "active" on every admin page.
// Every other item keeps prefix matching for its own nested routes (e.g.
// '/admin/tournaments/[id]/edit' under the Tournaments tab).
export function isAdminNavActive(href: string, pathname: string): boolean {
  if (href === '/admin') return pathname === '/admin'
  return pathname === href || pathname.startsWith(`${href}/`)
}

// What MobileNavSheet's Admin section (components/shared/MobileNavSheet.tsx)
// and the root layout (app/layout.tsx) pass around. null means "signed-in
// user is not staff — don't render the Admin section at all."
export interface AdminSheetData {
  items: AdminNavItem[]
  isAdmin: boolean
  notifications: AdminNotificationItem[]
}

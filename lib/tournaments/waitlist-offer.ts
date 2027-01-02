// Pure waitlist ordering. An offer holds a freed spot for OFFER_HOURS; a player
// who lets it lapse stays on the list but is not offered again.
export const OFFER_HOURS = 12

export interface WaitlistEntry {
  id: string
  registeredAt: string
  offeredAt: string | null
  offerExpiresAt: string | null
}

const byRegistration = (a: WaitlistEntry, b: WaitlistEntry) =>
  new Date(a.registeredAt).getTime() - new Date(b.registeredAt).getTime()

export function offerExpired(entry: WaitlistEntry, now: Date): boolean {
  return !!entry.offerExpiresAt && new Date(entry.offerExpiresAt).getTime() <= now.getTime()
}

export function outstandingOffers(list: WaitlistEntry[], now: Date): number {
  return list.filter((e) => !!e.offerExpiresAt && !offerExpired(e, now)).length
}

export function nextWaitlistOffer<T extends WaitlistEntry>(list: T[], _now: Date): T | null {
  return list.filter((e) => !e.offeredAt).sort(byRegistration)[0] ?? null
}

export function waitlistPosition(list: WaitlistEntry[], id: string): number | null {
  const at = [...list].sort(byRegistration).findIndex((e) => e.id === id)
  return at === -1 ? null : at + 1
}

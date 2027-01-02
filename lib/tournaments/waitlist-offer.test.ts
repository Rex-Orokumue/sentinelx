import { describe, it, expect } from 'vitest'
import { nextWaitlistOffer, outstandingOffers, waitlistPosition, offerExpired } from './waitlist-offer'

const now = new Date('2027-03-05T12:00:00.000Z')
const row = (id: string, registeredAt: string, offeredAt: string | null = null, offerExpiresAt: string | null = null) =>
  ({ id, registeredAt, offeredAt, offerExpiresAt })

const list = [
  row('late', '2027-03-03T00:00:00Z'),
  row('lapsed', '2027-03-01T00:00:00Z', '2027-03-04T00:00:00Z', '2027-03-04T12:00:00Z'),
  row('early', '2027-03-02T00:00:00Z'),
]

describe('waitlist offers', () => {
  it('goes to the earliest player not yet offered', () => {
    expect(nextWaitlistOffer(list, now)?.id).toBe('early')
    expect(nextWaitlistOffer([list[1]], now)).toBeNull()
  })
  it('counts holds that are still running', () => {
    const held = row('held', '2027-03-01T00:00:00Z', '2027-03-05T06:00:00Z', '2027-03-05T18:00:00Z')
    expect(outstandingOffers([...list, held], now)).toBe(1)
    expect(offerExpired(held, now)).toBe(false)
    expect(offerExpired(list[1], now)).toBe(true)
  })
  it('numbers the queue by registration time', () => {
    expect(waitlistPosition(list, 'early')).toBe(2)
    expect(waitlistPosition(list, 'nobody')).toBeNull()
  })
})

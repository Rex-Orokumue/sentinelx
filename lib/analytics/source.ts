// A stand-in for "who is sending", used only to count requests. The address and
// the hash live in memory at most: neither is stored or logged.
import { createHash, randomBytes } from 'node:crypto'

// New on every start, so a hash cannot be matched across restarts.
const salt = randomBytes(32)

// One IPv6 subscriber usually holds a whole /64, so count the network.
function network(ip: string): string {
  if (!ip.includes(':') || ip.includes('.')) return ip
  const [head, tail] = ip.toLowerCase().split('::')
  const left = head ? head.split(':') : []
  const right = tail ? tail.split(':') : []
  const zeros: string[] = tail === undefined ? [] : Array(Math.max(0, 8 - left.length - right.length)).fill('0')
  return [...left, ...zeros, ...right].slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(':')
}

export function sourceKey(headers: Headers): string | null {
  // Only the last hop is added by our own server; anything before it is whatever
  // the client chose to send.
  const ip = headers.get('x-forwarded-for')?.split(',').pop()?.trim()
  return ip ? 'src:' + createHash('sha256').update(salt).update(network(ip)).digest('hex') : null
}

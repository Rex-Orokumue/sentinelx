// A speed bump against other websites making visitors' browsers send events.
// Anything that is not a browser can send whatever headers it likes.

const host = (url: string | undefined) => {
  try {
    return url ? new URL(url).host.replace(/^www\./, '') : ''
  } catch {
    return ''
  }
}

export function isSameSite(headers: Headers): boolean {
  const fetchSite = headers.get('sec-fetch-site')
  if (fetchSite === 'cross-site') return false
  const origin = headers.get('origin')
  // Some browsers and privacy tools strip or blank Origin. The rate limits still apply.
  if (origin === null || origin === 'null') return true
  const from = host(origin)
  // Behind Passenger the request URL names 0.0.0.0, so compare the Host header.
  const ours = [headers.get('host')?.replace(/^www\./, ''), host(process.env.NEXT_PUBLIC_SITE_URL)]
  return from !== '' && ours.includes(from)
}

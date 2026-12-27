'use client'
import type { AnchorHTMLAttributes } from 'react'
import type { EventProps } from '@/lib/analytics/events'
import { trackEvent } from '@/lib/analytics/track'

type Props = AnchorHTMLAttributes<HTMLAnchorElement> & { props?: EventProps }

/** A share link that counts the tap, for server-rendered pages. */
export function TrackedShareLink({ props, children, ...anchor }: Props) {
  return (
    <a {...anchor} target="_blank" rel="noopener noreferrer" onClick={() => trackEvent('share_click', props)}>
      {children}
    </a>
  )
}

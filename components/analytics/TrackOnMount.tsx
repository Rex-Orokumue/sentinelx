'use client'
import { useEffect, useRef } from 'react'
import type { EventName, EventProps } from '@/lib/analytics/events'
import { trackEvent } from '@/lib/analytics/track'

/** Fires one event when it appears. Renders nothing. */
export function TrackOnMount({ event, props }: { event: EventName; props?: EventProps }) {
  const fired = useRef(false)
  useEffect(() => {
    if (fired.current) return
    fired.current = true
    trackEvent(event, props)
  }, [event, props])
  return null
}

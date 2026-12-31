import { useEffect, useRef } from 'react'
import autoAnimate from '@formkit/auto-animate'

/**
 * SSR-safe wrapper around `@formkit/auto-animate` for dynamic workstation lists
 * (flight strips, arrival queues, urgent alerts). Respects prefers-reduced-motion.
 */
export function useListMotion<T extends HTMLElement>(durationMs = 140) {
  const ref = useRef<T>(null)

  useEffect(() => {
    const el = ref.current
    if (!el || typeof window === 'undefined') return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const controller = autoAnimate(el, {
      duration: durationMs,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      disrespectUserMotionPreference: false,
    })
    return () => {
      controller?.disable?.()
    }
  }, [durationMs])

  return ref
}

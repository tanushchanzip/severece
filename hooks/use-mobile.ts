import * as React from "react"

/**
 * File: /hooks/use-mobile.ts
 * Reason: Refactored to React.useSyncExternalStore so viewport media-query
 * subscriptions never trigger synchronous setState inside useEffect (fixing
 * the react-hooks/set-state-in-effect lint error cleanly).
 */
const MOBILE_BREAKPOINT = 768

function subscribeToMediaQuery(callback: () => void): () => void {
  const mql = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`)
  mql.addEventListener("change", callback)
  return () => mql.removeEventListener("change", callback)
}

function getClientSnapshot(): boolean {
  return window.innerWidth < MOBILE_BREAKPOINT
}

function getServerSnapshot(): boolean {
  return false
}

export function useIsMobile() {
  return React.useSyncExternalStore(
    subscribeToMediaQuery,
    getClientSnapshot,
    getServerSnapshot
  )
}


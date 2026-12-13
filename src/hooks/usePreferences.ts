import { useMemo, useSyncExternalStore } from 'react'
import { preferenceStorageKey, validatePreferences, type Preferences } from '../services/preferences'
import type { SignedInProfile } from '../services/workspaceService'

function readBrowserPreferences(key?: string) {
  if (!key) return { values: validatePreferences(undefined), browserAvailable: false }
  try {
    const stored = localStorage.getItem(key)
    let parsed: unknown
    try { parsed = stored ? JSON.parse(stored) : undefined } catch { parsed = undefined }
    return { values: validatePreferences(parsed), browserAvailable: true }
  } catch {
    return { values: validatePreferences(undefined), browserAvailable: false }
  }
}

function createBrowserStore(key?: string) {
  let snapshot = readBrowserPreferences(key)
  const listeners = new Set<() => void>()
  const notify = () => listeners.forEach(listener => listener())

  function onStorage(event: StorageEvent) {
    if (key && event.storageArea === window.localStorage && (event.key === key || event.key === null)) {
      snapshot = readBrowserPreferences(key)
      notify()
    }
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      if (!listeners.size && key) window.addEventListener('storage', onStorage)
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
        if (!listeners.size && key) window.removeEventListener('storage', onStorage)
      }
    },
    update(change: (values: Preferences) => Preferences) {
      const latest = snapshot.browserAvailable ? readBrowserPreferences(key) : snapshot
      const values = validatePreferences(change(latest.browserAvailable ? latest.values : snapshot.values))
      let browserAvailable = false
      if (key) {
        try {
          localStorage.setItem(key, JSON.stringify(values))
          browserAvailable = true
        } catch {
          // The current account can still use preferences in this open workspace.
        }
      }
      snapshot = { values, browserAvailable }
      notify()
    },
  }
}

const colourScheme = '(prefers-color-scheme: dark)'
function subscribeToColourScheme(listener: () => void) {
  const media = window.matchMedia?.(colourScheme)
  media?.addEventListener('change', listener)
  return () => media?.removeEventListener('change', listener)
}
function systemIsDark() {
  return window.matchMedia?.(colourScheme).matches ?? false
}

export function usePreferences(identity?: SignedInProfile, synthetic = false) {
  const scope = synthetic ? 'fictional-preview' : identity?.preferenceScope
  // A workspace without a verified browser scope gets a fresh in-memory store per identity.
  const session = scope ?? identity
  const store = useMemo(() => createBrowserStore(typeof session === 'string' ? preferenceStorageKey(session) : undefined), [session])
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot)
  const systemDark = useSyncExternalStore(subscribeToColourScheme, systemIsDark)
  const dark = snapshot.values.theme === 'dark' || (snapshot.values.theme === 'system' && systemDark)

  return {
    ...snapshot, dark, update: store.update,
    reset: () => store.update(() => validatePreferences(undefined)),
  }
}

export type PreferenceControls = ReturnType<typeof usePreferences>

import { useEffect, useState } from 'react'

/** Persist validated preferences and personal landmark signatures, never raw video, recordings or transcript. */
export function usePreference<T>(key: string, defaultValue: T, valid: (value: unknown) => value is T) {
  const storageKey = 'signa-studio.' + key
  const [value, setValue] = useState<T>(() => {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
      return valid(stored) ? stored : defaultValue
    } catch { return defaultValue }
  })
  useEffect(() => {
    try { localStorage.setItem(storageKey, JSON.stringify(value)) } catch { /* Private browsing may disable storage. */ }
  }, [storageKey, value])
  return [value, setValue] as const
}

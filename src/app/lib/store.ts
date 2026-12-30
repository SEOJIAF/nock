import { useSyncExternalStore } from 'react'

/** A value anyone can watch. */
export interface Store<T> { get: () => T; set: (next: T | ((cur: T) => T)) => void; on: (f: () => void) => () => void }
export function store<T>(value: T): Store<T> {
  const listeners = new Set<() => void>()
  return {
    get: () => value,
    set: (next) => {
      const v = typeof next === 'function' ? (next as (c: T) => T)(value) : next
      if (Object.is(v, value)) return
      value = v
      listeners.forEach((f) => f())
    },
    on: (f) => { listeners.add(f); return () => { listeners.delete(f) } },
  }
}
export const useStore = <T,>(s: Store<T>) => useSyncExternalStore(s.on, s.get)

/** The same, kept in this browser. */
export function kept<T>(key: string, fallback: T): Store<T> {
  let first = fallback
  try { first = JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback } catch { /* start fresh */ }
  const s = store(first)
  s.on(() => localStorage.setItem(key, JSON.stringify(s.get())))
  return s
}

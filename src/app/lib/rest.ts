/**
 * Reading must not set anything off. A pointer on its way somewhere, or a page scrolled under one that lies still,
 * means nothing. A pointer that was moved to a thing and stays on it does.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { store } from './store'

const REST = 250
/** On from a scroll until the pointer is moved by hand again. */
export const scrolled = store(false)

/** Follows scrolling in `main`, and says so in `data-scrolled` for the styles. */
export function watchScroll(main: HTMLElement) {
  let [now, then] = [{ x: 0, y: 0 }, { x: 0, y: 0 }]
  const scroll = () => { then = now; scrolled.set(true) }
  // A hand on a wheel shakes the mouse a little.
  const move = (e: PointerEvent) => { now = { x: e.clientX, y: e.clientY }; if (Math.hypot(now.x - then.x, now.y - then.y) > 4) scrolled.set(false) }
  const press = () => scrolled.set(false)
  const off = scrolled.on(() => main.toggleAttribute('data-scrolled', scrolled.get()))
  main.addEventListener('scroll', scroll, { passive: true })
  addEventListener('pointermove', move, { capture: true, passive: true }); addEventListener('pointerdown', press, true)
  return () => { main.removeEventListener('scroll', scroll); removeEventListener('pointermove', move, true); removeEventListener('pointerdown', press, true); scrolled.set(false); off() }
}

/** Told what the pointer is on, tells what it rests on. Leaving counts at once. */
export function resting<T>(tell: (on: T | null) => void, ms = REST) {
  let on: T | null = null
  let told = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let off = () => {}
  const wait = () => { clearTimeout(timer); if (!told && !scrolled.get()) timer = setTimeout(() => { told = true; tell(on) }, ms) }
  const stop = () => { clearTimeout(timer); off(); off = () => {} }
  return {
    on(next: T | null) {
      if (Object.is(next, on)) return
      stop()
      on = next
      if (told) { told = false; tell(null) }
      if (next !== null) { off = scrolled.on(wait); wait() }
    },
    stop,
  }
}

export function useResting<T>(tell: (on: T | null) => void) {
  const last = useRef(tell)
  last.current = tell
  const r = useMemo(() => resting<T>((on) => last.current(on)), [])
  useEffect(() => () => r.on(null), [])
  return r
}
/** Whether the pointer rests on something, and what that something has to listen for. */
export function useAwake() {
  const [awake, setAwake] = useState(false)
  const r = useResting<true>((on) => setAwake(!!on))
  return [awake, { onPointerEnter: () => r.on(true), onPointerLeave: () => r.on(null) }] as const
}

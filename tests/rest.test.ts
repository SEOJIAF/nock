import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { resting, scrolled } from '../src/app/lib/rest'

const hand = () => { const said: (string | null)[] = []; return { said, r: resting<string>((on) => said.push(on), 250) } }
beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { scrolled.set(false); vi.useRealTimers() })

it('says nothing about what the pointer only passes', () => {
  const { said, r } = hand()
  for (const thing of ['a', 'b', 'c']) { r.on(thing); vi.advanceTimersByTime(200) }
  r.on(null); vi.advanceTimersByTime(1000)
  expect(said).toEqual([])
})
it('tells what it rests on, and at once when it leaves', () => {
  const { said, r } = hand()
  r.on('a'); vi.advanceTimersByTime(200); r.on('a'); vi.advanceTimersByTime(60)
  expect(said).toEqual(['a'])
  r.on('b')
  expect(said).toEqual(['a', null])
  vi.advanceTimersByTime(250)
  expect(said).toEqual(['a', null, 'b'])
})
it('doesn’t count what a scroll brought under it until the hand moves', () => {
  const { said, r } = hand()
  scrolled.set(true)
  r.on('a'); vi.advanceTimersByTime(5000)
  expect(said).toEqual([])
  scrolled.set(false); vi.advanceTimersByTime(250)
  expect(said).toEqual(['a'])
})
it('a scroll stops the wait', () => {
  const { said, r } = hand()
  r.on('a'); vi.advanceTimersByTime(200); scrolled.set(true); vi.advanceTimersByTime(1000)
  expect(said).toEqual([])
})
it('is quiet once stopped', () => {
  const { said, r } = hand()
  r.on('a'); r.stop(); scrolled.set(true); scrolled.set(false); vi.advanceTimersByTime(1000)
  expect(said).toEqual([])
})

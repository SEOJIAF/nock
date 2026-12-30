import { expect, test } from 'vitest'
import { nothing, plate, route, type Port } from '../src/app/doc/route'

const sheet = { x: 0, y: 0, w: 1000, h: 2000 }
const column = { x: 200, y: 0, w: 600, h: 2000 }
const words = (x: number, y: number, w = 80): Port => ({ kind: 'words', first: { x, y, w, h: 20 }, last: { x, y, w, h: 20 }, column })
const spot = (x: number, y: number, frame: any): Port => ({ kind: 'spot', x, y, frame })

test('a picture above: out to the nearer margin and back in, ending on the spot', () => {
  const r = route(words(600, 700), spot(700, 300, { x: 200, y: 100, w: 600, h: 400 }), {}, sheet)
  expect(r.points[1].x).toBeGreaterThan(800)
  expect(r.tip).toMatchObject({ x: 700, y: 300 })
  expect(Math.cos(r.tip.a)).toBeCloseTo(-1)
})
test('two arrows never share a lane', () => {
  const on = nothing()
  const frame = { x: 200, y: 100, w: 600, h: 400 }
  const [a, b] = [route(words(600, 700), spot(700, 300, frame), {}, sheet, on), route(words(620, 740), spot(720, 200, frame), {}, sheet, on)]
  expect(Math.abs(a.points[1].x - b.points[1].x)).toBeGreaterThanOrEqual(8)
})
test('a picture beside the text: across the gap, not around', () => {
  const side = { kind: 'words' as const, first: { x: 220, y: 300, w: 60, h: 20 }, last: { x: 220, y: 300, w: 60, h: 20 }, column: { x: 200, y: 200, w: 280, h: 300 } }
  const r = route(side, spot(700, 260, { x: 520, y: 200, w: 280, h: 300 }), {}, sheet)
  expect(r.points[1].x).toBeGreaterThan(480)
  expect(r.points[1].x).toBeLessThan(520)
})
test('on a phone the line stays on the page', () => {
  const small = { x: 0, y: 0, w: 390, h: 2000 }
  const col = { x: 18, y: 0, w: 354, h: 2000 }
  const w: Port = { kind: 'words', first: { x: 40, y: 600, w: 60, h: 20 }, last: { x: 40, y: 600, w: 60, h: 20 }, column: col }
  const r = route(w, spot(200, 200, { x: 18, y: 60, w: 354, h: 300 }), {}, small)
  for (const p of r.points) { expect(p.x).toBeGreaterThanOrEqual(3); expect(p.x).toBeLessThanOrEqual(387) }
})
test('without a margin a label stays inside its picture', () => {
  const narrow = { x: 170, y: 0, w: 660, h: 2000 }
  const frame = { x: 200, y: 100, w: 600, h: 400 }
  const [from, to] = [words(600, 700), spot(790, 110, frame)]
  const p = plate(route(from, to, {}, narrow), from, to, 90, 22, narrow)
  expect(p.x).toBeGreaterThan(200)
  expect(p.x + p.w).toBeLessThanOrEqual(800)
  expect(p.y).toBeGreaterThan(100)
})
test('it goes round what stands in the way', () => {
  // Two boxes in a diagram: the one meant is behind the other, seen from either margin.
  const frame = { x: 200, y: 100, w: 600, h: 200 }
  const box = { x: 450, y: 180, w: 100, h: 40 }
  const others = [{ x: 300, y: 180, w: 100, h: 40 }, { x: 600, y: 180, w: 100, h: 40 }]
  const to: Port = { kind: 'spot', x: 500, y: 200, box, frame }
  const r = route(words(300, 700), to, {}, sheet, { ...nothing(), avoid: others })
  for (let i = 1; i < r.points.length; i++) for (const o of others) {
    const [p, q] = [r.points[i - 1], r.points[i]]
    const hit = Math.max(p.x, q.x) > o.x && Math.min(p.x, q.x) < o.x + o.w && Math.max(p.y, q.y) > o.y && Math.min(p.y, q.y) < o.y + o.h
    expect(hit).toBe(false)
  }
})
test('words right under a thing: straight up to it', () => {
  const to: Port = { kind: 'spot', x: 640, y: 400, frame: { x: 200, y: 100, w: 600, h: 400 } }
  const r = route(words(600, 525), to, {}, sheet)
  expect(r.points).toHaveLength(2)
  expect(r.points[0].x).toBe(640)
})
test('passing under the words of another arrow, a line steps down', () => {
  const frame = { x: 200, y: 100, w: 600, h: 400 }
  const on = { ...nothing(), words: [{ x: 700, y: 700, w: 80, h: 20 }] }
  const r = route(words(600, 700), spot(700, 300, frame), {}, sheet, on)
  expect(r.points.some((p) => p.y > 722.5 + 4)).toBe(true)
})
test('a label takes the margin when there is room', () => {
  const [from, to] = [words(600, 700), spot(700, 300, { x: 200, y: 100, w: 600, h: 400 })]
  const on = { ...nothing(), picture: true }
  const p = plate(route(from, to, {}, sheet, on), from, to, 90, 22, sheet, on)
  expect(p.x).toBeGreaterThan(800)
})

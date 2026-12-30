/**
 * How an arrow travels. Like a line on a transit map: it leaves along the underline of its words,
 * runs down the margin beside the text, and turns in to its spot. It never crosses what you read.
 */
export interface Rect { x: number; y: number; w: number; h: number }
export interface Point { x: number; y: number }
/** Words: the first and last line they take up. A spot: a point, maybe with a box around it, in a frame. */
export type Port =
  | { kind: 'words'; first: Rect; last: Rect; column: Rect }
  | { kind: 'spot'; x: number; y: number; box?: Rect; frame: Rect }
export interface Lane { x: number; y0: number; y1: number }
export interface Look { shape?: 'line' | 'curve' | 'straight'; bend?: number; heads?: 'end' | 'both' | 'none' }
export interface Route {
  d: string
  /** Where it ends and starts, and which way it is going there (radians). */
  tip: Point & { a: number }
  tail: Point & { a: number }
  /** The middle, for the handle that bends it. */
  mid: Point
  points: Point[]
}

const right = (r: Rect) => r.x + r.w
const bottom = (r: Rect) => r.y + r.h
const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, Math.min(a, b)), Math.max(a, b))
const UNDER = 2.5
const STEP = 9
const EDGE = 15
/** The line stops this far short of a head, so it doesn't stick out past the point. */
const HEAD = 7
const short = (p: Point, a: number, on: boolean): Point => (on ? { x: p.x - Math.cos(a) * HEAD, y: p.y - Math.sin(a) * HEAD } : p)
const f = (n: number) => Math.round(n * 10) / 10

/** Straight pieces with the corners rounded off. */
export function rounded(points: Point[], radius = 11): string {
  const p = points.filter((q, i) => !i || Math.hypot(q.x - points[i - 1].x, q.y - points[i - 1].y) > 0.5)
  let d = `M${f(p[0].x)},${f(p[0].y)}`
  for (let i = 1; i < p.length - 1; i++) {
    const [a, b, c] = [p[i - 1], p[i], p[i + 1]]
    const [ab, bc] = [Math.hypot(b.x - a.x, b.y - a.y), Math.hypot(c.x - b.x, c.y - b.y)]
    const r = Math.min(radius, ab / 2, bc / 2)
    d += ` L${f(b.x + ((a.x - b.x) / ab) * r)},${f(b.y + ((a.y - b.y) / ab) * r)} Q${f(b.x)},${f(b.y)} ${f(b.x + ((c.x - b.x) / bc) * r)},${f(b.y + ((c.y - b.y) / bc) * r)}`
  }
  const end = p[p.length - 1]
  return p.length > 1 ? `${d} L${f(end.x)},${f(end.y)}` : d
}

const centre = (p: Port): Point => (p.kind === 'words' ? { x: p.first.x + p.first.w / 2, y: (p.first.y + bottom(p.last)) / 2 } : { x: p.x, y: p.y })
/** The line of the words nearest the other end. */
const lineOf = (p: Extract<Port, { kind: 'words' }>, to: Point) => (to.y > bottom(p.last) ? p.last : p.first)
const frameOf = (p: Port): Rect => (p.kind === 'words' ? p.column : p.frame)

/** Where a line coming level from one side meets a port. */
function door(p: Port, side: 1 | -1, y: number): Point {
  if (p.kind === 'words') return { x: 0, y }
  if (!p.box) return { x: p.x, y: p.y }
  return { x: side > 0 ? right(p.box) : p.box.x, y: clamp(y, p.box.y + Math.min(10, p.box.h / 2), bottom(p.box) - Math.min(10, p.box.h / 2)) }
}

function lane(x: number, dir: number, y0: number, y1: number, taken: Lane[], step = STEP): number {
  const [a, b] = [Math.min(y0, y1) - 6, Math.max(y0, y1) + 6]
  let at = x
  for (let n = 0; n < 24 && taken.some((t) => Math.abs(t.x - at) < step - 1 && t.y0 < b && t.y1 > a); n++) at += dir * step
  return at
}

/** What is on the page already: an arrow looks for the way that hides the least of it. */
export interface Around {
  /** Lines down the margins. */
  lanes: Lane[]
  /** Bars, boxes and names inside the thing pointed at, without the one meant. A bar half covered still says something. */
  avoid: (Rect & { bar?: boolean })[]
  /** Words other arrows start from. */
  words: Rect[]
  /** The ways of the arrows drawn before this one. */
  lines: Point[][]
  /** Labels standing already. */
  signs: Rect[]
  /** A picture: every bit of it may matter. */
  picture?: boolean
}
export const nothing = (): Around => ({ lanes: [], avoid: [], words: [], lines: [], signs: [] })

/** The part of a level or upright piece that lies in a box, or null. */
function within(p: Point, q: Point, r: Rect, pad = 0): number | null {
  const [x0, x1, y0, y1] = [Math.max(Math.min(p.x, q.x), r.x - pad), Math.min(Math.max(p.x, q.x), right(r) + pad), Math.max(Math.min(p.y, q.y), r.y - pad), Math.min(Math.max(p.y, q.y), bottom(r) + pad)]
  return x1 < x0 || y1 < y0 ? null : x1 - x0 + y1 - y0
}
/** How far two ways run on top of each other. */
function shared(a: Point[], b: Point[]): number {
  let sum = 0
  for (let i = 1; i < a.length; i++) for (let j = 1; j < b.length; j++) {
    const [p, q, r, t] = [a[i - 1], a[i], b[j - 1], b[j]]
    const [flat, level] = [Math.abs(p.y - q.y) < 1, Math.abs(r.y - t.y) < 1]
    if (flat !== level || Math.abs(flat ? p.y - r.y : p.x - r.x) > 4) continue
    const [k0, k1, m0, m1] = flat ? [p.x, q.x, r.x, t.x] : [p.y, q.y, r.y, t.y]
    sum += Math.max(0, Math.min(Math.max(k0, k1), Math.max(m0, m1)) - Math.max(Math.min(k0, k1), Math.min(m0, m1)))
  }
  return sum
}

function around(from: Port, to: Port, sheet: Rect, on: Around): Point[] {
  const [a, b] = [centre(from), centre(to)]
  const taken = on.lanes
  const line = (p: Port, other: Point) => (p.kind === 'words' ? lineOf(p, other) : p.frame)
  const [A, B] = [line(from, b), line(to, a)]
  const [CA, CB] = [frameOf(from), frameOf(to)]
  const levelOf = (p: Port, r: Rect) => (p.kind === 'words' ? bottom(r) + UNDER : p.box ? p.box.y + p.box.h / 2 : p.y)
  const [ya, yb] = [levelOf(from, A), levelOf(to, B)]

  // Side by side: straight across the gap between them.
  const apart = (p: Rect, q: Rect) => right(p) <= q.x + 3 || right(q) <= p.x + 3
  const overlap = (p: Rect, q: Rect) => bottom(p) > q.y - 34 && bottom(q) > p.y - 34
  if (apart(A, B) && (apart(CA, CB) || overlap(A, B)) && !(from.kind === 'words' && to.kind === 'words' && !apart(CA, CB))) {
    const dir = B.x >= right(A) - 3 ? 1 : -1
    const wall = to.kind === 'spot' ? (dir > 0 ? to.frame.x : right(to.frame)) : from.kind === 'spot' ? (dir > 0 ? right(from.frame) : from.frame.x) : dir > 0 ? B.x : right(B)
    const start = from.kind === 'words' ? { x: dir > 0 ? right(A) : A.x, y: ya } : door(from, dir as 1 | -1, yb)
    const end = to.kind === 'words' ? { x: dir > 0 ? B.x : right(B), y: yb } : door(to, -dir as 1 | -1, start.y)
    if (Math.abs(start.y - end.y) < 3) return [start, { x: end.x, y: start.y }]
    const base = to.kind === 'spot' ? wall - dir * EDGE : wall + dir * EDGE
    const x = lane(base, to.kind === 'spot' ? -dir : dir, start.y, end.y, taken)
    taken.push({ x, y0: Math.min(start.y, end.y), y1: Math.max(start.y, end.y) })
    return [start, { x, y: start.y }, { x, y: end.y }, end]
  }

  // One above the other: every way there gets a price, and the cheapest one is taken.
  const ways: { points: Point[]; lane?: number }[] = []
  const wall = { left: Math.min(CA.x, CB.x), right: Math.max(right(CA), right(CB)) }
  const spot = to.kind === 'spot' ? to : from.kind === 'spot' ? from : null
  const words = from.kind === 'words' ? from : to.kind === 'words' ? to : null
  const turned = (points: Point[]) => (to.kind === 'spot' ? points : points.reverse())
  /** Where a line coming from above or below meets the spot. */
  const drop = (s: Extract<Port, { kind: 'spot' }>, y: number): Point => ({ x: s.x, y: !s.box ? s.y : y < s.y ? s.box.y : bottom(s.box) })
  const rows: number[] = []
  if (spot && words) {
    const F = spot.frame
    const levels = [F.y - 10, bottom(F) + 10, ...(on.picture ? [] : on.avoid.flatMap((r) => [r.y - 12, bottom(r) + 12]).filter((y) => y > F.y && y < bottom(F)))]
    const [t, u] = spot.box ? [spot.box.y, bottom(spot.box)] : [spot.y, spot.y]
    for (const y of levels) if ((y < t - 15 || y > u + 15) && !rows.some((r) => Math.abs(r - y) < 4)) rows.push(y)
    // Nothing between the words and the thing: straight over.
    const [below, above] = [words.first.y - bottom(F), F.y - bottom(words.last)]
    if ((below > 7 && below < 46) || (above > 7 && above < 46)) {
      const l = below > 0 ? words.first : words.last
      const y = below > 0 ? l.y - 1 : bottom(l) + UNDER
      const end = drop(spot, y)
      const over = clamp(end.x, l.x + 5, right(l) - 5)
      const g = below > 0 ? (bottom(F) + l.y) / 2 : (F.y + bottom(l)) / 2
      ways.push({ points: turned(Math.abs(over - end.x) < 1 ? [{ x: end.x, y }, end] : [{ x: clamp(end.x, l.x + 12, right(l) - 12), y }, { x: clamp(end.x, l.x + 12, right(l) - 12), y: g }, { x: end.x, y: g }, end]) })
    }
  }
  for (const side of [1, -1] as const) {
    // On a phone the margin is narrow: lanes move closer together.
    const tight = (side > 0 ? right(sheet) - wall.right : wall.left - sheet.x) < 34
    const x = lane(side > 0 ? wall.right + (tight ? 5 : EDGE) : wall.left - (tight ? 5 : EDGE), side, ya, yb, taken, tight ? 6 : STEP)
    const start = from.kind === 'words' ? { x: side > 0 ? right(A) : A.x, y: ya } : door(from, side, yb)
    const end = to.kind === 'words' ? { x: side > 0 ? right(B) : B.x, y: yb } : door(to, side, ya)
    ways.push({ points: [start, { x, y: start.y }, { x, y: end.y }, end], lane: x })
    if (spot && words) {
      const near = to.kind === 'spot' ? start : end
      for (const y of rows) ways.push({ points: turned([near, { x, y: near.y }, { x, y }, { x: spot.x, y }, drop(spot, y)]), lane: x })
    }
  }
  const frames = [from, to].flatMap((p) => (p.kind === 'spot' ? [p.frame] : []))
  const price = (w: (typeof ways)[number]) => {
    let sum = 0
    for (let i = 1; i < w.points.length; i++) {
      const [p, q] = [w.points[i - 1], w.points[i]]
      const len = Math.abs(p.x - q.x) + Math.abs(p.y - q.y)
      const inside = frames.reduce((n, F) => n + (within(p, q, F) ?? 0), 0)
      // Crossing a picture hides more than running under a line of text. Between two blocks there is little to hide.
      const text = w.lane !== undefined && (i === 1 || i === w.points.length - 1)
      sum += inside * (on.picture ? 1.7 : 1) + (Math.abs(p.y - q.y) < 1 ? (len - inside) * (text ? 1 : 0.5) : 0) + len * 0.05
      for (const r of on.avoid) if (within(p, q, r, 2) !== null) sum += 260
    }
    if (w.lane !== undefined) {
      if (w.lane > right(sheet) - 3 || w.lane < sheet.x + 3) sum += 400
      // Between the margin and a picture that doesn't reach it there is text.
      if (w.points.length === 4) for (const F of frames) sum += 4 * Math.max(0, (w.lane > F.x ? w.lane - right(F) : F.x - w.lane) - EDGE - 40)
    }
    return sum + (w.points.length - 2) * 14 + on.lines.reduce((n, l) => n + (shared(w.points, l) > 14 ? 160 : 0), 0)
  }
  const best = ways.map((w) => ({ w, sum: price(w) })).sort((p, q) => p.sum - q.sum)[0].w
  if (best.lane === undefined) return best.points
  const x = clamp(best.lane, sheet.x + 3, right(sheet) - 3)
  const points = best.points.map((p) => (p.x === best.lane ? { ...p, x } : p))
  const down = points.filter((p) => p.x === x).map((p) => p.y)
  taken.push({ x, y0: Math.min(...down), y1: Math.max(...down) })
  // Passing under words another arrow starts from: a step lower, so both lines can be told apart.
  for (const [port, i, k] of [[from, 0, 1], [to, points.length - 1, points.length - 2]] as const) {
    if (port.kind !== 'words' || i === k) continue
    const [p, q] = [points[i], points[k]]
    const passed = on.words.filter((r) => Math.abs(bottom(r) + UNDER - p.y) < 3 && (q.x > p.x ? r.x > p.x + 2 : right(r) < p.x - 2)).length
    if (!passed || Math.abs(q.x - p.x) < 20) continue
    const dy = Math.min(passed, 2) * 4.5
    const dir = Math.sign(q.x - p.x)
    points.splice(i ? points.length - 2 : 1, 1, ...(i ? [{ x: q.x, y: q.y + dy }, { x: p.x + dir * 9, y: p.y + dy }, { x: p.x + dir * 3, y: p.y }] : [{ x: p.x + dir * 3, y: p.y }, { x: p.x + dir * 9, y: p.y + dy }, { x: q.x, y: q.y + dy }]))
  }
  return points
}

/** The point on a port's edge that looks at `to`. */
function facing(p: Port, to: Point): Point {
  if (p.kind === 'spot' && !p.box) return { x: p.x, y: p.y }
  const r = p.kind === 'words' ? lineOf(p, to) : p.box!
  const c = { x: r.x + r.w / 2, y: r.y + r.h / 2 }
  const [dx, dy] = [to.x - c.x, to.y - c.y]
  if (p.kind === 'words') return Math.abs(dy) > r.h ? { x: clamp(to.x, r.x + 4, right(r) - 4), y: dy > 0 ? bottom(r) + UNDER + 2 : r.y - 1 } : { x: dx > 0 ? right(r) + 3 : r.x - 3, y: c.y }
  const k = Math.min(r.w / 2 / Math.max(1e-6, Math.abs(dx)), r.h / 2 / Math.max(1e-6, Math.abs(dy)))
  return { x: c.x + dx * k, y: c.y + dy * k }
}

export function route(from: Port, to: Port, look: Look, sheet: Rect, on: Around = nothing()): Route {
  const [ca, cb] = [centre(from), centre(to)]
  const sameLine = from.kind === 'words' && to.kind === 'words' && Math.abs(from.last.y - to.first.y) < 6
  const sameFrame = from.kind === 'spot' && to.kind === 'spot' && from.frame.x === to.frame.x && from.frame.y === to.frame.y
  const shape = (look.shape ?? 'line') === 'line' ? (sameLine ? 'curve' : sameFrame ? 'straight' : 'line') : look.shape!
  if (shape !== 'line') {
    const [a, b] = [facing(from, cb), facing(to, ca)]
    const [dx, dy] = [b.x - a.x, b.y - a.y]
    const dist = Math.hypot(dx, dy) || 1
    const pull = shape === 'straight' ? 0 : (look.bend ?? clamp(dist * 0.22, 18, 90) * (dx * dy >= 0 ? -1 : 1))
    const mid = { x: (a.x + b.x) / 2 - (dy / dist) * pull, y: (a.y + b.y) / 2 + (dx / dist) * pull }
    const c = { x: 2 * mid.x - (a.x + b.x) / 2, y: 2 * mid.y - (a.y + b.y) / 2 }
    const [tip, tail] = [Math.atan2(b.y - c.y, b.x - c.x), Math.atan2(a.y - c.y, a.x - c.x)]
    const [p, q] = [short(a, tail, look.heads === 'both'), short(b, tip, look.heads !== 'none')]
    return {
      d: pull ? `M${f(p.x)},${f(p.y)} Q${f(c.x)},${f(c.y)} ${f(q.x)},${f(q.y)}` : `M${f(p.x)},${f(p.y)} L${f(q.x)},${f(q.y)}`,
      tip: { ...b, a: tip }, tail: { ...a, a: tail }, mid, points: [a, mid, b],
    }
  }
  const points = around(from, to, sheet, on)
  const angle = (p: Point, q: Point) => Math.atan2(q.y - p.y, q.x - p.x)
  const n = points.length
  const same = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y) < 0.5
  let before = n - 2
  while (before > 0 && same(points[before], points[n - 1])) before--
  let after = 1
  while (after < n - 1 && same(points[after], points[0])) after++
  let long = 1
  for (let i = 2; i < n; i++) if (Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y) > Math.hypot(points[long].x - points[long - 1].x, points[long].y - points[long - 1].y)) long = i
  const m = { x: (points[long].x + points[long - 1].x) / 2, y: (points[long].y + points[long - 1].y) / 2 }
  const [tip, tail] = [angle(points[before], points[n - 1]), angle(points[after], points[0])]
  const line = [short(points[0], tail, look.heads === 'both'), ...points.slice(1, -1), short(points[n - 1], tip, look.heads !== 'none')]
  return { d: rounded(line), tip: { ...points[n - 1], a: tip }, tail: { ...points[0], a: tail }, mid: m, points }
}

/**
 * Where a label sits: threaded on the line in the margin, behind the head like a signpost, or over
 * or under the spot. Of all these, the one that hides the least.
 */
export function plate(r: Route, from: Port, to: Port, w: number, h: number, sheet: Rect, on: Around = nothing()): Rect {
  const at = to.kind === 'spot' ? { p: r.tip, port: to, back: r.tip.a + Math.PI, room: 14 } : from.kind === 'spot' ? { p: r.tail, port: from, back: r.tail.a + Math.PI, room: 11 } : null
  if (!at) {
    const outside = r.mid.x + 9 + w < right(sheet) - 4 ? r.mid.x + 9 : r.mid.x - 9 - w > sheet.x + 4 ? r.mid.x - 9 - w : clamp(r.mid.x - w / 2, sheet.x + 4, right(sheet) - w - 4)
    return { x: outside, y: r.mid.y - h / 2, w, h }
  }
  const { frame: F, box: own } = at.port
  const places: { x: number; y: number; cost: number }[] = []
  // Behind the head.
  const [cos, sin] = [Math.cos(at.back), Math.sin(at.back)]
  const reach = Math.abs(cos) * (w / 2) + Math.abs(sin) * (h / 2)
  places.push({ x: at.p.x + cos * (at.room + reach) - w / 2, y: at.p.y + sin * (at.room + reach) - h / 2, cost: 0 })
  // Over or under the spot, to the side the line comes from first.
  const [top, low] = own ? [own.y, bottom(own)] : [at.p.y - 9, at.p.y + 9]
  const middle = own ? own.x + own.w / 2 : at.p.x
  const sides = own ? [middle - w / 2, own.x, right(own) - w] : [middle - w / 2, middle - 8, middle + 8 - w]
  sides.forEach((x, n) => { for (const [y, more] of [[top - h - 6, 10], [low + 6, 16]]) places.push({ x: clamp(x, F.x + 4, right(F) - w - 4), y, cost: more + n * 2 }) })
  // On the line where it runs down the margin, near where it turns in.
  const p = to.kind === 'spot' ? [...r.points].reverse() : r.points
  for (let i = 1; i < p.length; i++) {
    const [a, b] = [p[i - 1], p[i]]
    const side = a.x > right(F) ? 1 : a.x < F.x ? -1 : 0
    if (Math.abs(a.x - b.x) > 1 || !side || Math.abs(a.y - b.y) < h + 28) continue
    const dir = Math.sign(b.y - a.y)
    // A little over the line, or flush with it when another line runs right beside.
    for (const [lap, less] of [[11, 0], [3, 3]]) {
      const x = side > 0 ? a.x - lap : a.x + lap - w
      for (const [k, more] of [[14 + h / 2, 6], [Math.abs(a.y - b.y) / 2, 12], [Math.abs(a.y - b.y) - 14 - h / 2, 18]]) places.push({ x, y: a.y + dir * k - h / 2, cost: more + less })
    }
    break
  }
  const over = (a: Rect, b: Rect, pad = 0) => a.x < right(b) + pad && b.x < right(a) + pad && a.y < bottom(b) + pad && b.y < bottom(a) + pad
  const column = from.kind === 'words' ? from.column : to.kind === 'words' ? to.column : F
  const cost = (q: (typeof places)[number]) => {
    const me = { x: q.x, y: q.y, w, h }
    let sum = q.cost
    if (me.x < sheet.x + 4 || right(me) > right(sheet) - 4 || me.y < sheet.y) sum += 2000
    const part = Math.max(0, Math.min(right(me), right(F)) - Math.max(me.x, F.x)) * Math.max(0, Math.min(bottom(me), bottom(F)) - Math.max(me.y, F.y)) / (w * h)
    // On the page's text is worst; on a picture there is always something under it.
    if (part < 0.98 && over(me, column)) sum += 220 * (1 - part)
    if (on.picture) sum += 40 * part
    if (own && over(me, own, 1)) sum += 70
    for (const r of on.avoid) if (over(me, r)) sum += r.bar ? 40 : 90
    for (const r of on.signs) if (over(me, r, 3)) sum += 320
    for (const l of on.lines) for (let i = 1; i < l.length; i++) if (within(l[i - 1], l[i], me, 3) !== null) { sum += 120; break }
    return sum
  }
  const best = places.map((q) => ({ q, sum: cost(q) })).sort((a, b) => a.sum - b.sum)[0].q
  return { x: best.x, y: best.y, w, h }
}

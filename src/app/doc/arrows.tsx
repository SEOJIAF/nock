/** The arrows: drawn over the page, picked, bent, moved and named there. */
import { shortId } from '@shared/id'
import { COLORS, DEFAULT_ARROW, type Arrow } from '@shared/types'
import type { Editor } from '@tiptap/react'
import { ArrowLeftRight, Minus, MoveRight, Repeat2, Spline, Trash2, TrendingUp } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Tool } from '../components/kit'
import { useResting } from '../lib/rest'
import { bare } from '../lib/shelf'
import { useStore } from '../lib/store'
import { cx } from '../lib/ui'
import { useLive, useMap, type Aim, type Grab, type Live, type Side } from './live'
import { nothing, plate, route, type Port, type Rect, type Route } from './route'
import { dropAnchor, grabAt, grabPort, portOf, removeArrow, settle, stretch, targetsOf, thingsIn } from './targets'

export const paint = (c?: string) => (!c ? `var(--${DEFAULT_ARROW})` : (COLORS as readonly string[]).includes(c) ? `var(--${c})` : /^#[\da-f]{3,8}$/i.test(c) ? c : `var(--${DEFAULT_ARROW})`)
type Outlined = Port & { outline?: boolean }
interface Drawn { a: Arrow; r: Route; from: Outlined; to: Outlined; sign: (Rect & { lines: string[] }) | null }

let ruler: CanvasRenderingContext2D | null = null
const LINE = 17
function wrap(text: string, room = 210): { lines: string[]; w: number } {
  ruler ??= document.createElement('canvas').getContext('2d')!
  ruler.font = '600 13px "Schibsted Grotesk Variable", sans-serif'
  const lines: string[] = []
  for (const word of text.split(/\s+/)) {
    const next = lines.length ? `${lines[lines.length - 1]} ${word}` : word
    if (lines.length && ruler.measureText(next).width <= room) lines[lines.length - 1] = next
    else lines.push(word)
  }
  return { lines, w: Math.max(...lines.map((l) => ruler!.measureText(l).width)) }
}
const sheetRect = (el: HTMLElement): Rect => ({ x: 0, y: 0, w: el.clientWidth, h: el.scrollHeight })

function draw(live: Live, editor: Editor, sheet: HTMLElement, arrows: Arrow[]): Drawn[] {
  const o = sheet.getBoundingClientRect()
  const page = sheetRect(sheet)
  const targets = targetsOf(editor)
  const on = nothing()
  const out: Drawn[] = []
  // Notes beside the page need their room.
  const notes = sheet.querySelector<HTMLElement>('[data-notes]')
  if (notes) page.w = Math.min(page.w, notes.getBoundingClientRect().left - o.left - 6)
  const found = arrows.flatMap((a) => {
    const [from, to] = [portOf(editor, a.from, targets, o), portOf(editor, a.to, targets, o)]
    return from && to ? [{ a, from, to, far: Math.abs(mid(from) - mid(to)) }] : []
    // Short ones first: they get the lane closest to the text. Labels want the open side of the margin.
  }).sort((p, q) => Number(!!p.a.label) - Number(!!q.a.label) || p.far - q.far || p.a.id.localeCompare(q.a.id))
  on.words = found.flatMap(({ from, to }) => [from, to].flatMap((p) => (p.kind === 'words' ? [p.first, p.last] : [])))
  const inside = new Map<string, ReturnType<typeof thingsIn>>()
  for (const { a, from, to } of found) {
    const end = 'block' in a.to ? a.to : 'block' in a.from ? a.from : null
    const t = end && targets.find((x) => x.node.attrs.id === end.block)
    if (t && !inside.has(end.block)) inside.set(end.block, thingsIn(t, o))
    const ends = [from, to].flatMap((p) => (p.kind === 'spot' ? [p] : []))
    on.avoid = (end ? inside.get(end.block) ?? [] : []).filter((r) => !ends.some((p) => p.x > r.x - 2 && p.x < r.x + r.w + 2 && p.y > r.y - 2 && p.y < r.y + r.h + 2))
    on.picture = t?.node.type.name === 'image' || t?.node.type.name === 'embed'
    const r = route(from, to, a, page, on)
    let sign: Drawn['sign'] = null
    if (a.label) {
      const { lines, w } = wrap(a.label)
      const box = plate(r, from, to, Math.ceil(w) + 16, lines.length * LINE + 7, page, on)
      on.signs.push(box)
      sign = { ...box, lines }
    }
    on.lines.push(r.points)
    out.push({ a, r, from, to, sign })
  }
  return out
}
const mid = (p: Port) => (p.kind === 'words' ? (p.first.y + p.last.y) / 2 : p.y)

const Head = ({ x, y, a }: { x: number; y: number; a: number }) => <path d="M0,0 L-12,-6.2 L-9.6,0 L-12,6.2 Z" transform={`translate(${x},${y}) rotate(${(a * 180) / Math.PI})`} strokeLinejoin="round" strokeWidth={1.6} />

function Line({ r, look, color, from, to, dashed }: { r: Route; look: Pick<Arrow, 'heads'>; color: string; from: Outlined; to: Outlined; dashed?: boolean }) {
  const heads = look.heads ?? 'end'
  const boxes = [from, to].flatMap((p) => (p.kind === 'spot' && p.outline && p.box ? [p.box] : []))
  return (
    <>
      <g fill="none" stroke="var(--page)" strokeWidth={6.5} strokeLinejoin="round" opacity={0.92}>
        <path d={r.d} />
        {boxes.map((b, n) => <rect key={n} {...rect(b)} rx={6} strokeWidth={6} />)}
        {heads !== 'none' && <Heads r={r} both={heads === 'both'} halo />}
      </g>
      <path d={r.d} fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="butt" strokeDasharray={dashed ? '6 5' : undefined} className="run" />
      {boxes.map((b, n) => <rect key={n} {...rect(b)} rx={6} fill={color} fillOpacity={0.08} stroke={color} strokeWidth={2.5} />)}
      <g fill={color} stroke={color}>
        {heads !== 'none' && <Heads r={r} both={heads === 'both'} />}
        {heads !== 'both' && from.kind === 'spot' && !from.outline && <circle cx={r.tail.x} cy={r.tail.y} r={4} stroke="var(--page)" strokeWidth={1.5} />}
      </g>
    </>
  )
}
const rect = (b: Rect) => ({ x: b.x, y: b.y, width: b.w, height: b.h })
const Heads = ({ r, both, halo }: { r: Route; both: boolean; halo?: boolean }) => <g strokeWidth={halo ? 5 : 1.6} fill={halo ? 'var(--page)' : undefined}><Head {...r.tip} />{both && <Head {...r.tail} />}</g>

export function Arrows({ editor, sheet }: { editor: Editor; sheet: React.RefObject<HTMLDivElement | null> }) {
  const live = useLive()
  const arrows = useMap(live.arrows)
  const moved = useStore(live.moved)
  const lit = useStore(live.lit)
  const picked = useStore(live.picked)
  const [drawn, setDrawn] = useState<Drawn[]>([])
  const fresh = useRef(new Set<string>())
  const asked = useRef(0)

  const redraw = useCallback(() => {
    cancelAnimationFrame(asked.current)
    asked.current = requestAnimationFrame(() => { if (sheet.current && !editor.isDestroyed) setDrawn(draw(live, editor, sheet.current, Object.values(live.arrows.toJSON()) as Arrow[])) })
  }, [editor])
  useEffect(() => {
    const el = sheet.current!
    const prose = editor.view.dom
    const o = new ResizeObserver(redraw)
    o.observe(el); o.observe(prose)
    const late = () => redraw()
    editor.on('update', redraw)
    prose.addEventListener('load', late, true)
    prose.addEventListener('scroll', late, true)
    prose.addEventListener('transitionend', late, true)
    void document.fonts.ready.then(redraw)
    redraw()
    return () => { o.disconnect(); editor.off('update', redraw); prose.removeEventListener('load', late, true); prose.removeEventListener('scroll', late, true); prose.removeEventListener('transitionend', late, true); cancelAnimationFrame(asked.current) }
  }, [editor])
  useLayoutEffect(redraw, [arrows, moved])

  // The words of an arrow carry its color.
  const colors = useMemo(() => Object.values(arrows).flatMap((a: Arrow) => [a.from, a.to].flatMap((e) => ('text' in e ? [`.prose [data-anchor="${CSS.escape(e.text)}"]{--arrow:${paint(a.color)}}`] : []))).join('\n'), [arrows])
  const focus = lit ?? picked
  const held = useMemo(() => { const a = focus ? (arrows[focus] as Arrow | undefined) : undefined; return a ? [a.from, a.to].flatMap((e) => ('text' in e ? [`.prose [data-anchor="${CSS.escape(e.text)}"]{background-color:color-mix(in srgb, var(--arrow) 24%, transparent)}`] : [])).join('') : '' }, [focus, arrows])

  // Resting on the words shows their arrow.
  const rest = useResting<string>((id) => live.lit.set(id))
  useEffect(() => {
    const over = (e: Event) => {
      const id = (e.target as Element).closest?.('[data-anchor]')?.getAttribute('data-anchor')
      const hit = id ? (Object.values(live.arrows.toJSON()) as Arrow[]).find((a) => [a.from, a.to].some((x) => 'text' in x && x.text === id)) : undefined
      rest.on(hit?.id ?? null)
    }
    const dom = editor.view.dom
    dom.addEventListener('pointerover', over)
    return () => dom.removeEventListener('pointerover', over)
  }, [editor])
  useEffect(() => {
    if (!picked) return
    const out = (e: PointerEvent) => { if (!(e.target as Element).closest?.('.arrows, .arrow-tools, [data-slot]')) { live.picked.set(null); live.naming.set(null) } }
    const key = (e: KeyboardEvent) => {
      if ((e.target as Element).closest?.('input, textarea')) return
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); e.stopPropagation(); removeArrow(live, picked) }
      if (e.key === 'Escape') live.picked.set(null)
    }
    addEventListener('pointerdown', out, true); addEventListener('keydown', key, true)
    return () => { removeEventListener('pointerdown', out, true); removeEventListener('keydown', key, true) }
  }, [picked])

  const one = drawn.find((d) => d.a.id === picked)
  return (
    <>
      <style>{colors}{held}</style>
      <svg className={cx('arrows', focus && drawn.some((d) => d.a.id === focus) && 'focus')} aria-hidden>
        {drawn.map((d) => {
          const color = paint(d.a.color)
          const isNew = !fresh.current.has(d.a.id)
          return (
            <g key={d.a.id} className={cx('arrow', focus === d.a.id && 'lit', isNew && live.naming.get() === d.a.id && 'new')} data-arrow={d.a.id} ref={() => { fresh.current.add(d.a.id) }}
              onPointerEnter={() => rest.on(d.a.id)} onPointerLeave={() => rest.on(null)} onClick={(e) => { e.stopPropagation(); if (!bare) { editor.commands.blur(); live.picked.set(d.a.id) } }}>
              <Line r={d.r} look={d.a} color={color} from={d.from} to={d.to} />
              <path d={d.r.d} className="hit" fill="none" stroke="transparent" strokeWidth={18} />
              {d.sign && <g className="plate"><rect {...rect(d.sign)} rx={5} fill={color} stroke="var(--page)" strokeWidth={2} />{d.sign.lines.map((l, n) => <text key={n} x={d.sign!.x + d.sign!.w / 2} y={d.sign!.y + 16.5 + n * LINE} textAnchor="middle" fontSize={13} fontWeight={600} fill="var(--on-arrow)" fontFamily="var(--font-sans)">{l}</text>)}</g>}
            </g>
          )
        })}
      </svg>
      {one && !bare && <Handles d={one} live={live} sheet={sheet} />}
      {one && !bare && <ArrowTools key={one.a.id} d={one} live={live} sheet={sheet} />}
      <Aiming editor={editor} sheet={sheet} drawn={drawn} />
    </>
  )
}

/** Dots to drag: the two ends, and the middle of a curve. */
function Handles({ d, live, sheet }: { d: Drawn; live: Live; sheet: React.RefObject<HTMLDivElement | null> }) {
  const grab = (side: Side) => (e: React.PointerEvent) => { e.preventDefault(); e.stopPropagation(); live.aim.set({ start: null, moving: { arrow: d.a.id, side }, held: true }) }
  const [, tick] = useState(0)
  function bend(e: React.PointerEvent) {
    e.preventDefault(); e.stopPropagation()
    const o = sheet.current!.getBoundingClientRect()
    const [a, b] = [d.r.tail, d.r.tip]
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
    const n = { x: -(b.y - a.y) / len, y: (b.x - a.x) / len }
    const move = (m: PointerEvent) => {
      const p = { x: m.clientX - o.left - (a.x + b.x) / 2, y: m.clientY - o.top - (a.y + b.y) / 2 }
      const pull = Math.round(p.x * n.x + p.y * n.y)
      live.setArrow(d.a.id, Math.abs(pull) < 8 ? { shape: 'straight', bend: undefined } : { shape: 'curve', bend: Math.max(-600, Math.min(600, pull)) })
      tick((x) => x + 1)
    }
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up) }
    addEventListener('pointermove', move); addEventListener('pointerup', up)
  }
  const dot = 'arrow-tools no-print absolute z-20 size-[15px] -translate-1/2 rounded-full border-[2.5px] bg-page touch-none hover:scale-125 transition-transform'
  const at = (p: { x: number; y: number }) => ({ left: p.x, top: p.y, borderColor: paint(d.a.color) })
  return <>
    <button aria-label="Move the start" className={cx(dot, 'cursor-grab')} style={at(d.r.tail)} onPointerDown={grab('from')} />
    <button aria-label="Move the point" className={cx(dot, 'cursor-grab')} style={at(d.r.tip)} onPointerDown={grab('to')} />
    <button aria-label="Bend it" title="Drag to bend" className={cx(dot, 'cursor-move !size-3')} style={at(d.r.mid)} onPointerDown={bend} />
  </>
}

function ArrowTools({ d, live, sheet }: { d: Drawn; live: Live; sheet: React.RefObject<HTMLDivElement | null> }) {
  const a = d.a
  const [label, setLabel] = useState(a.label ?? '')
  const naming = useStore(live.naming) === a.id
  const input = useRef<HTMLInputElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(420)
  useLayoutEffect(() => { setW(bar.current!.offsetWidth) }, [])
  useEffect(() => { if (naming) input.current?.focus() }, [naming])
  const save = () => { if (label.trim() !== (a.label ?? '')) live.setArrow(a.id, { label: label.trim() || undefined }) }
  const wide = sheet.current?.clientWidth ?? 800
  // Beside the point, out of the way of what it points at.
  const top = Math.max(d.r.tip.y, d.sign ? d.sign.y + d.sign.h : 0) + 18
  const left = Math.max(8, Math.min(d.r.tip.x - w / 2, wide - w - 8))
  const shape = a.shape ?? 'line'
  const heads = a.heads ?? 'end'
  return (
    <div ref={bar} className="arrow-tools bar no-print absolute z-30 max-w-[calc(100%-16px)] flex-wrap font-sans" style={{ left, top }}>
      <input ref={input} className="h-8 w-[150px] rounded-md bg-sunk px-2.5 font-medium outline-none focus:ring-2 focus:ring-ink" placeholder="Label" aria-label="Label" maxLength={80} value={label} onChange={(e) => setLabel(e.target.value)} onBlur={save} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') { save(); live.naming.set(null); live.picked.set(null) } }} />
      <span className="gap" />
      {COLORS.map((c) => <button key={c} className="tool !min-w-7 !px-0" aria-label={c} aria-pressed={(a.color ?? DEFAULT_ARROW) === c} onClick={() => live.setArrow(a.id, { color: c === DEFAULT_ARROW ? undefined : c })}><i className="size-4 rounded-full" style={{ background: paint(c) }} /></button>)}
      <span className="gap" />
      <Tool label="Along the margin" on={shape === 'line'} onClick={() => live.setArrow(a.id, { shape: undefined, bend: undefined })}><TrendingUp /></Tool>
      <Tool label="Curved" on={shape === 'curve'} onClick={() => live.setArrow(a.id, { shape: 'curve' })}><Spline /></Tool>
      <Tool label="Straight" on={shape === 'straight'} onClick={() => live.setArrow(a.id, { shape: 'straight', bend: undefined })}><Minus className="-rotate-45" /></Tool>
      <span className="gap" />
      <Tool label={heads === 'end' ? 'Point both ways' : heads === 'both' ? 'No heads' : 'Point one way'} onClick={() => live.setArrow(a.id, { heads: heads === 'end' ? 'both' : heads === 'both' ? 'none' : undefined })}>{heads === 'end' ? <MoveRight /> : heads === 'both' ? <ArrowLeftRight /> : <Minus />}</Tool>
      <Tool label="Turn around" onClick={() => live.setArrow(a.id, { from: a.to, to: a.from })}><Repeat2 /></Tool>
      <Tool label="Delete" keys="Del" onClick={() => removeArrow(live, a.id)}><Trash2 /></Tool>
    </div>
  )
}

/** Drawing one: take hold of something, then of something else. Two clicks, or one drag. */
function Aiming({ editor, sheet, drawn }: { editor: Editor; sheet: React.RefObject<HTMLDivElement | null>; drawn: Drawn[] }) {
  const live = useLive()
  const aim = useStore(live.aim)
  const [over, setOver] = useState<Grab | null>(null)
  const [point, setPoint] = useState<{ x: number; y: number } | null>(null)
  const down = useRef<{ x: number; y: number; grab: Grab | null } | null>(null)
  const now = useRef<{ aim: Aim | null; over: Grab | null }>({ aim: null, over: null })
  now.current = { aim, over }

  useEffect(() => {
    document.body.classList.toggle('aiming', !!aim)
    if (!aim) { setOver(null); setPoint(null); down.current = null; return }
    editor.view.dom.blur()
    const place = (x: number, y: number) => { const o = sheet.current!.getBoundingClientRect(); setPoint({ x: x - o.left, y: y - o.top }) }

    /** The spot under the pointer, or a box or several words when it was dragged. */
    const reach = (x: number, y: number): Grab | null => {
      const g = grabAt(editor, x, y)
      const d = down.current
      if (!d?.grab || !g || Math.hypot(x - d.x, y - d.y) < 7) return g
      if (d.grab.kind === 'spot' && g.kind === 'spot' && d.grab.pos === g.pos && spot(d.grab.at) && spot(g.at)) {
        const [a, b] = [spot(d.grab.at)!, spot(g.at)!]
        return { kind: 'spot', pos: g.pos, at: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(2, Math.abs(a[0] - b[0])), Math.max(2, Math.abs(a[1] - b[1]))].join(',') }
      }
      return d.grab.kind === 'words' && together(d.grab, g) ? stretch(editor, d.grab, g) : g
    }
    const together = (a: Grab, b: Grab) => a.kind === 'words' && b.kind === 'words' && editor.state.doc.resolve(a.from).parent === editor.state.doc.resolve(b.from).parent
    const move = (e: PointerEvent) => {
      place(e.clientX, e.clientY)
      const cur = now.current.aim
      const g = reach(e.clientX, e.clientY)
      // Dragging away from the first thing: it's the start, and this is the way to the end.
      if (cur && !cur.start && !cur.moving && down.current?.grab && g && !same(down.current.grab, g) && !boxed(down.current.grab, g) && !together(down.current.grab, g) && Math.hypot(e.clientX - down.current.x, e.clientY - down.current.y) > 7) {
        const start = down.current.grab
        down.current = null
        live.aim.set({ start, held: true })
      }
      setOver(g)
      edge(e.clientY)
    }
    const press = (e: PointerEvent) => {
      if ((e.target as Element).closest?.('.stay')) return
      if (e.button !== 0) { live.aim.set(null); return }
      e.preventDefault(); e.stopPropagation()
      down.current = { x: e.clientX, y: e.clientY, grab: grabAt(editor, e.clientX, e.clientY) }
      place(e.clientX, e.clientY)
      setOver(down.current.grab)
    }
    const lift = (e: PointerEvent) => {
      const cur = now.current.aim
      if (!cur || (e.target as Element).closest?.('.stay')) return
      e.preventDefault(); e.stopPropagation()
      const g = reach(e.clientX, e.clientY)
      down.current = null
      if (cur.held) {
        const tapped = cur.at && Math.hypot(e.clientX - cur.at.x, e.clientY - cur.at.y) < 10
        if (g && !tapped && !(cur.start && same(cur.start, g))) finish(cur, g)
        else live.aim.set(cur.moving ? null : { ...cur, held: false })
        return
      }
      if (!g) return
      if (cur.start || cur.moving) finish(cur, g)
      else live.aim.set({ start: g })
    }
    const finish = (cur: Aim, g: Grab) => {
      live.aim.set(null)
      if (cur.moving) {
        const { arrow, side } = cur.moving
        const old = live.arrows.get(arrow)
        if (!old) return
        const end = settle(live, g)
        live.setArrow(arrow, { [side]: end })
        const before = old[side]
        const used = [...live.arrows.values()].some((a) => [a.from, a.to].some((x) => 'text' in x && 'text' in before && x.text === before.text))
        if ('text' in before && !used) dropAnchor(live, before.text)
        live.picked.set(arrow)
        return
      }
      const [from, to] = [settle(live, cur.start!), settle(live, g)]
      const id = shortId()
      live.naming.set(id)
      live.change(() => live.arrows.set(id, { id, from, to }))
      live.picked.set(id)
      // The words are done with: their toolbar would only cover the new arrow.
      if (!editor.state.selection.empty) editor.commands.setTextSelection(editor.state.selection.to)
    }
    const stop = (e: Event) => { if (!(e.target as Element).closest?.('.stay')) { e.preventDefault(); e.stopPropagation() } }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); live.aim.set(null) } }
    // Near the top or bottom the page moves along.
    const box = sheet.current!.closest<HTMLElement>('#main')!
    let speed = 0
    let frame = 0
    const edge = (y: number) => { const r = box.getBoundingClientRect(); const go = now.current.aim?.held || down.current; speed = !go ? 0 : y < r.top + 60 ? -((r.top + 60 - y) / 4) : y > r.bottom - 60 ? (y - r.bottom + 60) / 4 : 0; if (speed && !frame) frame = requestAnimationFrame(roll) }
    const roll = () => { frame = 0; if (!speed) return; box.scrollTop += speed; frame = requestAnimationFrame(roll) }
    const o = { capture: true } as const
    addEventListener('pointermove', move, o); addEventListener('pointerdown', press, o); addEventListener('pointerup', lift, o)
    addEventListener('mousedown', stop, o); addEventListener('click', stop, o); addEventListener('keydown', key, o); addEventListener('contextmenu', stop, o); addEventListener('dragstart', stop, o)
    return () => {
      document.body.classList.remove('aiming')
      cancelAnimationFrame(frame); speed = 0
      removeEventListener('pointermove', move, o); removeEventListener('pointerdown', press, o); removeEventListener('pointerup', lift, o)
      // The click that ends it must not reach the page.
      setTimeout(() => { removeEventListener('mousedown', stop, o); removeEventListener('click', stop, o) }, 0)
      removeEventListener('keydown', key, o); removeEventListener('contextmenu', stop, o); removeEventListener('dragstart', stop, o)
    }
  }, [aim, editor])

  if (!aim || !sheet.current) return null
  const o = sheet.current.getBoundingClientRect()
  const targets = targetsOf(editor)
  const color = paint(aim.moving ? (live.arrows.get(aim.moving.arrow)?.color) : undefined)
  const free: Port | null = point && { kind: 'spot', ...point, frame: { x: point.x, y: point.y, w: 0, h: 0 } }
  const there = over ? grabPort(editor, over, targets, o) : null
  let [from, to]: [Outlined | null, Outlined | null] = [null, null]
  if (aim.moving) {
    const cur = drawn.find((d) => d.a.id === aim.moving!.arrow)
    if (cur) [from, to] = aim.moving.side === 'from' ? [there ?? free, cur.to] : [cur.from, there ?? free]
  } else if (aim.start) [from, to] = [grabPort(editor, aim.start, targets, o), there ?? free]
  const first = !aim.start && !aim.moving
  return (
    <>
      <svg className="arrows !z-10" aria-hidden>
        {[aim.start && from, there].map((p, n) => p?.kind === 'words' ? <g key={n} fill={color} opacity={0.2}><rect {...rect(p.first)} rx={4} />{p.last.y !== p.first.y && <rect {...rect(p.last)} rx={4} />}</g> : p?.kind === 'spot' && p.box ? <rect key={n} {...rect(p.box)} rx={6} fill={color} fillOpacity={0.1} stroke={color} strokeWidth={2} /> : null)}
        {first && there?.kind === 'spot' && !there.box && <g stroke={color} fill="none"><circle cx={there.x} cy={there.y} r={7} strokeWidth={6} stroke="var(--page)" /><circle cx={there.x} cy={there.y} r={7} strokeWidth={2.5} /></g>}
        {from && to && <Line r={route(from, to, aim.moving ? live.arrows.get(aim.moving.arrow) ?? {} : {}, sheetRect(sheet.current))} look={{}} color={color} from={from} to={to} />}
      </svg>
      <div className="stay bar no-print fixed bottom-5 left-1/2 z-50 -translate-x-1/2 md:left-[calc(50%+136px)] !gap-3 !pl-4 font-sans font-medium" role="status">
        {first ? 'Click words or a spot in a picture' : 'Now click where it should point'}
        <button className="tool" onClick={() => live.aim.set(null)}>Cancel<span className="key">Esc</span></button>
      </div>
    </>
  )
}
const spot = (at?: string) => { const n = at?.split(',').map(Number); return n && n.length >= 2 && n.every(Number.isFinite) ? n : null }
const same = (a: Grab, b: Grab) => (a.kind === 'words' && b.kind === 'words' ? a.from === b.from : a.kind === 'spot' && b.kind === 'spot' && a.pos === b.pos && a.at === b.at)
const boxed = (a: Grab, b: Grab) => a.kind === 'spot' && b.kind === 'spot' && a.pos === b.pos && !!spot(a.at) && !!spot(b.at)

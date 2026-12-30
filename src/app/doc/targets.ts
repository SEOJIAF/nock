/** Finding things on the page: from a name to where it is, and from the pointer to what is under it. */
import { slugify, shortId } from '@shared/id'
import { boxNames } from '@shared/spots'
import { isTarget, type End } from '@shared/types'
import type { Editor } from '@tiptap/core'
import type { Node } from '@tiptap/pm/model'
import type { Grab, Live } from './live'
import type { Port, Rect } from './route'

const BASE: Record<string, string> = { image: 'picture', chart: 'chart', diagram: 'diagram', embed: 'embed', table: 'table', codeBlock: 'code' }
/** A name nobody in this document has yet, made from words that say what the thing is. */
export function freshName(doc: Node, type: string, words = ''): string {
  const used = new Set<string>()
  doc.descendants((n) => { if (isTarget(n.type.name) && n.attrs.id) used.add(n.attrs.id); return !n.isTextblock })
  const dull = /^(image|img|screenshot|screen-shot|picture|photo|untitled|pasted|clipboard|unnamed|dsc|download)?[-\d]*$/
  const said = slugify(words.replace(/\.\w{2,5}$/, ''), 24)
  const base = said && !dull.test(said) && /^[a-z]/.test(said) ? said : BASE[type] ?? type
  if (!used.has(base)) return base
  for (let n = 2; ; n++) if (!used.has(`${base}-${n}`)) return `${base}-${n}`
}

export interface Target { pos: number; node: Node; frame: HTMLElement }
export function targetsOf(editor: Editor): Target[] {
  const out: Target[] = []
  editor.state.doc.descendants((node, pos) => {
    if (isTarget(node.type.name)) {
      const dom = editor.view.nodeDOM(pos) as HTMLElement | null
      const frame = dom && (dom.querySelector<HTMLElement>('[data-target]') ?? dom.querySelector<HTMLElement>('table') ?? (dom.matches('pre, table') ? dom : dom.querySelector<HTMLElement>('pre') ?? dom))
      if (frame) out.push({ pos, node, frame })
    }
    return !node.isTextblock && !node.isAtom
  })
  return out
}

/** Lines of words, one box each, from however many pieces they are in. */
export function linesOf(rects: Iterable<DOMRect>, o: DOMRect): Rect[] {
  const lines: Rect[] = []
  for (const r of rects) {
    if (r.width < 0.5 || r.height < 1) continue
    const b = { x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height }
    const line = lines.find((l) => Math.min(l.y + l.h, b.y + b.h) - Math.max(l.y, b.y) > Math.min(l.h, b.h) * 0.5)
    if (!line) { lines.push(b); continue }
    const [x, y] = [Math.min(line.x, b.x), Math.min(line.y, b.y)]
    line.w = Math.max(line.x + line.w, b.x + b.w) - x; line.h = Math.max(line.y + line.h, b.y + b.h) - y; line.x = x; line.y = y
  }
  return lines.sort((a, b) => a.y - b.y)
}
export function rangeRects(editor: Editor, from: number, to: number): DOMRect[] {
  const range = document.createRange()
  const [a, b] = [editor.view.domAtPos(from, 1), editor.view.domAtPos(to, -1)]
  range.setStart(a.node, a.offset)
  range.setEnd(b.node, b.offset)
  return [...range.getClientRects()]
}
const box = (el: Element, o: DOMRect): Rect => { const r = el.getBoundingClientRect(); return { x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height } }
const columnOf = (el: Element | null, prose: Element) => el?.closest('[data-column], .callout') ?? prose

export function wordsPort(rects: Iterable<DOMRect>, el: Element | null, prose: Element, o: DOMRect): Port | null {
  const lines = linesOf(rects, o)
  return lines.length ? { kind: 'words', first: lines[0], last: lines[lines.length - 1], column: box(columnOf(el, prose), o) } : null
}
const cellAt = (frame: HTMLElement, name: string): HTMLElement | null => {
  const m = /^([A-Z])(\d+)$/i.exec(name)
  return m ? ((frame.querySelectorAll('tr')[Number(m[2]) - 1]?.children[m[1].toUpperCase().charCodeAt(0) - 65] as HTMLElement) ?? null) : null
}
export function spotPort(t: Target, at: string | undefined, o: DOMRect): (Port & { kind: 'spot'; outline?: boolean }) | null {
  const F = box(t.frame, o)
  if (F.w < 2 || F.h < 2) return null
  const whole = { kind: 'spot' as const, x: F.x + F.w / 2, y: F.y + F.h / 2, box: F, frame: F }
  if (!at) return whole
  const n = at.split(',').map(Number)
  if (n.length >= 2 && n.every(Number.isFinite)) {
    if (n.length === 2) return { kind: 'spot', x: F.x + (F.w * n[0]) / 100, y: F.y + (F.h * n[1]) / 100, frame: F }
    const b = { x: F.x + (F.w * n[0]) / 100, y: F.y + (F.h * n[1]) / 100, w: (F.w * n[2]) / 100, h: (F.h * (n[3] ?? n[2])) / 100 }
    return { kind: 'spot', x: b.x + b.w / 2, y: b.y + b.h / 2, box: b, frame: F, outline: true }
  }
  // In a diagram a box goes by what it says or by its short name in the text.
  const key = (t.node.type.name === 'diagram' && boxNames(t.node.attrs.code).get(at) || at).toLowerCase()
  const el = t.node.type.name === 'table' ? cellAt(t.frame, at) : [...t.frame.querySelectorAll<HTMLElement>('[data-key]')].filter((e) => e.dataset.key!.toLowerCase() === key || e.dataset.name?.toLowerCase() === key).sort((a, b) => Number(b.tagName === 'circle') - Number(a.tagName === 'circle'))[0]
  if (!el) return whole
  const b = box(el, o)
  // A slice's or a line's middle, not the box around it.
  const mark = el as unknown as SVGPathElement
  if (el.tagName === 'path' && t.node.attrs.kind === 'donut') { const p = mark.getPointAtLength(mark.getTotalLength() * 0.25); const m = mark.getScreenCTM()!; const q = new DOMPoint(p.x, p.y).matrixTransform(m); return { kind: 'spot', x: q.x - o.left, y: q.y - o.top, frame: F } }
  if (el.tagName === 'path' && t.node.attrs.kind !== 'bar') return { kind: 'spot', x: b.x + b.w - 3, y: b.y + (b.h > 30 ? 4 : b.h / 2), frame: F }
  return { kind: 'spot', x: b.x + b.w / 2, y: b.y + b.h / 2, box: b, frame: F, outline: t.node.type.name === 'table' }
}

/** What there is to see inside a block, so that lines and labels can keep off it. */
export function thingsIn(t: Target, o: DOMRect): (Rect & { bar?: boolean })[] {
  const F = t.frame
  const kind = t.node.type.name
  const words = (el: Element) => { const r = document.createRange(); r.selectNodeContents(el); const q = r.getBoundingClientRect(); return { x: q.left - o.left, y: q.top - o.top, w: q.width, h: q.height } }
  const out: (Rect & { bar?: boolean })[] = []
  if (kind === 'image') {
    const c = F.closest('figure')?.querySelector<HTMLTextAreaElement>('.caption')
    if (c?.value) { const r = box(c, o); const w = Math.min(r.w, c.value.length * 7.2); out.push({ x: r.x + (r.w - w) / 2, y: r.y, w, h: r.h }) }
  } else if (kind === 'chart') {
    // A line's box would be the whole plot, so only its points count.
    const lines = t.node.attrs.kind === 'bar' ? '' : ':not(path)'
    for (const el of F.querySelectorAll(`[data-key]:not(g)${lines}, svg text, li`)) out.push({ ...box(el, o), bar: !!el.getAttribute('data-key') })
    for (const el of F.children) if (!el.querySelector('svg')) out.push(words(el))
    for (const el of F.querySelectorAll('.legend')) out.push(words(el))
  } else if (kind === 'diagram') for (const el of F.querySelectorAll('[data-key], .edgeLabel')) out.push(box(el, o))
  else if (kind === 'table') { const cells = F.querySelectorAll('td, th'); if (cells.length < 150) for (const el of cells) if (el.textContent) out.push(words(el)) }
  return out.filter((r) => r.w > 1 && r.h > 1).slice(0, 200)
}

/** Where an arrow's end is now, or null when what it held is gone. */
export function portOf(editor: Editor, end: End, targets: Target[], o: DOMRect): Port | null {
  if ('text' in end) {
    const els = editor.view.dom.querySelectorAll(`[data-anchor="${CSS.escape(end.text)}"]`)
    return els.length ? wordsPort([...els].flatMap((e) => [...e.getClientRects()]), els[0], editor.view.dom, o) : null
  }
  const t = targets.find((x) => x.node.attrs.id === end.block)
  return t ? spotPort(t, end.at, o) : null
}
export function grabPort(editor: Editor, g: Grab, targets: Target[], o: DOMRect): Port | null {
  if (g.kind === 'spot') { const t = targets.find((x) => x.pos === g.pos); return t ? spotPort(t, g.at, o) : null }
  const at = editor.view.domAtPos(g.from).node
  return wordsPort(rangeRects(editor, g.from, g.to), at instanceof Element ? at : at.parentElement, editor.view.dom, o)
}

const round = (n: number) => Math.round(Math.min(100, Math.max(0, n)))
const LETTER = /[^\s]/
/** What the pointer could take hold of here. */
export function grabAt(editor: Editor, x: number, y: number): Grab | null {
  const under = document.elementsFromPoint(x, y).find((e) => editor.view.dom.contains(e))
  if (!under) return null
  const t = targetsOf(editor).find((t) => t.frame.contains(under))
  if (t && t.node.type.name !== 'table') {
    const key = under.closest<HTMLElement>('[data-key]')
    if (key && t.frame.contains(key)) return { kind: 'spot', pos: t.pos, at: key.dataset.name ?? key.dataset.key }
    // A chart covers its marks with a wide area for the pointer: look under it.
    const mark = document.elementsFromPoint(x, y).map((e) => e.closest<HTMLElement>('[data-key]')).find((e) => e && t.frame.contains(e) && !e.querySelector('.reach'))
    if (mark) return { kind: 'spot', pos: t.pos, at: mark.dataset.name ?? mark.dataset.key }
    const r = t.frame.getBoundingClientRect()
    return { kind: 'spot', pos: t.pos, at: `${round(((x - r.left) / r.width) * 100)},${round(((y - r.top) / r.height) * 100)}` }
  }
  const words = wordAt(editor, x, y)
  if (words) return words
  const cell = under.closest('td, th')
  if (t && cell) return { kind: 'spot', pos: t.pos, at: `${String.fromCharCode(65 + [...cell.parentElement!.children].indexOf(cell))}${[...t.frame.querySelectorAll('tr')].indexOf(cell.parentElement as HTMLTableRowElement) + 1}` }
  return null
}
export function wordAt(editor: Editor, x: number, y: number): (Grab & { kind: 'words' }) | null {
  const hit = editor.view.posAtCoords({ left: x, top: y })
  if (!hit) return null
  const $p = editor.state.doc.resolve(hit.pos)
  if (!$p.parent.isTextblock || $p.parent.type.spec.code || !$p.parent.content.size) return null
  // Words that already hold an arrow go together.
  const held = [$p.nodeAfter, $p.nodeBefore].map((n) => n?.marks.find((m) => m.type.name === 'anchor')).find(Boolean)
  if (held) {
    let [from, to] = [-1, -1]
    $p.parent.forEach((n, at) => { if (n.marks.some((m) => m.eq(held))) { if (from < 0) from = $p.start() + at; to = $p.start() + at + n.nodeSize } })
    if (from >= 0) return { kind: 'words', from, to, id: held.attrs.id }
  }
  const text = $p.parent.textBetween(0, $p.parent.content.size, undefined, '\uFFFC')
  let [a, b] = [$p.parentOffset, $p.parentOffset]
  while (a > 0 && LETTER.test(text[a - 1])) a--
  while (b < text.length && LETTER.test(text[b])) b++
  while (a < b && /[^\p{L}\p{N}\uFFFC]/u.test(text[a])) a++
  while (b > a && /[^\p{L}\p{N}%€$\uFFFC]/u.test(text[b - 1])) b--
  if (a >= b) return null
  const [from, to] = [$p.start() + a, $p.start() + b]
  const near = rangeRects(editor, from, to).some((r) => x > r.left - 14 && x < r.right + 14 && y > r.top - 6 && y < r.bottom + 6)
  return near ? { kind: 'words', from, to } : null
}
/** One word to another: everything between, when they're in the same paragraph. */
export function stretch(editor: Editor, a: Grab & { kind: 'words' }, b: Grab): Grab {
  if (b.kind !== 'words') return a
  const [p, q] = [editor.state.doc.resolve(a.from), editor.state.doc.resolve(b.from)]
  return p.parent === q.parent ? { kind: 'words', from: Math.min(a.from, b.from), to: Math.max(a.to, b.to) } : a
}

/** Turns what was grabbed into the end of an arrow, giving words and blocks a name if they have none. */
export function settle(live: Live, g: Grab): End {
  const editor = live.editor!
  const { state, view } = editor
  if (g.kind === 'words') {
    if (g.id) return { text: g.id }
    const id = shortId()
    view.dispatch(state.tr.addMark(g.from, g.to, state.schema.marks.anchor.create({ id })))
    return { text: id }
  }
  const node = state.doc.nodeAt(g.pos)!
  let id = node.attrs.id as string | null
  if (!id) {
    id = freshName(state.doc, node.type.name, node.attrs.title || node.attrs.alt || '')
    view.dispatch(state.tr.setNodeAttribute(g.pos, 'id', id))
  }
  return { block: id, ...(g.at && { at: g.at }) }
}
export function dropAnchor(live: Live, id: string) {
  const { state, view } = live.editor!
  const tr = state.tr
  state.doc.descendants((n, pos) => { const m = n.marks.find((x) => x.type.name === 'anchor' && x.attrs.id === id); if (m) tr.removeMark(pos, pos + n.nodeSize, m) })
  if (tr.docChanged) view.dispatch(tr)
}
export function removeArrow(live: Live, id: string) {
  const a = live.arrows.get(id)
  if (!a) return
  live.picked.set(null); live.naming.set(null)
  live.change(() => live.arrows.delete(id))
  const used = new Set([...live.arrows.values()].flatMap((x) => [x.from, x.to]).map((e) => ('text' in e ? e.text : '')))
  for (const e of [a.from, a.to]) if ('text' in e && !used.has(e.text)) dropAnchor(live, e.text)
}

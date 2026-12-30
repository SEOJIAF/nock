/** Puts edited Markdown back into a live document, touching only the blocks that changed. */
import { diffArrays } from 'diff'
import { shortId } from './id'
import { readDoc, walk } from './markdown/read'
import { endText, writeBlock, writeDoc } from './markdown/write'
import { isTarget, type Arrow, type DocData, type End, type Json } from './types'

type Titles = (id: string) => string | undefined
export interface Merged { next: DocData; problems: string[]; changed: number }

const anchors = (nodes: Json[]) => {
  const out: string[] = []
  walk(nodes, (n) => n.marks?.forEach((m) => { if (m.type === 'anchor' && out[out.length - 1] !== m.attrs!.id) out.push(m.attrs!.id) }))
  return out
}
export const quoteOf = (doc: Json | Json[], anchor: string) => {
  let text = ''
  walk(Array.isArray(doc) ? doc : [doc], (n) => { if (n.marks?.some((m) => (m.type === 'anchor' || m.type === 'note') && m.attrs!.id === anchor)) text += n.text ?? '' })
  return text
}
const ends = (a: Arrow) => `${endText(a.from)} > ${endText(a.to)}`
const swap = (end: End, map: Map<string, string>): End => ('text' in end && map.has(end.text) ? { text: map.get(end.text)! } : end)

export function applyMarkdown(cur: DocData, source: string, options: { origin?: string; titles?: Titles } = {}): Merged {
  const read = readDoc(source, { origin: options.origin })
  const old = cur.doc.content ?? []
  const fresh = Object.fromEntries(read.arrows.map((a) => [a.id, a]))
  const was = old.map((n, i) => writeBlock(n, cur.arrows, old[i - 1], options.titles))
  const now = read.content.map((n, i) => writeBlock(n, fresh, read.content[i - 1]))

  const content: Json[] = []
  const map = new Map<string, string>()
  let [i, j, changed, gone] = [0, 0, 0, 0]
  for (const part of diffArrays(was, now)) {
    if (part.removed) { i += part.count; gone = part.count; changed += part.count; continue }
    if (part.added) { content.push(...read.content.slice(j, j + part.count)); j += part.count; changed += Math.max(0, part.count - gone); gone = 0; continue }
    gone = 0
    for (let k = 0; k < part.count; k++, i++, j++) {
      const [mine, theirs] = [arrowed([old[i]], cur.arrows), anchors([read.content[j]])]
      theirs.forEach((id, n) => { if (mine[n]) map.set(id, mine[n]) })
      content.push(old[i])
    }
  }

  // An arrow that only moved or changed its words stays the same arrow.
  const left = new Map(Object.values(cur.arrows).map((a) => [a.id, a]))
  const kept = new Set(map.values())
  const arrows: Record<string, Arrow> = {}
  const later: Arrow[] = []
  for (const a of read.arrows) {
    const moved = { ...a, from: swap(a.from, map), to: swap(a.to, map) }
    const twin = [...left.values()].find((x) => ends(x) === ends(moved))
    if (twin) { left.delete(twin.id); arrows[twin.id] = { ...moved, id: twin.id } } else later.push(moved)
  }
  for (const a of later) {
    const [words, spot] = 'text' in a.from ? [a.from.text, a.to] : 'text' in a.to ? [a.to.text, a.from] : [null, null]
    const said = words && quoteOf(read.content, words)
    const near = words && [...left.values()].filter((x) => {
      const own = 'text' in x.from ? x.from.text : 'text' in x.to ? x.to.text : null
      return own && !kept.has(own) && endText('text' in x.from ? x.to : x.from) === endText(spot!)
    }).sort((x, y) => Number(quoteOf(old, wordsOf(y)!) === said) - Number(quoteOf(old, wordsOf(x)!) === said))[0]
    if (near && words) {
      left.delete(near.id)
      map.set(words, wordsOf(near)!)
      arrows[near.id] = { ...a, id: near.id, from: swap(a.from, map), to: swap(a.to, map) }
    } else arrows[a.id] = a
  }

  const sizes = new Map<string, Json>()
  walk(old, (n) => { if (n.type === 'image') sizes.set(n.attrs!.src, n) })
  const out = content.map((n) => (old.includes(n) ? n : structuredClone(n)))
  walk(out.filter((n) => !old.includes(n)), (n) => {
    n.marks = n.marks?.map((m) => (m.type === 'anchor' && map.has(m.attrs!.id) ? { ...m, attrs: { id: map.get(m.attrs!.id) } } : m)).filter((m) => m.type !== 'note' || cur.notes[m.attrs!.id])
    if (!n.marks?.length) delete n.marks
    const known = n.type === 'image' && sizes.get(n.attrs!.src)
    if (known) Object.assign(n.attrs!, { nw: known.attrs!.nw, nh: known.attrs!.nh })
  })

  return {
    next: { meta: { ...cur.meta, ...read.meta }, doc: { type: 'doc', content: out.length ? out : [{ type: 'paragraph' }] }, arrows, notes: cur.notes },
    problems: read.problems,
    changed,
  }
}

const wordsOf = (a: Arrow) => ('text' in a.from ? a.from.text : 'text' in a.to ? a.to.text : null)
/** Anchors the written form shows: ones no arrow uses are left out of it. */
function arrowed(nodes: Json[], arrows: Record<string, Arrow>) {
  const used = new Set(Object.values(arrows).flatMap((a) => [a.from, a.to]).flatMap((e) => ('text' in e ? [e.text] : [])))
  return anchors(nodes).filter((id) => used.has(id))
}

export interface Edit { old: string; new: string; all?: boolean }
export class EditError extends Error {}

/** Exact replacements in the written document. Each `old` must be there once. */
export function replaceText(source: string, edits: Edit[]): string {
  let text = source
  edits.forEach((e, n) => {
    const name = edits.length > 1 ? `Edit ${n + 1}: ` : ''
    if (!e.old) throw new EditError(`${name}"old" is empty. To add text, use a neighbouring line as "old" and repeat it in "new".`)
    const count = text.split(e.old).length - 1
    if (!count) {
      const words = new Set(e.old.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
      const near = text.split('\n').map((l) => ({ l, s: (l.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => words.has(w)).length })).sort((a, b) => b.s - a.s)[0]
      throw new EditError(`${name}that text isn't in the document.${near?.s ? ` The closest line is: ${near.l}` : ''} Read it again: someone may have changed it.`)
    }
    if (count > 1 && !e.all) throw new EditError(`${name}that text is there ${count} times. Include more around it, or set "all" to change every one.`)
    text = text.split(e.old).join(e.new)
  })
  return text
}

/** Puts a mark on words found by what they say. */
export function markWords(doc: Json, quote: string, mark: { type: 'anchor' | 'note'; id: string }, nth?: number): Json {
  const wanted = quote.replace(/\s+/g, ' ').trim()
  const next = structuredClone(doc)
  const hits: { node: Json; at: number }[] = []
  walk([next], (n) => {
    if (!n.content?.some((c) => c.type === 'text')) return
    const text = n.content.map((c) => c.text ?? '\uFFFC').join('')
    for (let at = text.indexOf(wanted); at >= 0; at = text.indexOf(wanted, at + 1)) hits.push({ node: n, at })
  })
  if (!wanted || !hits.length) throw new EditError(`"${quote}" isn't in the document, or is split over two paragraphs. Quote the words exactly, without Markdown signs.`)
  if (hits.length > 1 && !nth) throw new EditError(`"${quote}" is there ${hits.length} times. Quote more words, or say which one with "nth" (1 to ${hits.length}).`)
  const hit = hits[(nth ?? 1) - 1]
  if (!hit) throw new EditError(`"${quote}" is there only ${hits.length} times.`)
  let pos = 0
  hit.node.content = hit.node.content!.flatMap((c) => {
    const text = c.text ?? '\uFFFC'
    const [from, to] = [Math.max(0, hit.at - pos), Math.min(text.length, hit.at + wanted.length - pos)]
    pos += text.length
    if (c.type !== 'text' || from >= to) return [c]
    const cut = (a: number, b: number, on = false): Json[] => (a < b ? [{ ...c, text: text.slice(a, b), ...(on && { marks: [...(c.marks ?? []), { type: mark.type, attrs: { id: mark.id } }] }) }] : [])
    return [...cut(0, from), ...cut(from, to, true), ...cut(to, text.length)]
  })
  return next
}

export interface ArrowAsk { from: string; to: string; label?: string; color?: string; shape?: string; heads?: string; nth?: number }

/** Draws an arrow between two things named the way agents name them: a block's spot, or quoted words. */
export function addArrow(cur: DocData, ask: ArrowAsk): { next: DocData; arrow: Arrow } {
  const names = new Set<string>()
  walk([cur.doc], (n) => { if (isTarget(n.type) && n.attrs?.id) names.add(n.attrs.id) })
  let doc = cur.doc
  const settle = (text: string): End => {
    const m = /^#?([\w-]+)(?:@(.+))?$/.exec(text.trim())
    if (m && names.has(m[1])) return { block: m[1], ...(m[2] && { at: m[2] }) }
    if (m?.[2]) throw new EditError(`Nothing here is called "${m[1]}". Names you can point at: ${[...names].join(', ') || 'none yet'}.`)
    const id = shortId()
    doc = markWords(doc, text.trim().replace(/^["“](.*)["”]$/, '$1'), { type: 'anchor', id }, ask.nth)
    return { text: id }
  }
  const [from, to] = [settle(ask.from), settle(ask.to)]
  const arrow: Arrow = {
    id: shortId(), from, to, ...(ask.label && { label: ask.label }), ...(ask.color && { color: ask.color }),
    ...((ask.shape === 'curve' || ask.shape === 'straight') && { shape: ask.shape }), ...((ask.heads === 'both' || ask.heads === 'none') && { heads: ask.heads }),
  }
  return { next: { ...cur, doc, arrows: { ...cur.arrows, [arrow.id]: arrow } }, arrow }
}

/** Drops what points at nothing: arrows that lost an end, and marks no arrow or note uses any more. */
export function prune(data: DocData): DocData {
  const has = new Set<string>()
  walk([data.doc], (n) => { if (isTarget(n.type) && n.attrs?.id) has.add(`#${n.attrs.id}`); n.marks?.forEach((m) => { if (m.type === 'anchor') has.add(m.attrs!.id) }) })
  const there = (e: End) => has.has('text' in e ? e.text : `#${e.block}`)
  const arrows = Object.fromEntries(Object.entries(data.arrows).filter(([, a]) => there(a.from) && there(a.to)))
  const used = new Set(Object.values(arrows).flatMap((a) => [a.from, a.to]).flatMap((e) => ('text' in e ? [e.text] : [])))
  const clean = (n: Json): Json => {
    if (!n.content) return n
    const content: Json[] = []
    for (const c of n.content.map(clean)) {
      const marks = c.marks?.filter((m) => (m.type === 'anchor' ? used.has(m.attrs!.id) : m.type !== 'note' || m.attrs!.id in data.notes))
      const next = c.marks ? { ...c, marks: marks!.length ? marks : undefined } : c
      if (!next.marks) delete next.marks
      const last = content[content.length - 1]
      if (next.type === 'text' && last?.type === 'text' && JSON.stringify(last.marks ?? []) === JSON.stringify(next.marks ?? [])) content[content.length - 1] = { ...last, text: last.text! + next.text! }
      else content.push(next)
    }
    return { ...n, content }
  }
  return { ...data, doc: clean(data.doc), arrows }
}

/** Every block's words, for search and for counting what is still open. */
export function summary(data: DocData) {
  const items: { kind: 'question' | 'todo' | 'note'; text: string; agent?: boolean }[] = []
  const links = new Set<string>()
  const words = (n: Json): string => n.text ?? (n.type === 'page' ? n.attrs!.label : (n.content ?? []).map(words).join(n.content?.[0]?.type === 'text' ? '' : ' '))
  walk([data.doc], (n) => {
    if (n.type === 'callout' && n.attrs?.kind === 'question') items.push({ kind: 'question', text: words(n).trim() })
    if (n.type === 'taskItem' && !n.attrs?.checked) { const t = words(n.content?.[0] ?? n).trim(); if (t) items.push({ kind: 'todo', text: t }) }
    if (n.type === 'page') links.add(n.attrs!.id)
    n.marks?.forEach((m) => { const d = m.type === 'link' && /^\/d\/([^?#]+)/.exec(m.attrs?.href ?? ''); if (d) links.add(d[1].split('-').pop()!) })
  })
  for (const note of Object.values(data.notes)) if (!note.done) items.push({ kind: 'note', text: note.text, agent: note.agent })
  return { items, links: [...links] }
}

export const emptyDoc = (title = ''): DocData => ({ meta: { title }, doc: { type: 'doc', content: [{ type: 'paragraph' }] }, arrows: {}, notes: {} })
export { writeDoc }

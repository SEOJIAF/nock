/** Markdown back into a document. Takes what agents and people really write, and says what it couldn't use. */
import { spotNames } from '../spots'
import MarkdownIt from 'markdown-it'
import { num, readAttrs, str, type Attrs } from '../attrs'
import { docId, shortId, slugify } from '../id'
import { CALLOUTS, CHARTS, COLORS, FONTS, HIGHLIGHTS, isTarget, SIZES, STATUSES, type Arrow, type End, type Json, type Mark, type Meta, type Status } from '../types'


type Token = ReturnType<InstanceType<typeof MarkdownIt>['parse']>[number]

const md = new MarkdownIt({ html: false, linkify: true, breaks: false })
md.linkify.set({ fuzzyLink: false, fuzzyEmail: false })
md.disable(['lheading', 'reference', 'html_block', 'html_inline', 'code'])
md.core.ruler.disable('text_join') // so an escaped brace can still be told from a real one
md.validateLink = (url: string) => !/^\s*(javascript|vbscript|data(?!:image\/(png|jpe?g|gif|webp);)):?/i.test(url)

/** `[words]{color=red}` */
md.inline.ruler.before('link', 'span', (state, silent) => {
  if (state.src[state.pos] !== '[') return false
  const end = state.md.helpers.parseLinkLabel(state, state.pos, false)
  if (end < 0 || state.src[end + 1] !== '{') return false
  const found = readAttrs(state.src, end + 1)
  if (!found || found.end > state.posMax) return false
  if (!silent) {
    const [start, max] = [state.pos + 1, state.posMax]
    state.push('span_open', 'span', 1).meta = found.attrs
    state.pos = start
    state.posMax = end
    state.md.inline.tokenize(state)
    state.push('span_close', 'span', -1)
    state.posMax = max
  }
  state.pos = found.end
  return true
})

/** Braces right after a link or a picture. */
md.inline.ruler.before('span', 'attrs', (state, silent) => {
  if (silent || state.src[state.pos] !== '{' || state.pending) return false
  const last = state.tokens[state.tokens.length - 1]
  if (last?.type !== 'link_close' && last?.type !== 'image') return false
  const found = readAttrs(state.src, state.pos)
  if (!found) return false
  state.push('attrs', '', 0).meta = found.attrs
  state.pos = found.end
  return true
})

const TAGS: Record<string, string> = { u: 'underline', sub: 'subscript', sup: 'superscript', mark: 'highlight' }
md.inline.ruler.before('autolink', 'tags', (state, silent) => {
  if (state.src[state.pos] !== '<') return false
  const rest = state.src.slice(state.pos, state.posMax)
  const br = /^<br\s*\/?>/i.exec(rest)
  if (br) {
    if (!silent) state.push('hardbreak', 'br', 0)
    state.pos += br[0].length
    return true
  }
  const m = /^<(u|sub|sup|mark)>([\s\S]*?)<\/\1>/i.exec(rest)
  if (!m) return false
  if (!silent) nested(state, TAGS[m[1].toLowerCase()], state.pos + m[1].length + 2, m[2].length)
  state.pos += silent ? m[0].length : m[1].length + 3
  return true
})

/** `==marked==` */
md.inline.ruler.before('emphasis', 'marked', (state, silent) => {
  if (!state.src.startsWith('==', state.pos)) return false
  const from = state.pos + 2
  const to = state.src.indexOf('==', from)
  if (to <= from || to >= state.posMax || /\s/.test(state.src[from]) || /\s/.test(state.src[to - 1])) return false
  if (!silent) nested(state, 'highlight', from, to - from)
  state.pos = to + 2
  return true
})
function nested(state: any, name: string, start: number, length: number) {
  const max = state.posMax
  state.push('mark_open', '', 1).content = name
  state.pos = start
  state.posMax = start + length
  state.md.inline.tokenize(state)
  state.push('mark_close', '', -1)
  state.posMax = max
}

/** `:::columns`, `:::column 40`, `:::toggle Title`, each closed by `:::` on its own line. */
md.block.ruler.before('fence', 'container', (state, startLine, endLine, silent) => {
  const line = (n: number) => state.src.slice(state.bMarks[n] + state.tShift[n], state.eMarks[n]).trimEnd()
  const open = /^:::\s*([a-z]+)(?:\s+(.*))?$/.exec(line(startLine))
  if (!open || state.sCount[startLine] - state.blkIndent >= 4) return false
  if (silent) return true
  let depth = 1
  let code = ''
  let end = startLine + 1
  for (; end < endLine; end++) {
    const text = line(end)
    const fence = /^(`{3,}|~{3,})/.exec(text)?.[1]
    if (code) { if (fence && fence.startsWith(code) && text === fence) code = ''; continue }
    if (fence) { code = fence; continue }
    if (/^:::\s*[a-z]+/.test(text)) depth++
    else if (text === ':::' && --depth === 0) break
  }
  const token = state.push('container_open', '', 1)
  token.meta = { name: open[1], arg: open[2] ?? '' }
  token.block = true
  const { parentType, lineMax } = state
  state.parentType = 'blockquote'
  state.lineMax = end
  state.md.block.tokenize(state, startLine + 1, end)
  state.push('container_close', '', -1).block = true
  state.parentType = parentType
  state.lineMax = lineMax
  state.line = Math.min(end + 1, endLine)
  return true
}, { alt: ['paragraph', 'blockquote', 'list'] })

/** `::arrow a -> b`, `::embed https://…`, `::file [Name](/f/…)` */
md.block.ruler.before('fence', 'leaf', (state, startLine, _end, silent) => {
  const text = state.src.slice(state.bMarks[startLine] + state.tShift[startLine], state.eMarks[startLine]).trim()
  const m = /^::(arrow|embed|file)\s+(.+)$/.exec(text)
  if (!m) return false
  if (silent) return true
  const token = state.push('leaf', '', 0)
  token.meta = { name: m[1], rest: m[2] }
  state.line = startLine + 1
  return true
}, { alt: ['paragraph', 'blockquote', 'list'] })

export interface Read {
  meta: Partial<Meta>
  content: Json[]
  arrows: Arrow[]
  /** What was written but couldn't be used, in words an agent can act on. */
  problems: string[]
}
/** An address inside this company, short: https://nock.example/acme/d/plan-x7 and /acme/d/plan-x7 both become /d/plan-x7. */
function own(url: string, at = '') {
  const [, host = '', home = ''] = /^(https?:\/\/[^/]+)?(\/[^/]+)?/.exec(at) ?? []
  if (host && url.startsWith(host) && /^([/?#]|$)/.test(url.slice(host.length))) url = url.slice(host.length) || '/'
  return home && /^\/[df]\//.test(url.slice(home.length)) && url.startsWith(home) ? url.slice(home.length) : url
}
interface Ctx { arrows: Arrow[]; problems: string[]; origin?: string; shift: number }

const SPOT = /^\d+(\.\d+)?,\d+(\.\d+)?(,\d+(\.\d+)?,\d+(\.\d+)?)?$/
export const isSpot = (at: string) => SPOT.test(at)

export function readEnd(text: string): End | null {
  const m = /^([\w-]+)(?:@(.+))?$/.exec(text.trim())
  return m ? { block: m[1], ...(m[2] && { at: m[2].trim() }) } : null
}

const color = (v: string | undefined, names: readonly string[], ctx: Ctx) => {
  if (!v) return null
  if (names.includes(v) || /^#[0-9a-f]{3,8}$/i.test(v)) return v
  ctx.problems.push(`"${v}" isn't a color here. Use ${names.join(', ')} or a hex like #0a7.`)
  return null
}

function arrowLook(attrs: Attrs, label: string | undefined, ctx: Ctx): Partial<Arrow> {
  const shape = str(attrs.shape)
  const heads = str(attrs.heads)
  const tint = color(str(attrs.color), COLORS, ctx)
  return {
    ...(label && { label }), ...(tint && { color: tint }), ...(num(attrs.bend) && { bend: num(attrs.bend) }),
    ...((shape === 'curve' || shape === 'straight') && { shape }), ...((heads === 'both' || heads === 'none') && { heads }),
  }
}

/** Addresses of our own become short again, and never keep the key someone opened them with. */
function local(href: string, ctx: Ctx): string {
  let url = href
  url = own(url, ctx.origin)
  if (/^\/(f|d)\//.test(url)) url = url.replace(/([?&])(key|password|grid)(=[^&#]*)?(?=&|#|$)/g, '').replace(/^([^?]*)&/, '$1?')
  return url
}

/** Escaped braces and brackets travel as these until everything that reads braces is done. */
const ESCAPED: Record<string, string> = { '{': '\uE000', '[': '\uE001' }
const unescape = (nodes: Json[]) => { walk(nodes, (n) => { if (n.text) n.text = n.text.replace(/\uE000/g, '{').replace(/\uE001/g, '[') }); return nodes }

const STYLE = ['color', 'bg', 'size', 'font'] as const
function spanMarks(attrs: Attrs, ctx: Ctx): Mark[] {
  const marks: Mark[] = []
  const style = {
    color: color(str(attrs.color), COLORS, ctx), bg: color(str(attrs.bg), HIGHLIGHTS, ctx),
    size: (SIZES as readonly string[]).includes(str(attrs.size) ?? '') ? str(attrs.size)! : null,
    font: (FONTS as readonly string[]).includes(str(attrs.font) ?? '') ? str(attrs.font)! : null,
  }
  if (STYLE.some((k) => style[k])) marks.push({ type: 'textStyle', attrs: style })
  if (attrs.id) marks.push({ type: 'anchor', attrs: { id: attrs.id } })
  if (str(attrs.note)) marks.push({ type: 'note', attrs: { id: attrs.note } })
  for (const [flag, type] of [['b', 'bold'], ['i', 'italic'], ['s', 'strike'], ['u', 'underline']]) if (attrs[flag]) marks.push({ type })
  return marks
}

const plain = (tokens: Token[] | null | undefined): string => (tokens ?? []).map((t) => (t.type === 'image' ? '' : t.children?.length ? plain(t.children) : t.type === 'softbreak' ? ' ' : t.content)).join('')

function picture(t: Token, attrs: Attrs, ctx: Ctx): Json {
  const align = str(attrs.align)
  return {
    type: 'image',
    attrs: {
      id: str(attrs.id) ?? null, src: local(String(t.attrGet('src') ?? ''), ctx), alt: plain(t.children) || t.content, caption: String(t.attrGet('title') ?? ''),
      w: num(attrs.w) ? Math.min(100, Math.max(5, num(attrs.w)!)) : null, align: align && ['left', 'right', 'wide'].includes(align) ? align : null, frame: !!attrs.frame,
      nw: null, nh: null,
    },
  }
}

/** The words of a paragraph. Pictures come out as blocks of their own, where they stood. */
function inline(tokens: Token[], ctx: Ctx): Json[] {
  const out: Json[] = []
  const stack: Mark[] = []
  const add = (node: Json) => {
    const marks: Mark[] = []
    for (const m of stack) {
      const twin = marks.find((x) => x.type === m.type && m.type !== 'anchor' && m.type !== 'note')
      if (!twin) marks.push({ ...m, ...(m.attrs && { attrs: { ...m.attrs } }) })
      else if (m.type === 'textStyle') for (const k of STYLE) if (m.attrs![k]) twin.attrs![k] = m.attrs![k]
    }
    const last = out[out.length - 1]
    if (node.type === 'text' && last?.type === 'text' && JSON.stringify(last.marks ?? []) === JSON.stringify(marks)) last.text += node.text!
    else out.push({ ...node, ...(marks.length && { marks }) })
  }
  const pop = (n: number) => { stack.length -= n }
  const depth: number[] = []
  const open = (marks: Mark[]) => { stack.push(...marks); depth.push(marks.length) }
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]
    switch (t.type) {
      case 'text': if (t.content) add({ type: 'text', text: t.content }); break
      case 'text_special': add({ type: 'text', text: ESCAPED[t.content] ?? t.content }); break
      case 'softbreak': add({ type: 'text', text: ' ' }); break
      case 'hardbreak': add({ type: 'hardBreak' }); break
      case 'code_inline': stack.push({ type: 'code' }); add({ type: 'text', text: t.content }); pop(1); break
      case 'strong_open': open([{ type: 'bold' }]); break
      case 'em_open': open([{ type: 'italic' }]); break
      case 's_open': open([{ type: 'strike' }]); break
      case 'mark_open': open([t.content === 'highlight' ? { type: 'textStyle', attrs: { color: null, bg: 'yellow', size: null, font: null } } : { type: t.content }]); break
      case 'span_open': open(spanMarks(t.meta as Attrs, ctx)); break
      case 'strong_close': case 'em_close': case 's_close': case 'mark_close': case 'span_close': case 'link_close': pop(depth.pop() ?? 0); break
      case 'image': {
        const attrs: Attrs = tokens[i + 1]?.type === 'attrs' ? (tokens[++i].meta as Attrs) : {}
        out.push(picture(t, attrs, ctx))
        break
      }
      case 'link_open': {
        let j = i + 1
        for (let level = 1; j < tokens.length; j++) { if (tokens[j].type === 'link_open') level++; else if (tokens[j].type === 'link_close' && --level === 0) break }
        const attrs: Attrs = tokens[j + 1]?.type === 'attrs' ? (tokens.splice(j + 1, 1)[0].meta as Attrs) : {}
        const href = local(decode(String(t.attrGet('href') ?? '')), ctx)
        const words = plain(tokens.slice(i + 1, j))
        const page = /^\/d\/([^?#]+)$/.exec(href)
        if (page && words.startsWith('@')) {
          out.push({ type: 'page', attrs: { id: page[1].split('-').pop(), label: words.slice(1) } })
          i = j
          break
        }
        const end = href.startsWith('#') ? readEnd(href.slice(1)) : null
        if (end) {
          const anchor = str(attrs.id) ?? shortId()
          const arrow = { id: shortId(), ...arrowLook(attrs, (t.attrGet('title') as string | null) ?? undefined, ctx) }
          ctx.arrows.push(attrs.back ? { ...arrow, from: end, to: { text: anchor } } : { ...arrow, from: { text: anchor }, to: end })
          open([{ type: 'anchor', attrs: { id: anchor } }])
        } else open([{ type: 'link', attrs: { href } }])
        break
      }
    }
  }
  return out
}

function decode(href: string) { try { return href.startsWith('#') ? decodeURIComponent(href) : href } catch { return href } }

/** Takes `{align=center}` and its like off the end of a line. */
function tail(nodes: Json[], allowed: string[]): Attrs {
  const last = nodes[nodes.length - 1]
  if (last?.type !== 'text' || !last.text || last.marks?.some((m) => m.type === 'code')) return {}
  const at = last.text.lastIndexOf('{')
  const found = at >= 0 ? readAttrs(last.text, at) : null
  if (!found || last.text.slice(found.end).trim() || !Object.keys(found.attrs).every((k) => allowed.includes(k))) return {}
  last.text = last.text.slice(0, at).trimEnd()
  if (!last.text) nodes.pop()
  return found.attrs
}

const trim = (nodes: Json[]) => {
  const first = nodes[0]
  if (first?.type === 'text') { first.text = first.text!.trimStart(); if (!first.text) nodes.shift() }
  const last = nodes[nodes.length - 1]
  if (last?.type === 'text') { last.text = last.text!.trimEnd(); if (!last.text) nodes.pop() }
  return nodes
}
const para = (content: Json[], attrs?: Record<string, any>): Json => ({ type: 'paragraph', ...(attrs && { attrs }), ...(content.length && { content }) })

/** A paragraph, or several blocks when pictures stand among its words. */
function paragraph(tokens: Token[], ctx: Ctx): Json[] {
  const nodes = inline(tokens, ctx)
  if (nodes.length === 1 && nodes[0].type === 'hardBreak') return [para([])]
  const out: Json[] = []
  let words: Json[] = []
  const flush = () => { if (trim(words).length) { const a = tail(words, ['align']); out.push(para(words, a.align ? { align: a.align } : undefined)) } words = [] }
  for (const n of nodes) if (n.type === 'image') { flush(); out.push(n) } else words.push(n)
  flush()
  return out
}

function closing(tokens: Token[], i: number): number {
  let level = 0
  for (let j = i; j < tokens.length; j++) { level += tokens[j].nesting; if (level === 0) return j }
  return tokens.length - 1
}

const KIND: Record<string, string> = { important: 'warning', caution: 'warning', info: 'note', success: 'tip', idea: 'tip' }

function blocks(tokens: Token[], ctx: Ctx): Json[] {
  const out: Json[] = []
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]
    const end = t.nesting === 1 ? closing(tokens, i) : i
    const inner = tokens.slice(i + 1, end)
    i = end
    switch (t.type) {
      case 'paragraph_open': out.push(...paragraph(inner[0]?.children ?? [], ctx)); break
      case 'heading_open': {
        const nodes = trim(inline(inner[0]?.children ?? [], ctx)).filter((n) => n.type !== 'image')
        const a = tail(nodes, ['align', 'id'])
        out.push({ type: 'heading', attrs: { level: Math.min(3, Math.max(1, Number(t.tag[1]) - ctx.shift)), ...(a.align && { align: a.align }) }, ...(nodes.length && { content: nodes }) })
        break
      }
      case 'bullet_list_open': case 'ordered_list_open': out.push(...list(inner, t, ctx)); break
      case 'blockquote_open': out.push(quote(blocks(inner, ctx))); break
      case 'fence': out.push(fence(t, ctx)); break
      case 'hr': out.push({ type: 'horizontalRule' }); break
      case 'table_open': out.push(table(inner, ctx)); break
      case 'container_open': out.push(...container(t.meta as any, inner, ctx)); break
      case 'leaf': { const n = leaf(t.meta as any, ctx); if (n) out.push(n); break }
    }
  }
  return out
}

const TASK = /^\[([ xX])\](?:\s+|$)/
function list(tokens: Token[], open: Token, ctx: Ctx): Json[] {
  const out: Json[] = []
  const start = Number(open.attrGet('start') ?? 1)
  for (let i = 0; i < tokens.length; i++) {
    const end = closing(tokens, i)
    const kids = blocks(tokens.slice(i + 1, end), ctx)
    i = end
    if (kids[0]?.type !== 'paragraph') kids.unshift(para([]))
    const first = kids[0].content?.[0]
    const task = first?.type === 'text' ? TASK.exec(first.text!) : null
    let type = open.type === 'ordered_list_open' ? 'orderedList' : 'bulletList'
    let node: Json = { type: 'listItem', content: kids }
    if (task && type === 'bulletList') {
      first!.text = first!.text!.slice(task[0].length)
      if (!first!.text) kids[0].content!.shift()
      if (!kids[0].content!.length) delete kids[0].content
      type = 'taskList'
      node = { type: 'taskItem', attrs: { checked: task[1] !== ' ' }, content: kids }
    }
    const last = out[out.length - 1]
    if (last?.type === type) last.content!.push(node)
    else out.push({ type, ...(type === 'orderedList' && { attrs: { start } }), content: [node] })
  }
  return out
}

function quote(kids: Json[]): Json {
  const first = kids[0]?.type === 'paragraph' ? kids[0].content?.[0] : undefined
  const m = first?.type === 'text' ? /^\[!([a-zA-Z]+)\]\s*/.exec(first.text!) : null
  if (!m) return { type: 'blockquote', content: kids.length ? kids : [para([])] }
  first!.text = first!.text!.slice(m[0].length)
  if (!first!.text) kids[0].content!.shift()
  if (!kids[0].content!.length) { if (kids.length > 1) kids.shift(); else delete kids[0].content }
  const name = m[1].toLowerCase()
  const kind = KIND[name] ?? name
  return { type: 'callout', attrs: { kind: (CALLOUTS as readonly string[]).includes(kind) ? kind : 'note' }, content: kids }
}

function fence(t: Token, ctx: Ctx): Json {
  const info = t.info.trim()
  const brace = info.indexOf('{')
  const attrs = brace >= 0 ? (readAttrs(info, brace)?.attrs ?? {}) : {}
  const name = (brace >= 0 ? info.slice(0, brace) : info).trim().split(/\s+/)[0]
  const body = t.content.replace(/\n$/, '')
  const id = str(attrs.id) ?? null
  if (name === 'mermaid') return { type: 'diagram', attrs: { id, code: body } }
  if (name === 'chart') {
    let kind = str(attrs.type) ?? str(attrs.kind) ?? 'bar'
    if (kind === 'pie') kind = 'donut'
    if (!(CHARTS as readonly string[]).includes(kind)) { ctx.problems.push(`"${kind}" isn't a chart type. Use ${CHARTS.join(', ')}.`); kind = 'bar' }
    return { type: 'chart', attrs: { id, kind, title: str(attrs.title) ?? '', data: body.trim(), unit: str(attrs.unit) ?? '', stacked: !!attrs.stacked, sideways: !!attrs.sideways } }
  }
  return { type: 'codeBlock', attrs: { language: name || null, id }, ...(body && { content: [{ type: 'text', text: body }] }) }
}

function table(tokens: Token[], ctx: Ctx): Json {
  const rows: Json[] = []
  let attrs: Attrs = {}
  let aligns: (string | null)[] = []
  let cells: Json[] = []
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]
    if (t.type === 'tr_open') cells = []
    else if (t.type === 'th_open' || t.type === 'td_open') {
      const nodes = trim(inline(tokens[i + 1].children ?? [], ctx)).filter((n) => n.type !== 'image')
      const align = /text-align:(center|right)/.exec(String(t.attrGet('style') ?? ''))?.[1] ?? null
      if (t.type === 'th_open') aligns.push(align)
      const a = tail(nodes, ['span', 'rows', 'bg'])
      cells.push({
        type: t.type === 'th_open' ? 'tableHeader' : 'tableCell',
        attrs: { colspan: num(a.span) ?? 1, rowspan: num(a.rows) ?? 1, colwidth: null, bg: str(a.bg) ?? null, align },
        content: [para(nodes)],
      })
      i = closing(tokens, i)
    } else if (t.type === 'tr_close') rows.push({ type: 'tableRow', content: cells })
  }
  // The line of braces under a table is read as its last row.
  const last = rows[rows.length - 1]?.content ?? []
  const only = last[0]?.content?.[0]?.content
  if (rows.length > 1 && only?.length === 1 && only[0].type === 'text' && last.slice(1).every((c) => !c.content![0].content)) {
    const found = readAttrs(only[0].text!)
    if (found && !only[0].text!.slice(found.end).trim()) { attrs = found.attrs; rows.pop() }
  }
  // Cells hidden under a wide or tall one aren't written out, but Markdown adds them back empty.
  const total = aligns.length
  let covered: number[] = Array(total).fill(0)
  for (const row of rows) {
    const next = covered.map((n) => Math.max(0, n - 1))
    const kept: Json[] = []
    let col = 0
    for (const c of row.content!) {
      while (covered[col] > 0) col++
      if (col >= total) break
      let span = 1
      while (span < c.attrs!.colspan && col + span < total && !covered[col + span]) span++
      c.attrs!.colspan = span
      for (let k = 0; k < span; k++) next[col + k] = c.attrs!.rowspan - 1
      col += span
      kept.push(c)
    }
    row.content = kept
    covered = next
  }
  if (rows.length > 1 && rows[0].content!.every((c) => !c.content![0].content)) rows.shift()
  if (attrs.side) for (const r of rows.slice(1)) if (r.content?.[0]) r.content[0].type = 'tableHeader'
  const widths = str(attrs.widths)?.split(',').map(Number)
  if (widths) for (const r of rows) { let col = 0; for (const c of r.content!) { const w = widths.slice(col, col + c.attrs!.colspan); if (w.length === c.attrs!.colspan && w.every((x) => x > 0)) c.attrs!.colwidth = w; col += c.attrs!.colspan } }
  return { type: 'table', attrs: { id: str(attrs.id) ?? null }, content: rows.filter((r) => r.content!.length) }
}

function container(meta: { name: string; arg: string }, tokens: Token[], ctx: Ctx): Json[] {
  const kids = blocks(tokens, ctx)
  const body = kids.length ? kids : [para([])]
  if (meta.name === 'toggle' || meta.name === 'details') {
    const title = trim(inline(md.parseInline(meta.arg, {})[0]?.children ?? [], ctx)).filter((n) => n.type !== 'image')
    return [{ type: 'details', content: [{ type: 'detailsSummary', ...(title.length && { content: title }) }, { type: 'detailsContent', content: body }] }]
  }
  if (meta.name === 'column') return [{ type: 'column', attrs: { width: num(meta.arg.replace('%', '').trim()) || null }, content: body.flatMap((b) => (b.type === 'columns' ? b.content!.flatMap((c) => c.content!) : [b])) }]
  if (meta.name === 'columns') {
    const cols: Json[] = []
    for (const k of kids) {
      if (k.type === 'column') cols.push(k)
      else if (cols.length) cols[cols.length - 1].content!.push(k)
      else cols.push({ type: 'column', attrs: { width: null }, content: [k] })
    }
    while (cols.length > 4) cols[3].content!.push(...cols.splice(4, 1)[0].content!)
    return cols.length > 1 ? [{ type: 'columns', content: cols }] : (cols[0]?.content ?? [])
  }
  if ((CALLOUTS as readonly string[]).includes(meta.name)) return [{ type: 'callout', attrs: { kind: meta.name }, content: body }]
  ctx.problems.push(`":::${meta.name}" isn't a block here, so its content was kept without it. There are columns, column and toggle.`)
  return kids
}

function leaf({ name, rest }: { name: string; rest: string }, ctx: Ctx): Json | null {
  const brace = rest.search(/\{[^{}]*\}\s*$/)
  const found = brace >= 0 ? readAttrs(rest, brace) : null
  const attrs = found?.attrs ?? {}
  const text = (found ? rest.slice(0, brace) : rest).trim()
  if (name === 'embed') return { type: 'embed', attrs: { id: str(attrs.id) ?? null, src: text.replace(/^<|>$/g, ''), h: num(attrs.h) ?? null } }
  if (name === 'file') {
    const m = /^\[(.*)\]\((.*)\)$/.exec(text)
    if (!m) { ctx.problems.push(`"::file ${text}" should look like ::file [Name.pdf](/f/…).`); return null }
    return { type: 'file', attrs: { src: local(m[2], ctx), name: m[1], size: num(attrs.size) ?? null } }
  }
  const m = /^(\S+)\s*(?:->|→)\s*(\S+)(?:\s+"((?:[^"\\]|\\.)*)")?$/.exec(text)
  const [from, to] = [m && readEnd(m[1].replace(/^#/, '')), m && readEnd(m[2].replace(/^#/, ''))]
  if (!from || !to) { ctx.problems.push(`"::arrow ${text}" should look like ::arrow home@62,18 -> settings@10,20 "Label".`); return null }
  ctx.arrows.push({ id: shortId(), from, to, ...arrowLook(attrs, m![3]?.replace(/\\(.)/g, '$1'), ctx) })
  return null
}

const walk = (nodes: Json[] | undefined, visit: (n: Json) => void) => nodes?.forEach((n) => { visit(n); walk(n.content, visit) })
export { walk }

/** Blocks alone, for checking one written block against its source. */
export const parseBlocks = (text: string): Json[] => unescape(blocks(md.parse(text, {}), { arrows: [], problems: [], shift: 1 }))

export function readDoc(source: string, options: { origin?: string; ids?: Iterable<string> } = {}): Read {
  const meta: Partial<Meta> = {}
  let text = source.replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '')
  const front = /^---\n([\s\S]*?)\n---\n/.exec(text)
  if (front && /^\w[\w ]*:/m.test(front[1])) {
    text = text.slice(front[0].length)
    const get = (k: string) => new RegExp(`^${k}:[ \\t]*(.*)$`, 'm').exec(front[1])?.[1].trim().replace(/^"(.*)"$/, '$1')
    const status = get('status') as Status | undefined
    if (status && STATUSES.includes(status)) meta.status = status
    if (get('title')) meta.title = get('title')
    const font = get('font')
    if (font === 'sans' || font === 'serif' || font === 'mono') meta.font = font
    if (get('wide')) meta.wide = get('wide') === 'true'
  }
  text = text.replace(/\n*<!-- nock[\s\S]*?-->\s*/g, '\n').replace(/^\s+/, '')

  const ctx: Ctx = { arrows: [], problems: [], origin: options.origin, shift: 1 }
  const tokens = md.parse(text, {})
  if (tokens[0]?.type === 'heading_open' && tokens[0].tag === 'h1') {
    meta.title = plain(tokens[1].children).trim()
    tokens.splice(0, 3)
  }
  if (tokens.some((t) => t.type === 'heading_open' && t.tag === 'h1')) ctx.shift = 0
  const content = unescape(blocks(tokens, ctx))

  // Every block an arrow can reach gets a name: its own, or one made from its words.
  const taken = new Set<string>(options.ids)
  const names = new Set<string>()
  const things = new Map<string, Json>()
  walk(content, (n) => { if (isTarget(n.type) && n.attrs?.id) { if (names.has(n.attrs.id)) n.attrs.id = null; else names.add(n.attrs.id) } })
  walk(content, (n) => {
    if (!['image', 'chart', 'diagram'].includes(n.type) || n.attrs!.id) return
    const base = slugify(n.attrs!.alt || n.attrs!.title || '', 24) || shortId()
    let id = base
    for (let k = 2; names.has(id) || taken.has(id); k++) id = `${base}-${k}`
    n.attrs!.id = id
    names.add(id)
  })
  walk(content, (n) => { if (isTarget(n.type) && n.attrs?.id) things.set(n.attrs.id, n) })

  const texts = new Set<string>()
  walk(content, (n) => n.marks?.forEach((m) => { if (m.type === 'anchor') texts.add(m.attrs!.id) }))
  const arrows: Arrow[] = []
  const plainLinks = new Map<string, string>()
  for (const a of ctx.arrows) {
    const settle = (end: End): End | null => {
      if ('text' in end) return end
      if (names.has(end.block)) {
        if (end.at && isSpot(end.at) && end.at.split(',').some((v) => Number(v) > 100)) ctx.problems.push(`The spot ${end.block}@${end.at} is outside the picture. Spots are percent, from 0 to 100.`)
        if (end.at && !isSpot(end.at)) {
          const known = spotNames(things.get(end.block)!)
          if (known && !known.some((k) => k.toLowerCase() === end.at!.toLowerCase())) ctx.problems.push(`There is no "${end.at}" in ${end.block}, so the arrow points at the whole of it. It has: ${known.slice(0, 24).join(', ')}.`)
        }
        return end
      }
      return !end.at && texts.has(end.block) ? { text: end.block } : null
    }
    const [from, to] = [settle(a.from), settle(a.to)]
    if (from && to) { arrows.push({ ...a, from, to }); continue }
    const missing = (from ? a.to : a.from) as { block: string; at?: string }
    const words = 'text' in a.from ? a.from.text : 'text' in a.to ? a.to.text : null
    if (words) plainLinks.set(words, `#${missing.block}`)
    if (missing.at || !words) ctx.problems.push(`Nothing here is called "${missing.block}", so an arrow to it was left out. Names you can point at: ${[...names].join(', ') || 'none yet'}.`)
  }
  const used = new Set(arrows.flatMap((a) => [a.from, a.to]).flatMap((e) => ('text' in e ? [e.text] : [])))
  walk(content, (n) => {
    if (!n.marks) return
    n.marks = n.marks.flatMap((m) => (m.type !== 'anchor' || used.has(m.attrs!.id) ? [m] : plainLinks.has(m.attrs!.id) ? [{ type: 'link', attrs: { href: plainLinks.get(m.attrs!.id)! } }] : []))
    if (!n.marks.length) delete n.marks
  })
  return { meta, content, arrows, problems: ctx.problems }
}

export { docId }

/**
 * A document as Markdown: ordinary GitHub Markdown, plus braces for what it lacks.
 * An arrow is a link to a spot: `[the button](#home@62,18 "Tap here")`.
 */
import { writeAttrs } from '../attrs'
import { DEFAULT_ARROW, type Arrow, type DocData, type End, type Json, type Mark } from '../types'
import { parseBlocks } from './read'

type Arrows = Record<string, Arrow>
interface Ctx { arrows: Arrows; full: boolean; titles?: (id: string) => string | undefined }

const same = (a: Mark, b: Mark) => a.type === b.type && JSON.stringify(a.attrs ?? {}) === JSON.stringify(b.attrs ?? {})
/** Which mark goes outside when several cover the same words. */
const ORDER = ['anchor', 'note', 'link', 'textStyle', 'bold', 'italic', 'strike', 'underline', 'superscript', 'subscript', 'code']

export const endText = (end: End) => ('text' in end ? end.text : `${end.block}${end.at ? `@${end.at}` : ''}`)
const arrowAttrs = (a: Arrow) => ({
  color: a.color && a.color !== DEFAULT_ARROW ? a.color : null,
  shape: a.shape && a.shape !== 'line' ? a.shape : null,
  heads: a.heads && a.heads !== 'end' ? a.heads : null,
  bend: a.bend ? Math.round(a.bend) : null,
})

/** The arrow written on its words, the rest of that text's arrows, and which way it points. */
export function arrowsAt(anchor: string, arrows: Arrows) {
  const all = Object.values(arrows).filter((a) => ('text' in a.from && a.from.text === anchor) || ('text' in a.to && a.to.text === anchor))
  const main = all.find((a) => 'block' in a.from || 'block' in a.to)
  return { main, others: all.filter((a) => a !== main), back: !!main && 'text' in main.to && main.to.text === anchor }
}

function escape(text: string, full: boolean): string {
  if (full) return text.replace(/[\\`*_[\]<>{}~=#&|!:]/g, '\\$&')
  return text
    .replace(/\\(?=[!-/:-@[-`{-~])/g, '\\\\')
    .replace(/`/g, '\\`')
    .replace(/(^|[^ ])\*|\*(?=[^ ])/g, (m) => m.replace('*', '\\*'))
    .replace(/(?<![\p{L}\p{N}])_|_(?![\p{L}\p{N}])/gu, '\\_')
    .replace(/~~/g, '\\~~').replace(/==/g, '\\==')
    .replace(/\[(?=[^[\]]*\][({])/g, '\\[')
    .replace(/<(?=\/?(?:u|sub|sup|mark|br)\b|https?:|[\w.+-]+@)/g, '\\<')
    .replace(/&(?=#?\w+;)/g, '\\&')
    .replace(/\{(?=[^{}]*\}\s*$)/g, '\\{')
    .replace(/^\{/, '\\{')
}

const guardStart = (line: string) =>
  line.replace(/^\[(?=[ xX]\]|!\w+\])/, '\\[').replace(/^(\d+)([.)])(?=\s)/, '$1\\$2').replace(/^(#{1,6}\s|[-+*]\s|>|:::?|~~~|-{3,}\s*$|={3,}\s*$|\|)/, '\\$1')

function wrap(mark: Mark, inner: string, ctx: Ctx, raw: string): string {
  const around = (sign: string, close = sign) => {
    const [, lead, body, tail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(inner)!
    return body ? `${lead}${sign}${body}${close}${tail}` : inner
  }
  const flag = (name: string) => `[${inner}]{${name}}`
  const a = mark.attrs ?? {}
  switch (mark.type) {
    case 'bold': return ctx.full ? flag('b') : around('**')
    case 'italic': return ctx.full ? flag('i') : around('*')
    case 'strike': return ctx.full ? flag('s') : around('~~')
    case 'underline': return `<u>${inner}</u>`
    case 'superscript': return `<sup>${inner}</sup>`
    case 'subscript': return `<sub>${inner}</sub>`
    case 'code': {
      const ticks = '`'.repeat(Math.max(0, ...[...raw.matchAll(/`+/g)].map((m) => m[0].length)) + 1)
      const pad = /^`|`$|^ .* $/.test(raw) ? ' ' : ''
      return `${ticks}${pad}${raw}${pad}${ticks}`
    }
    case 'textStyle': {
      if (a.bg === 'yellow' && !a.color && !a.size && !a.font && !ctx.full) return around('==')
      const attrs = writeAttrs({ color: a.color, bg: a.bg, size: a.size, font: a.font })
      return attrs ? `[${inner}]${attrs}` : inner
    }
    case 'link': {
      const href = String(a.href ?? '')
      if (inner === href && /^https?:\/\/[^\s<>]+[\w/]$/.test(href)) return href
      return `[${inner}](${/[\s()<>]/.test(href) ? `<${href}>` : href})`
    }
    case 'note': return a.id ? `[${inner}]{note=${a.id}}` : inner
    case 'anchor': {
      const { main, others, back } = arrowsAt(a.id, ctx.arrows)
      if (!main) return others.length ? `[${inner}]{#${a.id}}` : inner
      const target = endText(back ? main.from : main.to)
      const label = main.label ? ` "${main.label.replace(/["\\]/g, '\\$&')}"` : ''
      return `[${inner}](#${target}${label})${writeAttrs({ id: others.length ? a.id : null, back, ...arrowAttrs(main) })}`
    }
    default: return inner
  }
}

function inline(nodes: Json[] | undefined, ctx: Ctx, skip: Mark[] = []): string {
  let out = ''
  const list = nodes ?? []
  const marksOf = (n: Json) => (n.marks ?? []).filter((m) => !skip.some((s) => same(s, m)))
  for (let i = 0; i < list.length;) {
    const node = list[i]
    const marks = marksOf(node)
    if (!marks.length) {
      if (node.type === 'text') out += escape((node.text ?? '').replace(/\n/g, ' '), ctx.full)
      else if (node.type === 'hardBreak') out += '<br>'
      else if (node.type === 'page') out += `[@${escape(ctx.titles?.(node.attrs!.id) ?? node.attrs!.label ?? '', ctx.full) || 'Untitled'}](/d/${node.attrs!.id})`
      i++
      continue
    }
    let best = marks[0]
    let reach = 0
    for (const m of marks) {
      let j = i + 1
      while (j < list.length && (m.type === 'code' ? marksOf(list[j]).length === 1 : true) && (list[j].marks ?? []).some((x) => same(x, m))) j++
      const rank = ORDER.indexOf(m.type) - ORDER.indexOf(best.type)
      const wins = m.type === 'anchor' && best.type !== 'anchor' ? true : best.type === 'anchor' && m.type !== 'anchor' ? reach === 0 : j - i > reach || (j - i === reach && rank < 0)
      if (m.type === 'code' && marks.length > 1) continue
      if (wins || reach === 0) { best = m; reach = j - i }
    }
    const run = list.slice(i, i + (reach || 1))
    out += wrap(best, best.type === 'code' ? '' : inline(run, ctx, [...skip, best]), ctx, run.map((n) => n.text ?? '').join(''))
    i += reach || 1
  }
  return out
}

const indent = (text: string, by: number) => text.replace(/\n(?=[^\n])/g, `\n${' '.repeat(by)}`)
const quote = (text: string) => text.split('\n').map((l) => (l ? `> ${l}` : '>')).join('\n')
const ending = (text: string, attrs: string) => (attrs ? `${text} ${attrs}` : text)

function table(node: Json, ctx: Ctx): string {
  const rows = node.content ?? []
  const spans = (c: Json) => ({ span: c.attrs?.colspan > 1 ? c.attrs!.colspan : null, rows: c.attrs?.rowspan > 1 ? c.attrs!.rowspan : null, bg: c.attrs?.bg })
  const lines = rows.map((r) => (r.content ?? []).map((c) =>
    ending((c.content ?? []).map((p) => inline(p.content, ctx)).join('<br>').replace(/\|/g, '\\|'), writeAttrs(spans(c))).trim()))
  const first = rows[0]?.content ?? []
  const width = Math.max(1, ...rows.map((r) => (r.content ?? []).reduce((n, c) => n + (c.attrs?.colspan ?? 1), 0)))
  const headed = first.length > 0 && first.every((c) => c.type === 'tableHeader')
  const row = (cells: string[]) => `| ${[...cells, ...Array(Math.max(0, width - cells.length)).fill('')].join(' | ')} |`
  const rule = `|${Array.from({ length: width }, (_, i) => ({ center: ' :-: ', right: ' --: ' } as Record<string, string>)[first[i]?.attrs?.align] ?? ' --- ').join('|')}|`
  const widths = first.flatMap((c) => c.attrs?.colwidth ?? [null])
  const side = rows.length > 1 && rows.slice(1).every((r) => r.content?.[0]?.type === 'tableHeader')
  const attrs = writeAttrs({ id: node.attrs?.id, widths: widths.some(Boolean) ? widths.map((w) => w ?? 0).join(',') : null, side })
  const head = headed ? lines : [Array(width).fill(''), ...lines]
  return [row(head[0]), rule, ...head.slice(1).map(row), ...(attrs ? [attrs] : [])].join('\n')
}

function fence(info: string, body: string): string {
  const ticks = '`'.repeat(Math.max(3, ...[...body.matchAll(/^`{3,}/gm)].map((m) => m[0].length + 1)))
  return `${ticks}${info}\n${body}\n${ticks}`
}

function item(marker: string, node: Json, ctx: Ctx): string {
  const kids = node.content ?? []
  const parts = kids.map((k, i) => (i === 0 && k.type === 'paragraph' ? guardStart(inline(k.content, ctx)) : block(k, ctx, kids[i - 1])))
  let text = parts[0] ?? ''
  for (let i = 1; i < parts.length; i++) text += (/List$/.test(kids[i].type) ? '\n' : '\n\n') + parts[i]
  return `${marker} ${indent(text, marker.startsWith('- [') ? 2 : marker.length + 1)}`.trimEnd()
}

function block(node: Json, ctx: Ctx, before?: Json): string {
  const a = node.attrs ?? {}
  const kids = node.content ?? []
  switch (node.type) {
    case 'paragraph': {
      const text = inline(kids, ctx).trim()
      return text ? ending(guardStart(text), writeAttrs({ align: a.align })) : '<br>'
    }
    case 'heading': return ending(`${'#'.repeat((a.level ?? 1) + 1)} ${inline(kids, ctx).trim()}`, writeAttrs({ align: a.align })).trimEnd()
    case 'bulletList': return kids.map((k) => item(before?.type === 'bulletList' ? '*' : '-', k, ctx)).join('\n')
    case 'orderedList': return kids.map((k, i) => item(`${(a.start ?? 1) + i}${before?.type === 'orderedList' ? ')' : '.'}`, k, ctx)).join('\n')
    case 'taskList': return kids.map((k) => item(`- [${k.attrs?.checked ? 'x' : ' '}]`, k, ctx)).join('\n')
    case 'blockquote': return quote(blocks(kids, ctx))
    case 'callout': return quote(`[!${String(a.kind).toUpperCase()}]\n${blocks(kids, ctx)}`)
    case 'codeBlock': return fence([a.language ?? '', writeAttrs({ id: a.id })].filter(Boolean).join(' '), kids.map((k) => k.text ?? '').join(''))
    case 'horizontalRule': return '---'
    case 'table': return table(node, ctx)
    case 'details': {
      const title = inline(kids.find((k) => k.type === 'detailsSummary')?.content, ctx).trim()
      return `:::toggle ${title}\n${blocks(kids.find((k) => k.type === 'detailsContent')?.content ?? [], ctx)}\n:::`.replace(/^:::toggle +\n/, ':::toggle\n')
    }
    case 'columns': return `:::columns\n${kids.map((c) => `:::column${c.attrs?.width ? ` ${c.attrs.width}` : ''}\n${blocks(c.content ?? [], ctx)}\n:::`).join('\n')}\n:::`
    case 'image': {
      const caption = a.caption ? ` "${String(a.caption).replace(/["\\]/g, '\\$&')}"` : ''
      return `![${String(a.alt ?? '').replace(/[[\]\\]/g, '\\$&')}](${/[\s()<>]/.test(a.src) ? `<${a.src}>` : a.src}${caption})${writeAttrs({ id: a.id, w: a.w, align: a.align, frame: a.frame })}`
    }
    case 'chart': return fence(`chart ${writeAttrs({ id: a.id, type: a.kind, title: a.title, unit: a.unit, stacked: a.stacked, sideways: a.sideways })}`, String(a.data ?? '').trim())
    case 'diagram': return fence(`mermaid ${writeAttrs({ id: a.id })}`.trim(), String(a.code ?? '').trim())
    case 'embed': return ending(`::embed ${a.src}`, writeAttrs({ id: a.id, h: a.h }))
    case 'file': return ending(`::file [${a.name}](${a.src})`, writeAttrs({ size: a.size }))
    default: return kids.length ? blocks(kids, ctx) : ''
  }
}

const blocks = (nodes: Json[], ctx: Ctx) => nodes.map((n, i) => block(n, ctx, nodes[i - 1])).join('\n\n')

/** What a block says and how it is marked, whatever its ids: to tell whether its written form is faithful. */
export function print(node: Json): string {
  const drop = new Set(['id', 'nw', 'nh', 'open', 'colwidth', 'colspan', 'rowspan', 'start', 'width', 'label'])
  const attrs = Object.entries(node.attrs ?? {}).filter(([k, v]) => !drop.has(k) && v !== null && v !== undefined && v !== '' && v !== false).sort().map(([k, v]) => `${k}=${v}`).join()
  if (node.type === 'text') return ''
  if (node.content?.some((c) => c.type === 'text')) {
    const chars: string[] = []
    for (const c of node.content) {
      const marks = (c.marks ?? []).map((m) => (m.type === 'textStyle' ? JSON.stringify(m.attrs) : m.type)).filter((m) => m !== 'anchor' && m !== 'link').sort().join('+')
      for (const ch of c.text ?? `<${c.type}>`) if (ch.trim()) chars.push(ch + marks)
    }
    return `${node.type}(${attrs})[${chars.join('')}]`
  }
  return `${node.type}(${attrs})[${(node.content ?? []).map(print).join('|')}]`
}

/** One top-level block. Written the light way first; spelled out in full if that would read back differently. */
export function writeBlock(node: Json, arrows: Arrows, before?: Json, titles?: Ctx['titles']): string {
  const light = block(node, { arrows, full: false, titles }, before)
  if (node.type === 'paragraph' && light === '<br>') return light
  const back = parseBlocks(light)
  if (back.length === 1 && print(back[0]) === print(node)) return light
  const full = block(node, { arrows, full: true, titles }, before)
  const again = parseBlocks(full)
  return again.length === 1 && print(again[0]) === print(node) ? full : light
}

/** The arrows that no words carry, one line each: `::arrow home@62,18 -> settings@10,20 "Opens settings"`. */
export function looseArrows(arrows: Arrows, doc: Json): string[] {
  const inline = new Set<string>()
  const visit = (n: Json) => {
    for (const m of n.marks ?? []) if (m.type === 'anchor') { const { main } = arrowsAt(m.attrs!.id, arrows); if (main) inline.add(main.id) }
    n.content?.forEach(visit)
  }
  visit(doc)
  return Object.values(arrows).filter((a) => !inline.has(a.id)).map((a) =>
    ending(`::arrow ${endText(a.from)} -> ${endText(a.to)}${a.label ? ` "${a.label.replace(/["\\]/g, '\\$&')}"` : ''}`, writeAttrs(arrowAttrs(a))))
}

export function writeBody(data: Pick<DocData, 'doc' | 'arrows'>, titles?: Ctx['titles']): string {
  const list = [...(data.doc.content ?? [])]
  while (list.length && list[list.length - 1].type === 'paragraph' && !list[list.length - 1].content?.length) list.pop()
  return [...list.map((n, i) => writeBlock(n, data.arrows, list[i - 1], titles)), ...(() => { const l = looseArrows(data.arrows, data.doc); return l.length ? [l.join('\n')] : [] })()].join('\n\n')
}

/** The whole document, title first. */
export const writeDoc = (data: DocData, titles?: Ctx['titles']) => `# ${data.meta.title || 'Untitled'}\n\n${writeBody(data, titles)}`.trimEnd() + '\n'

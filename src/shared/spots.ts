/** The names of what stands inside a chart, a diagram or a table, so an arrow can say which one it means. */
import { readRows } from './csv'
import type { Json } from './types'

const BOX = /(^|[\s;&>|-])([A-Za-z_][\w-]*)\s*(?:@\{[^}\n]*?label:\s*"([^"\n]+)"|(?:\(\[|\[\[|\[\(|\(\(\(?|\{\{|\[[/\\]|[[({])\s*"?([^"\n\])}]+?)"?\s*[\\/]?[\])}]{1,3})/g
const AS = /^\s*(?:participant|actor)\s+([\w-]+)\s+as\s+(.+?)\s*$/gm
const STATE = /^\s*state\s+"([^"\n]+)"\s+as\s+([\w-]+)/gm
/** What a Mermaid text calls its boxes, and what each one says. Boxes that only have a name say that. */
export function boxNames(code: string): Map<string, string> {
  const out = new Map<string, string>()
  const add = (id: string, says: string) => { if (!out.has(id)) out.set(id, says.replace(/<br\s*\/?>/gi, ' ').replace(/\s+/g, ' ').trim()) }
  for (const m of code.matchAll(BOX)) add(m[2], m[3] ?? m[4])
  for (const m of code.matchAll(AS)) add(m[1], m[2])
  for (const m of code.matchAll(STATE)) add(m[2], m[1])
  return out
}

/** Every name an arrow can use here, or null when that can't be told from the text. */
export function spotNames(node: Json): string[] | null {
  if (node.type === 'chart') {
    const [head = [], ...rows] = readRows(String(node.attrs?.data ?? ''))
    const series = head.slice(1)
    return [...rows.map((r) => r[0]), ...(series.length > 1 ? [...rows.flatMap((r) => series.map((s) => `${r[0]}/${s}`)), ...series] : series)].filter(Boolean)
  }
  if (node.type === 'diagram') {
    const code = String(node.attrs?.code ?? '')
    if (!/^\s*(?:flowchart|graph)\b/m.test(code)) return null
    const names = boxNames(code)
    // Boxes without words of their own: every name beside a line.
    const bare = [...code.replace(/\|[^|\n]*\|/g, ' ').matchAll(/(?:^|[\s&;])([A-Za-z_][\w-]*?)(?=\s*(?:-->|---|-\.|==|&|;|$))|(?:-->|---|->|==>|&)\s*([A-Za-z_]\w*)/gm)].map((m) => m[1] ?? m[2])
    return [...new Set([...names.keys(), ...names.values(), ...bare])]
  }
  if (node.type === 'table') {
    const rows = node.content ?? []
    return rows.flatMap((r, y) => (r.content ?? []).map((_, x) => `${String.fromCharCode(65 + x)}${y + 1}`))
  }
  return null
}

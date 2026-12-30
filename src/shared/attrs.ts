/** `{#home w=60 title="Home screen" stacked}`: the braces our Markdown puts after things. */
export type Attrs = Record<string, string | true>

const TOKEN = /\s*(?:#([\w-]+)|([a-zA-Z][\w-]*)(?:=(?:"((?:[^"\\]|\\.)*)"|([^\s"}]+)))?)/y

/** Reads `{…}` starting at `at`. Null when it isn't one, so ordinary braces stay text. */
export function readAttrs(src: string, at = 0): { attrs: Attrs; end: number } | null {
  if (src[at] !== '{') return null
  const attrs: Attrs = {}
  let i = at + 1
  for (;;) {
    const rest = /\s*\}/y
    rest.lastIndex = i
    const close = rest.exec(src)
    if (close) return Object.keys(attrs).length ? { attrs, end: rest.lastIndex } : null
    TOKEN.lastIndex = i
    const m = TOKEN.exec(src)
    if (!m || !m[0].trim()) return null
    if (m[1]) attrs.id = m[1]
    else attrs[m[2]] = m[3] !== undefined ? m[3].replace(/\\(.)/g, '$1') : (m[4] ?? true)
    i = TOKEN.lastIndex
  }
}

export function writeAttrs(attrs: Record<string, string | number | boolean | null | undefined>): string {
  const out: string[] = []
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false || v === '') continue
    if (k === 'id') out.unshift(`#${v}`)
    else if (v === true) out.push(k)
    else {
      const s = String(v)
      out.push(/^[^\s"}]+$/.test(s) ? `${k}=${s}` : `${k}="${s.replace(/["\\]/g, '\\$&')}"`)
    }
  }
  return out.length ? `{${out.join(' ')}}` : ''
}

export const str = (v: string | true | undefined) => (typeof v === 'string' ? v : undefined)
export const num = (v: string | true | undefined) => (typeof v === 'string' && Number.isFinite(Number(v)) ? Number(v) : undefined)

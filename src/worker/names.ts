/** Tidying what people type into the forms for accounts and companies. */
import { slugify } from '../shared/id'

export const SHORTEST = 8
export const tidyEmail = (t: unknown) => String(t ?? '').trim().toLowerCase()
export const isEmail = (t: string) => t.length <= 200 && /^[^\s@<>"',;]+@[^\s@<>"',;.]+(\.[^\s@<>"',;.]+)+$/.test(t)
export const tidyName = (t: unknown) => String(t ?? '').replace(/[\s\u0000-\u001f]+/g, ' ').trim().slice(0, 40)

/** First parts of an address that mean something already. A company can't be called one of these. */
const TAKEN = new Set(['api', 'assets', 'cdn-cgi', 'enter', 'join', 'leave', 'live', 'mcp', 'new', 'open', 'search', 'trash', 'admin', 'account', 'settings', 'people', 'help', 'about', 'www', 'main', 'login', 'nock'])
const SLUG = /^\/([a-z0-9][a-z0-9-]{1,39})(\/.*)?$/

/** /acme/d/plan-x7k2m9pq → acme and /d/plan-x7k2m9pq. An address without a company comes back whole. */
export function splitPath(path: string): { slug: string; rest: string } {
  const m = SLUG.exec(path)
  return m && !TAKEN.has(m[1]) ? { slug: m[1], rest: m[2] || '/' } : { slug: '', rest: path }
}
export function slugFor(name: string, used: (slug: string) => boolean) {
  const base = slugify(name, 32)
  const ok = (s: string) => splitPath(`/${s}`).slug === s && !used(s)
  if (base && ok(base)) return base
  for (let n = 2; ; n++) { const s = `${base || 'company'}-${n}`; if (ok(s)) return s }
}

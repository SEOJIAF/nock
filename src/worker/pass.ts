/** What a browser keeps so nobody signs in twice. Signed, so it can't be made up or changed. */

/** `p`: a person. `k`: an agent that came with the key of one person in one company. */
export type Kind = 'p' | 'k'
export const KEEP = 180 * 24 * 3600

export function same(a: string, b: string) {
  let diff = a.length ^ b.length
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0)
  return diff === 0
}

/** `stamp` is what a pass hangs on: when it changes, the pass is worth nothing. */
async function sign(secret: string, kind: Kind, id: string, until: string, stamp: string) {
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode([kind, id, until, stamp].join('\n')))))).replace(/[+/=]/g, (c) => (c === '+' ? '-' : c === '/' ? '_' : ''))
}
export async function makePass(secret: string, kind: Kind, id: string, stamp: string, now = Date.now()) {
  const until = String(Math.floor(now / 1000) + KEEP)
  return [kind, id, until, await sign(secret, kind, id, until, stamp)].join('.')
}
/** What a pass says about itself. Nothing is proven yet. */
export function openPass(token: string | undefined, now = Date.now()): { kind: Kind; id: string; until: string; mac: string } | null {
  const [kind, id, until, mac, more] = token?.split('.') ?? []
  return id && mac && more === undefined && (kind === 'p' || kind === 'k') && Number(until) > now / 1000 ? { kind, id, until, mac } : null
}
export async function holds(secret: string, pass: { kind: Kind; id: string; until: string; mac: string }, stamp: string) {
  return same(pass.mac, await sign(secret, pass.kind, pass.id, pass.until, stamp))
}

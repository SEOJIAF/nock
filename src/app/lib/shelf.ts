import { docPath, idFromSlug } from '@shared/id'
import type { DocInfo, Task } from '@shared/types'
import type { Role } from '../../worker/accounts'
import PartySocket from 'partysocket'
import { useMemo, useSyncExternalStore } from 'react'
import { newer } from '../tasks/model'

/** The account that is signed in. `admin`: of the whole site. `agent`: an agent that came with a person's key, not the person. */
export interface Me { id: string; name: string; email: string; admin: boolean; agent: boolean }
export interface Company { slug: string; name: string; role: Role }
/** What this company holds, kept up to date by a socket. `peopleAt` moves when somebody comes, goes or changes. `tasks` come a moment after the page. */
export interface Shelf { place: Company; places: Omit<Company, 'role'>[]; docs: DocInfo[]; agentKey: string; me: Me; peopleAt?: number; tasks?: Task[] }
const boot = JSON.parse(document.getElementById('boot')?.textContent || 'null') as Shelf | null
let shelf: Shelf = boot ?? { place: { slug: '', name: 'Nock', role: 'member' }, places: [], docs: [], agentKey: '', me: { id: '', name: 'Someone', email: '', admin: false, agent: false } }
const listeners = new Set<() => void>()
const listen = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }
export function setShelf(next: Partial<Shelf>) { shelf = { ...shelf, ...next }; listeners.forEach((f) => f()) }

// ——— where we are ———
const params = new URLSearchParams(location.search)
export const bare = params.get('view') === 'page'
/** Every address of this company starts with this: /acme */
export const home = shelf.place.slug && `/${shelf.place.slug}`
/** Files are written down as /f/name, whichever company they are in. */
export const fileUrl = (src: string) => (src.startsWith('/f/') ? home + src : src)
export const linkTo = (id: string, title: string) => home + docPath(id, title)
const here = () => (home && (location.pathname + '/').startsWith(`${home}/`) ? location.pathname.slice(home.length) || '/' : location.pathname)
// The key has done its work: it doesn't belong in the address bar, the history or a copied link.
if (params.has('key') || params.has('password')) {
  params.delete('key'); params.delete('password')
  history.replaceState(null, '', location.pathname + (params.size ? `?${params}` : '') + location.hash)
}

if (!bare && home) {
  const socket = new PartySocket({ host: location.host, basePath: `${home}/live/workspace/main`.slice(1) })
  /** Looks again at who we are here. Whoever may no longer come in gets the door. */
  const again = () => fetch(`${home}/api/me`).then(async (r) => { if (r.ok) setShelf(await r.json()); else if (r.status === 401 || r.status === 404) location.reload() }, () => {})
  socket.addEventListener('message', (e) => {
    try { const said = JSON.parse(e.data) as Partial<Shelf>; setShelf(said.tasks ? { ...said, tasks: newer(shelf.tasks, said.tasks) } : said); if (said.peopleAt) void again() } catch { /* not ours */ }
  })
  // The server shut this window: a new password, or the account is gone. Whoever may still come in stays.
  socket.addEventListener('close', (e) => { if ((e as CloseEvent).code === 4001) void again() })
}

export const useShelf = () => useSyncExternalStore(listen, () => shelf)
export const getShelf = () => shelf
export const useDoc = (id: string) => useShelf().docs.find((d) => d.id === id)
export const titleOf = (id: string) => shelf.docs.find((d) => d.id === id)?.title
export function useTree() {
  const { docs } = useShelf()
  return useMemo(() => {
    const live = docs.filter((d) => !d.trashedAt)
    const kids = new Map<string | null, DocInfo[]>()
    const ids = new Set(live.map((d) => d.id))
    for (const d of live) { const p = d.parent && ids.has(d.parent) ? d.parent : null; kids.set(p, [...(kids.get(p) ?? []), d]) }
    return kids
  }, [docs])
}

const walkers = new Set<() => void>()
const moved = () => walkers.forEach((f) => f())
addEventListener('popstate', moved)
/** Paths in here leave the company out: /open, /d/plan-x7k2m9pq. */
export function go(path: string, replace = false) {
  if (path === here() + location.search + location.hash) return
  history[replace ? 'replaceState' : 'pushState'](null, '', path === '/' ? home || '/' : home + path)
  moved()
}
export const usePath = () => useSyncExternalStore((f) => { walkers.add(f); return () => { walkers.delete(f) } }, here)
/** What comes after the ? in the address. */
export const useQuery = () => useSyncExternalStore((f) => { walkers.add(f); return () => { walkers.delete(f) } }, () => location.search)
export const openDoc = (id: string, hash = '') => go(docPath(id, titleOf(id) ?? '') + hash)
export const docAt = (path: string) => (path.startsWith('/d/') ? idFromSlug(path.slice(3)) : null)

export function ago(t: number) {
  const s = (Date.now() - t) / 1000
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  const d = new Date(t)
  const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5)
  if (days === 0) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  if (days === 1) return 'yesterday'
  if (days < 7) return d.toLocaleDateString([], { weekday: 'long' })
  return d.toLocaleDateString([], { day: 'numeric', month: 'short', ...(d.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) })
}

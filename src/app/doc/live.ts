/** One open document: its shared data, who else is in it, and what this person is doing with it. */
import type { Arrow, Meta, Note } from '@shared/types'
import type { Editor } from '@tiptap/core'
import { ySyncPluginKey } from '@tiptap/y-tiptap'
import { createContext, useCallback, useContext, useRef, useSyncExternalStore } from 'react'
import YProvider from 'y-partyserver/provider'
import * as Y from 'yjs'
import { bare, home } from '../lib/shelf'
import { me, tint } from '../lib/me'
import { store, type Store } from '../lib/store'
import type { Port } from './route'

export interface AgentEdit { from: number; to: number; by: string; at: number; why: string; seen: boolean }
export type Side = 'from' | 'to'
/** What an arrow being drawn has taken hold of. */
export type Grab =
  | { kind: 'words'; from: number; to: number; id?: string }
  | { kind: 'spot'; pos: number; at?: string }
export interface Aim {
  start: Grab | null
  /** Moving one end of an arrow that is there already. */
  moving?: { arrow: string; side: Side }
  /** The button is held: letting go places it. */
  held?: boolean
  /** Where the button that began it was pressed. */
  at?: { x: number; y: number }
}
export interface Person { id: number; name: string; agent: boolean }

export class Live {
  readonly doc = new Y.Doc()
  readonly provider: YProvider
  readonly meta: Y.Map<any>
  readonly arrows: Y.Map<Arrow>
  readonly notes: Y.Map<Note>
  editor: Editor | null = null

  synced = store(false)
  online = store(true)
  aim = store<Aim | null>(null)
  /** The arrow that is picked, and the one the pointer is on. */
  picked = store<string | null>(null)
  lit = store<string | null>(null)
  /** Just drawn: ask for its label. */
  naming = store<string | null>(null)
  note = store<string | null>(null)
  draft = store<{ id: string; quote: string } | null>(null)
  notesOpen = store(false)
  history = store(false)
  /** Goes up whenever something may have moved. */
  moved = store(0)

  constructor(readonly id: string) {
    this.meta = this.doc.getMap('meta')
    this.arrows = this.doc.getMap('arrows')
    this.notes = this.doc.getMap('notes')
    this.provider = new YProvider(location.host, id, this.doc, { prefix: `${home}/live/page/${id}` } as any)
    this.provider.on('sync', (on: boolean) => { if (on) this.synced.set(true) })
    this.provider.on('status', (s: { status: string }) => this.online.set(s.status === 'connected'))
    if (!bare) this.introduce()
  }
  introduce() { this.provider.awareness.setLocalStateField('user', { name: me(), color: tint(me()) }) }
  /** Changes made here can be undone together with the text. */
  change(f: () => void) { this.doc.transact(f, ySyncPluginKey) }
  setMeta(next: Partial<Meta>) { this.change(() => { for (const [k, v] of Object.entries(next)) v === undefined ? this.meta.delete(k) : this.meta.set(k, v) }) }
  setArrow(id: string, next: Partial<Arrow>) {
    const cur = this.arrows.get(id)
    if (cur) this.change(() => this.arrows.set(id, Object.fromEntries(Object.entries({ ...cur, ...next }).filter(([, v]) => v !== undefined && v !== '')) as unknown as Arrow))
  }
  setNote(id: string, next: Partial<Note>) {
    const cur = this.notes.get(id)
    if (cur) this.change(() => this.notes.set(id, { ...cur, ...next }))
  }
  close() { this.provider.destroy(); this.doc.destroy() }
}

export const LiveContext = createContext<Live>(null as any)
export const useLive = () => useContext(LiveContext)

/** A shared map as a plain object that changes when it does. */
export function useMap<T = any>(map: Y.Map<T>): Record<string, T> {
  const cache = useRef<{ map: Y.Map<T>; value: Record<string, T> } | null>(null)
  if (cache.current?.map !== map) cache.current = { map, value: map.toJSON() as any }
  const subscribe = useCallback((f: () => void) => {
    const see = () => { cache.current = { map, value: map.toJSON() as any }; f() }
    map.observeDeep(see)
    // Something may have come in between drawing and listening.
    if (JSON.stringify(map.toJSON()) !== JSON.stringify(cache.current!.value)) see()
    return () => map.unobserveDeep(see)
  }, [map])
  return useSyncExternalStore(subscribe, () => cache.current!.value)
}
export function usePeople(live: Live): Person[] {
  const cache = useRef<Person[]>([])
  const subscribe = useCallback((f: () => void) => {
      const see = () => {
        const next = [...live.provider.awareness.getStates()].filter(([id, s]: any) => id !== live.doc.clientID && s?.user).map(([id, s]: any) => ({ id, name: s.user.name as string, agent: !!s.user.agent }))
        if (JSON.stringify(next) !== JSON.stringify(cache.current)) { cache.current = next; f() }
      }
      live.provider.awareness.on('change', see)
      see()
      return () => live.provider.awareness.off('change', see)
  }, [live])
  return useSyncExternalStore(subscribe, () => cache.current)
}
export type { Port, Store }

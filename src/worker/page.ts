/**
 * One document, live. People's editors sync with it over a socket; agents change it as Markdown.
 * It saves itself, keeps versions, and tells the workspace what it says.
 */
import { initProseMirrorDoc, updateYFragment } from '@tiptap/y-tiptap'
import { getServerByName, type Connection, type ConnectionContext, type WSMessage } from 'partyserver'
import { YServer } from 'y-partyserver'
import * as Y from 'yjs'
import { docPath, shortId } from '../shared/id'
import { without } from '../shared/without'
import { addArrow, applyMarkdown, EditError, emptyDoc, markWords, prune, quoteOf, replaceText, summary, type ArrowAsk, type Edit } from '../shared/merge'
import { writeDoc } from '../shared/markdown/write'
import { schema } from '../shared/schema'
import { STATUS_LABEL, type DocData, type Json, type Meta, type Note, type Version } from '../shared/types'
import type { Env, Who } from './env'
import type { Kind } from './pass'
import { roomOf, seatOf } from './workspace'

const PIECE = 1_500_000
/** One person's changes within this time are one version. */
const SITTING = 10 * 60_000
const AGENT = Symbol('agent')

export interface Outcome { ok: true; changed: number; problems: string[]; version: string; path: string }
export interface Refusal { ok: false; status: number; error: string }

const pack = async (v: unknown) => new Response(new Blob([JSON.stringify(v)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()
const unpack = async (b: ArrayBuffer) => new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).json()
export const digest = async (text: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))).slice(0, 5).map((b) => b.toString(16).padStart(2, '0')).join('')

/** Markdown without its signs and addresses, for searching. */
const bare = (t: string) => t.replace(/^:::columns?\b.*$|^:::$/gm, '').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\{[#\w][^{}]*\}/g, '').replace(/^\s*(#{1,6}|>|:::\w*|```\w*)\s?/gm, '').replace(/[*`~=|]{1,3}|<\/?\w+>|\[!\w+\]/g, ' ')

export class Page extends YServer<Env> {
  static options = { hibernate: true }
  static callbackOptions = { debounceWait: 1200, debounceMaxWait: 8000 }
  private get db() { return this.ctx.storage.sql }
  private editors = new Set<string>()
  private leaving?: ReturnType<typeof setTimeout>

  async onLoad() {
    this.db.exec(`CREATE TABLE IF NOT EXISTS state (n INTEGER PRIMARY KEY, data BLOB);
      CREATE TABLE IF NOT EXISTS versions (n INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER, began INTEGER, by TEXT, agent INTEGER, why TEXT, data BLOB)`)
    const rows = this.db.exec<{ data: ArrayBuffer }>('SELECT data FROM state ORDER BY n').toArray()
    if (!rows.length) return
    const all = new Uint8Array(rows.reduce((n, r) => n + r.data.byteLength, 0))
    let at = 0
    for (const r of rows) { all.set(new Uint8Array(r.data), at); at += r.data.byteLength }
    Y.applyUpdate(this.document, all)
  }

  // ——— people ———

  onConnect(c: Connection, ctx: ConnectionContext) {
    const seat = seatOf(ctx)
    c.setState((s: any) => ({ ...s, ...seat }))
    return super.onConnect(c, ctx)
  }
  onMessage(c: Connection, message: WSMessage) {
    // Shut, but the other side hasn't let go yet: nothing it says counts.
    if ((c.state as any)?.out) return
    if (typeof message !== 'string') {
      const b = message instanceof ArrayBuffer ? new Uint8Array(message, 0, Math.min(2, message.byteLength)) : new Uint8Array(message.buffer, message.byteOffset, 2)
      if (b[0] === 0 && b[1] === 2) this.editors.add((c.state as any)?.name ?? 'Someone')
    }
    return super.onMessage(c, message)
  }

  /** Closes the windows of someone who may no longer come in. */
  async kick(person: string, only?: Kind) {
    for (const c of this.getConnections<any>()) if (c.state?.person === person && (!only || c.state.kind === only)) { c.setState((s: any) => ({ ...s, out: true })); c.close(4001, 'signed out') }
  }

  // ——— what it holds ———

  private get fragment() { return this.document.getXmlFragment('default') }
  private read(): DocData {
    const { doc } = initProseMirrorDoc(this.fragment, schema)
    const all = (name: string) => Object.fromEntries(this.document.getMap(name).entries()) as any
    const { agentEdit: _, ...meta } = all('meta')
    const json = JSON.parse(JSON.stringify(doc)) as Json // plain objects, so it can travel between objects
    return prune({ meta: { title: '', ...meta }, doc: { type: 'doc', content: json.content?.length ? json.content : [{ type: 'paragraph' }] }, arrows: all('arrows'), notes: all('notes') })
  }

  /** Makes the live document equal `next`, changing as little of it as possible. */
  private write(next: DocData) {
    const node = schema.nodeFromJSON(next.doc)
    node.check()
    this.document.transact(() => {
      const { mapping } = initProseMirrorDoc(this.fragment, schema)
      updateYFragment(this.document, this.fragment, node, { mapping, isOMark: new Map() } as any)
      const put = (name: string, want: Record<string, any>, keep: string[] = []) => {
        const map = this.document.getMap(name)
        for (const k of [...map.keys()]) if (!(k in want) && !keep.includes(k)) map.delete(k)
        for (const [k, v] of Object.entries(want)) if (JSON.stringify(map.get(k)) !== JSON.stringify(v)) map.set(k, v)
      }
      put('meta', next.meta, ['agentEdit'])
      put('arrows', next.arrows)
      put('notes', next.notes)
    }, AGENT)
  }

  // ——— saving ———

  async onSave() {
    const by = [...this.editors]
    this.editors.clear()
    await this.save({ name: by.join(', ') || 'Someone', agent: false }, '')
  }
  private async save(who: Who, why: string) {
    const all = Y.encodeStateAsUpdate(this.document)
    this.ctx.storage.transactionSync(() => {
      this.db.exec('DELETE FROM state')
      for (let n = 0; n * PIECE < all.byteLength; n++) this.db.exec('INSERT INTO state (n, data) VALUES (?, ?)', n, all.slice(n * PIECE, (n + 1) * PIECE))
    })
    const data = this.read()
    const packed = await pack(data)
    const last = this.db.exec<any>('SELECT n, at, began, by, agent, data FROM versions ORDER BY n DESC LIMIT 1').toArray()[0]
    const text = writeDoc(data)
    // A page nobody has written on yet is no version.
    if (!last && !data.meta.title && text.trim() === '# Untitled') return 0
    const old = last && ((await unpack(last.data)) as DocData)
    if (old && writeDoc(old) === text && JSON.stringify(old.notes) === JSON.stringify(data.notes)) return last.n as number
    const now = Date.now()
    if (last && !who.agent && !last.agent && last.by === who.name && now - last.began < SITTING) this.db.exec('UPDATE versions SET at = ?, data = ? WHERE n = ?', now, packed, last.n)
    else this.db.exec('INSERT INTO versions (at, began, by, agent, why, data) VALUES (?, ?, ?, ?, ?, ?)', now, now, who.name, who.agent ? 1 : 0, why.slice(0, 200), packed)
    this.db.exec('DELETE FROM versions WHERE n <= (SELECT MAX(n) FROM versions) - 300')
    const { items, links } = summary(data)
    const [room, id] = roomOf(this.name)
    const shelf = await getServerByName(this.env.Workspace, room)
    await shelf.index(id, { title: data.meta.title, status: data.meta.status ?? 'draft', body: bare(text.slice(text.indexOf('\n') + 1)), by: who.name, items, links })
    return this.db.exec<{ n: number }>('SELECT MAX(n) n FROM versions').one().n
  }

  // ——— agents ———

  private async change(who: Who, why: string, make: (cur: DocData) => { next: DocData; problems?: string[]; changed: number }, aside = false): Promise<Outcome | Refusal> {
    try {
      if (this.editors.size) await this.onSave()
      const cur = this.read()
      const before = await this.save({ name: 'Someone', agent: false }, '')
      const { next, problems = [], changed } = make(cur)
      this.write(next)
      const after = await this.save(who, why)
      if (after !== before) {
        const meta = this.document.getMap('meta')
        const seen = meta.get('agentEdit') as any
        const going = seen && !seen.seen && seen.to === before
        const from = going ? seen.from : before
        // Notes show in the margin; only changes to the page ask to be looked at.
        if (going || !aside) this.document.transact(() => meta.set('agentEdit', { from, to: after, by: who.name, at: Date.now(), why: aside ? seen.why : why, seen: false }), AGENT)
      }
      this.appear(who.name)
      const title = next.meta.title
      return { ok: true, changed, problems, version: await digest(writeDoc(this.read())), path: docPath(roomOf(this.name)[1], title) }
    } catch (e) {
      if (e instanceof EditError) return { ok: false, status: 422, error: e.message }
      console.error(e)
      return { ok: false, status: 400, error: `That couldn't be used: ${e instanceof Error ? e.message : e}` }
    }
  }

  /** Shows the agent among the people here, for a little while. */
  private appear(name: string) {
    this.document.awareness.setLocalState({ user: { name, agent: true } })
    clearTimeout(this.leaving)
    this.leaving = setTimeout(() => this.document.awareness.setLocalState(null), 15_000)
  }

  async data(): Promise<DocData> { return this.read() }
  async markdown(titles: Record<string, string> = {}): Promise<{ text: string; version: string; data: DocData }> {
    const data = this.read()
    return { text: writeDoc(data, (id) => titles[id]), version: await digest(writeDoc(data)), data }
  }
  async edit(edits: Edit[], who: Who, why: string, origin: string) {
    return this.change(who, why || '', (cur) => applyMarkdown(cur, replaceText(writeDoc(cur), edits), { origin }))
  }
  async replace(markdown: string, who: Who, why: string, origin: string, version?: string) {
    if (version && version !== (await digest(writeDoc(this.read())))) return { ok: false, status: 409, error: 'The document changed since you read it. Read it again and redo your changes, or send small edits instead.' } as Refusal
    return this.change(who, why || 'Rewrote the page', (cur) => applyMarkdown(cur, markdown, { origin }))
  }
  async point(asks: ArrowAsk[], who: Who) {
    return this.change(who, asks.length > 1 ? `Drew ${asks.length} arrows` : 'Drew an arrow', (cur) => ({ next: asks.reduce((d, a) => addArrow(d, a).next, cur), changed: asks.length }))
  }
  async note(ask: { quote?: string; text: string; agent?: boolean }, who: Who) {
    return this.change(who, 'Left a note', (cur) => {
      const id = shortId()
      const note: Note = { id, by: who.name, at: Date.now(), text: ask.text, ...(ask.quote && { quote: ask.quote }), ...(ask.agent && { agent: true }) }
      return { next: { ...cur, doc: ask.quote ? markWords(cur.doc, ask.quote, { type: 'note', id }) : cur.doc, notes: { ...cur.notes, [id]: note } }, changed: 1 }
    }, true)
  }
  async answer(id: string, ask: { done?: boolean; reply?: string }, who: Who) {
    return this.change(who, ask.done ? 'Finished a note' : 'Answered a note', (cur) => {
      const note = cur.notes[id]
      if (!note) throw new EditError(`There is no note "${id}".`)
      const next: Note = { ...note, ...(ask.done !== undefined && { done: ask.done }), ...(ask.reply && { replies: [...(note.replies ?? []), { by: who.name, at: Date.now(), text: ask.reply }] }) }
      return { next: { ...cur, notes: { ...cur.notes, [id]: next } }, changed: 1 }
    }, true)
  }

  // ——— versions ———

  async versions(): Promise<Version[]> {
    return this.db.exec<any>('SELECT n, at, by, agent, why FROM versions ORDER BY n DESC').toArray().map((v) => ({ ...v, agent: !!v.agent }))
  }
  async version(n: number): Promise<DocData | null> {
    const row = this.db.exec<{ data: ArrayBuffer }>('SELECT data FROM versions WHERE n = ?', n).toArray()[0]
    return row ? ((await unpack(row.data)) as DocData) : null
  }
  /** Goes back to a version. The present one stays in the list. */
  async restore(n: number, who: Who): Promise<boolean> {
    const old = await this.version(n)
    if (!old) return false
    await this.onSave()
    this.write({ ...old, notes: { ...old.notes, ...this.read().notes } })
    this.document.getMap('meta').delete('agentEdit')
    await this.save(who, 'Went back to an earlier version')
    return true
  }
  /** Takes back what an agent did and leaves what people wrote since. */
  async takeBack(who: Who): Promise<boolean> {
    const mark = this.document.getMap('meta').get('agentEdit') as any
    const [before, after] = mark ? [mark.from ? await this.version(mark.from) : emptyDoc(), await this.version(mark.to)] : [null, null]
    if (!before || !after) return false
    if (this.editors.size) await this.onSave()
    const cur = this.read()
    if (writeDoc(cur) === writeDoc(after)) this.write({ ...before, notes: before.notes })
    else {
      const text = without(writeDoc(cur), writeDoc(after), writeDoc(before))
      if (text === null) return false
      this.write(applyMarkdown(cur, text).next)
    }
    this.document.getMap('meta').delete('agentEdit')
    await this.save(who, `Took back ${mark.by}’s changes`)
    return true
  }
  /** A page an agent has just made isn't a change to look over. */
  async settle() { this.document.getMap('meta').delete('agentEdit') }
  async wipe() { await this.ctx.storage.deleteAll(); this.document.destroy(); for (const c of this.getConnections()) c.close(4004, 'gone') }
}

/** The notes an agent should see, after the text and out of its way. */
export function notesFor(data: DocData): string {
  const safe = (t: string) => t.replace(/--+>/g, '→').replace(/\s+/g, ' ')
  const line = (n: Note) => `- ${n.id}${n.quote ? `, on "${safe(quoteOf(data.doc, n.id) || n.quote).slice(0, 120)}"` : ''}: ${safe(n.text)} (${n.by})${(n.replies ?? []).map((r) => `\n  - ${r.by}: ${safe(r.text)}`).join('')}`
  const open = Object.values(data.notes).filter((n) => !n.done).sort((a, b) => a.at - b.at)
  const [mine, team] = [open.filter((n) => n.agent), open.filter((n) => !n.agent)]
  return [mine.length ? `Notes for you to act on:\n${mine.map(line).join('\n')}` : '', team.length ? `The team's own comments:\n${team.map(line).join('\n')}` : ''].filter(Boolean).join('\n')
}
export { STATUS_LABEL }
export type { Meta }

/** One company's shelf: which documents there are and what they say, for search. Who may look is `accounts.ts`. */
import { getServerByName, Server, type Connection, type ConnectionContext } from 'partyserver'
import { docId } from '../shared/id'
import type { DocInfo, Status, Task, TaskAsk, TaskStatus } from '../shared/types'
import type { Env } from './env'
import type { Page } from './page'
import type { Kind } from './pass'
import { createTask, deleteTask, findTask, listTasks, moveTask, setUp, unlinkDocs, updateTask, type Done, type Sql, type TaskFilter } from './tasks'

/** The name of a document's own object. The first company's are bare: they were there before there were several. */
export const pageRoom = (room: string, id: string) => (room === 'main' ? id : `${room}.${id}`)
export const roomOf = (name: string): [room: string, id: string] => { const at = name.indexOf('.'); return at < 0 ? ['main', name] : [name.slice(0, at), name.slice(at + 1)] }

export interface Found { id: string; title: string; status: Status; snippet: string }
export interface OpenItem { doc: string; title: string; kind: 'question' | 'todo' | 'note'; text: string; agent: boolean }
export interface Indexed { title: string; status: Status; body: string; by: string; links: string[]; items: { kind: string; text: string; agent?: boolean }[] }

/** Whose window a socket is. The Worker writes it on the request, the browser can't. */
export interface Seat { person: string; kind: Kind; name: string }
export const seatOf = (ctx: ConnectionContext): Seat => {
  const h = ctx.request.headers
  return { person: h.get('x-nock-person') ?? '', kind: h.get('x-nock-kind') === 'p' ? 'p' : 'k', name: decodeURIComponent(h.get('x-nock-name') ?? '') || 'Someone' }
}

export class Workspace extends Server<Env> {
  static options = { hibernate: true }
  private get db() { return this.ctx.storage.sql }
  private get rows() { return this.ctx.storage.sql as unknown as Sql }

  async onStart() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS docs (
        id TEXT PRIMARY KEY, title TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'draft', parent TEXT, pos REAL NOT NULL,
        updatedAt INTEGER NOT NULL, updatedBy TEXT NOT NULL DEFAULT '', createdAt INTEGER NOT NULL, trashedAt INTEGER);
      CREATE VIRTUAL TABLE IF NOT EXISTS words USING fts5(id UNINDEXED, title, body, tokenize = 'unicode61 remove_diacritics 2');
      CREATE TABLE IF NOT EXISTS links (src TEXT, dst TEXT, PRIMARY KEY (src, dst));
      CREATE TABLE IF NOT EXISTS items (doc TEXT, n INTEGER, kind TEXT, text TEXT, agent INTEGER, PRIMARY KEY (doc, n));
    `)
    setUp(this.rows)
  }

  // ——— windows ———

  /** Closes someone's open windows here. Whoever may still come in is back in a second. */
  async kick(person: string, only?: Kind) {
    for (const c of this.getConnections<Seat>()) if (c.state?.person === person && (!only || c.state.kind === only)) c.close(4001, 'signed out')
    await this.each((page) => page.kick(person, only))
  }
  /** Open windows look again at who they are and who else is here. */
  async nudge() { this.broadcast(JSON.stringify({ peopleAt: Date.now() })) }
  /** The whole company goes: every document, every picture. */
  async wipe() {
    for (const c of this.getConnections()) c.close(4001, 'gone')
    await this.each((page) => page.wipe())
    await this.env.Files.get(this.env.Files.idFromName(this.name)).wipe()
    await this.ctx.storage.deleteAll()
  }
  private async each(f: (page: DurableObjectStub<Page>) => Promise<unknown>) {
    const docs = this.db.exec<{ id: string }>('SELECT id FROM docs').toArray()
    for (let n = 0; n < docs.length; n += 20) for (const r of await Promise.allSettled(docs.slice(n, n + 20).map(async (d) => f(await getServerByName(this.env.Page, pageRoom(this.name, d.id)) as any)))) if (r.status === 'rejected') console.error(r.reason)
  }

  // ——— documents ———

  async docs(): Promise<DocInfo[]> {
    return this.db.exec(`SELECT d.*, (SELECT COUNT(*) FROM items i WHERE i.doc = d.id AND i.kind = 'question') questions,
      (SELECT COUNT(*) FROM items i WHERE i.doc = d.id AND i.kind = 'todo') todos, (SELECT COUNT(*) FROM items i WHERE i.doc = d.id AND i.kind = 'note') notes
      FROM docs d ORDER BY pos`).toArray() as unknown as DocInfo[]
  }
  async doc(id: string) { return (await this.docs()).find((d) => d.id === id) ?? null }

  async create(ask: { id?: string; title?: string; parent?: string | null; by: string }): Promise<DocInfo> {
    const id = ask.id ?? docId()
    const parent = ask.parent && (await this.doc(ask.parent)) ? ask.parent : null
    const last = this.db.exec<{ p: number | null }>('SELECT MAX(pos) p FROM docs WHERE parent IS ? AND trashedAt IS NULL', parent).one().p ?? 0
    const now = Date.now()
    this.db.exec('INSERT INTO docs (id, title, parent, pos, updatedAt, updatedBy, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)', id, ask.title ?? '', parent, last + 1, now, ask.by, now)
    this.db.exec('INSERT INTO words (id, title, body) VALUES (?, ?, ?)', id, ask.title ?? '', '')
    this.tell()
    return (await this.doc(id))!
  }

  /** Called by a document each time it saves. */
  async index(id: string, d: Indexed) {
    this.db.exec('UPDATE docs SET title = ?, status = ?, updatedAt = ?, updatedBy = ? WHERE id = ?', d.title, d.status, Date.now(), d.by, id)
    this.db.exec('DELETE FROM words WHERE id = ?', id)
    this.db.exec('INSERT INTO words (id, title, body) VALUES (?, ?, ?)', id, d.title, d.body)
    this.db.exec('DELETE FROM links WHERE src = ?', id)
    for (const to of d.links) if (to !== id) this.db.exec('INSERT OR IGNORE INTO links (src, dst) VALUES (?, ?)', id, to)
    this.db.exec('DELETE FROM items WHERE doc = ?', id)
    d.items.slice(0, 200).forEach((it, n) => this.db.exec('INSERT INTO items (doc, n, kind, text, agent) VALUES (?, ?, ?, ?, ?)', id, n, it.kind, it.text.slice(0, 400), it.agent ? 1 : 0))
    this.tell()
  }

  /** Puts a document under another one, between two neighbours. Never under itself. */
  async move(id: string, parent: string | null, before: string | null) {
    for (let p = parent; p; p = this.db.exec<{ parent: string | null }>('SELECT parent FROM docs WHERE id = ?', p).toArray()[0]?.parent ?? null) if (p === id) return false
    const kin = this.db.exec<{ id: string }>('SELECT id FROM docs WHERE parent IS ? AND id != ? ORDER BY pos', parent, id).toArray().map((r) => r.id)
    const at = before ? kin.indexOf(before) : -1
    kin.splice(at < 0 ? kin.length : at, 0, id)
    this.db.exec('UPDATE docs SET parent = ? WHERE id = ?', parent, id)
    kin.forEach((k, n) => this.db.exec('UPDATE docs SET pos = ? WHERE id = ?', n + 1, k))
    this.tell()
    return true
  }

  private family(id: string): string[] {
    return [id, ...this.db.exec<{ id: string }>('SELECT id FROM docs WHERE parent = ?', id).toArray().flatMap((r) => this.family(r.id))]
  }
  async trash(id: string, on: boolean) {
    const at = on ? Date.now() : null
    for (const d of this.family(id)) this.db.exec('UPDATE docs SET trashedAt = ? WHERE id = ?', at, d)
    if (!on) {
      const up = this.db.exec<{ t: number | null }>('SELECT p.trashedAt t FROM docs d JOIN docs p ON p.id = d.parent WHERE d.id = ?', id).toArray()[0]
      if (up?.t) this.db.exec('UPDATE docs SET parent = NULL WHERE id = ?', id)
    }
    this.tell()
  }
  /** Gone for good. Only from the trash. Answers which documents to wipe. */
  async forget(id: string): Promise<string[]> {
    const doc = await this.doc(id)
    if (!doc?.trashedAt) return []
    const ids = this.family(id)
    for (const d of ids) for (const q of ['DELETE FROM docs WHERE id = ?', 'DELETE FROM words WHERE id = ?', 'DELETE FROM links WHERE src = ?', 'DELETE FROM items WHERE doc = ?']) this.db.exec(q, d)
    unlinkDocs(this.rows, ids)
    this.tell()
    this.tellTasks()
    return ids
  }

  async search(q: string, limit = 12): Promise<Found[]> {
    const terms = q.match(/[\p{L}\p{N}]+/gu)?.map((t) => `"${t}"*`)
    if (!terms) return []
    const run = (match: string) => this.db.exec(`SELECT w.id, w.title, d.status, snippet(words, 2, '\u0002', '\u0003', '…', 18) snippet FROM words w JOIN docs d ON d.id = w.id
      WHERE words MATCH ? AND d.trashedAt IS NULL ORDER BY bm25(words, 0, 8, 1) LIMIT ?`, match, limit).toArray() as unknown as Found[]
    const all = run(terms.join(' '))
    return all.length || terms.length < 2 ? all : run(terms.join(' OR '))
  }
  async backlinks(id: string) {
    return this.db.exec('SELECT d.id, d.title FROM links l JOIN docs d ON d.id = l.src WHERE l.dst = ? AND d.trashedAt IS NULL ORDER BY d.title', id).toArray() as unknown as { id: string; title: string }[]
  }
  async open(): Promise<OpenItem[]> {
    return this.db.exec(`SELECT i.doc, d.title, i.kind, i.text, i.agent FROM items i JOIN docs d ON d.id = i.doc WHERE d.trashedAt IS NULL ORDER BY d.updatedAt DESC, i.n`).toArray().map((r: any) => ({ ...r, agent: !!r.agent })) as OpenItem[]
  }

  // ——— tasks ———

  async tasks(f: TaskFilter = {}): Promise<Task[]> { return listTasks(this.rows, f) }
  async task(ref: string): Promise<Task | null> { return findTask(this.rows, ref) }
  async createTask(ask: TaskAsk, by: string) { return this.told(createTask(this.rows, ask, by)) }
  async updateTask(ref: string, ask: TaskAsk, by: string) { return this.told(updateTask(this.rows, ref, ask, by)) }
  async moveTask(ref: string, status: TaskStatus, before: string | null, by: string) { return this.told(moveTask(this.rows, ref, status, before, by)) }
  async deleteTask(ref: string) { return this.told(deleteTask(this.rows, ref)) }
  private told<T>(r: Done<T>) { if (r.ok) this.tellTasks(); return r }

  // ——— everyone looking ———

  private async tell(to?: Connection) {
    const text = JSON.stringify({ docs: await this.docs() })
    if (to) to.send(text)
    else this.broadcast(text)
  }
  /** The board, for every open window. Trashed tasks are only on request. */
  private tellTasks(to?: Connection) {
    const text = JSON.stringify({ tasks: listTasks(this.rows) })
    if (to) to.send(text)
    else this.broadcast(text)
  }
  onConnect(c: Connection, ctx: ConnectionContext) { c.setState(seatOf(ctx)); this.tell(c); this.tellTasks(c) }
}

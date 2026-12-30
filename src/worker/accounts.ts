/** The one register: accounts, companies, who is in which, and the links that let people in. No documents here. */
import { DurableObject } from 'cloudflare:workers'
import { getServerByName } from 'partyserver'
import { docId } from '../shared/id'
import { isEmail, SHORTEST, slugFor, tidyEmail, tidyName } from './names'
import type { Env } from './env'
import { same, type Kind } from './pass'

/** `admin`: of the whole site. That is one person, named by ADMIN_EMAIL. */
export interface Person { id: string; email: string; name: string; admin: boolean; round: number }
/** A company as one of its people sees it. `room` names its storage, `slug` its address. */
export interface Place { id: string; room: string; slug: string; name: string; role: Role; agentKey: string }
export type Role = 'owner' | 'admin' | 'member'
export interface Account { person: Person; places: Place[] }
export interface Listed { id: string; email: string; name: string; role: Role }
export interface Invite { code: string; email: string; until: number }
/** An account as the admin of the site sees it. `alone`: nobody else is in that company. */
export interface Known { id: string; email: string; name: string; admin: boolean; companies: { slug: string; name: string; role: Role; alone: boolean }[] }
/** What the admin's panel shows. `role`: the admin's own in that company, if any. `into`: the company an invite is for. */
export interface Site { people: Known[]; companies: { slug: string; name: string; role: Role | null }[]; invites: (Invite & { into: string })[] }
export interface Link { kind: 'setup' | 'account' | 'company' | 'password'; email: string; name: string; known: boolean; company: string; by: string }
export type Said<T = {}> = ({ ok: true } & T) | { ok: false; say: string }

const WEEK = 7 * 24 * 3600_000
const TRIES = 12
const WINDOW = 10 * 60_000
const MOST = 30

const no = (say: string) => ({ ok: false as const, say })
const random = (bytes = 18) => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(bytes)))).replace(/[+/=]/g, (c) => ({ '+': '-', '/': '_', '=': '' })[c]!)
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('')
const digest = async (t: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))
async function hash(password: string, salt: string) {
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits'])
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: 100_000 }, key, 256))
}

export class Accounts extends DurableObject<Env> {
  private db = this.ctx.storage.sql
  private tries = new Map<string, { n: number; until: number }>()

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS people (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL, round INTEGER NOT NULL DEFAULT 1, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS companies (room TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS members (id TEXT PRIMARY KEY, person TEXT NOT NULL, room TEXT NOT NULL, role TEXT NOT NULL, agentKey TEXT NOT NULL UNIQUE, at INTEGER NOT NULL, UNIQUE (person, room));
      CREATE TABLE IF NOT EXISTS invites (code TEXT PRIMARY KEY, kind TEXT NOT NULL, email TEXT NOT NULL, room TEXT NOT NULL DEFAULT '', by TEXT NOT NULL, until INTEGER NOT NULL, UNIQUE (kind, email, room));
      CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT NOT NULL);
    `)
    if (!this.get('secret')) this.set('secret', random(32))
  }
  private one<T = any>(q: string, ...v: any[]): T | undefined { return this.db.exec<any>(q, ...v).toArray()[0] }
  private many<T = any>(q: string, ...v: any[]): T[] { return this.db.exec<any>(q, ...v).toArray() }
  private get(k: string) { return this.one('SELECT v FROM settings WHERE k = ?', k)?.v as string | undefined }
  private set(k: string, v: string) { this.db.exec('INSERT INTO settings (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v', k, v) }
  private get boss() { return tidyEmail(this.env.ADMIN_EMAIL) }

  // ——— for the Worker ———

  async secret() { return this.get('secret')! }
  async empty() { return !this.one('SELECT id FROM people LIMIT 1') }
  async account(id: string): Promise<Account | null> {
    const p = this.one('SELECT id, email, name, round FROM people WHERE id = ?', id)
    return p ? { person: { ...p, admin: p.email === this.boss }, places: this.many<Place>('SELECT m.id, m.room, c.slug, c.name, m.role, m.agentKey FROM members m JOIN companies c ON c.room = m.room WHERE m.person = ? ORDER BY m.at', id) } : null
  }
  private async through(m: { id: string; person: string } | undefined) {
    const a = m && (await this.account(m.person))
    const place = a?.places.find((p) => p.id === m!.id)
    return a && place ? { account: a, place } : null
  }
  /** An agent's key belongs to one person in one company. */
  async byKey(key: string) { return this.through(this.one('SELECT id, person FROM members WHERE agentKey = ?', key)) }
  async byMember(id: string) { return this.through(this.one('SELECT id, person FROM members WHERE id = ?', id)) }

  // ——— links ———

  /** Who a link is for. Looking doesn't use it up: chat apps open links by themselves. */
  async peek(code: string): Promise<Link | null> {
    const i = this.one('SELECT * FROM invites WHERE code = ? AND until > ?', code, Date.now())
    const setup = !i && (this.env.SETUP_KEY ?? '').length >= 20 && isEmail(this.boss) && same(code, this.env.SETUP_KEY) && this.get('setupUsed') !== (await digest(code))
    if (!i && !setup) return null
    const email = i ? i.email : this.boss
    const p = this.one('SELECT name FROM people WHERE email = ?', email)
    return {
      kind: i?.kind ?? 'setup', email, name: p?.name ?? '', known: !!p,
      company: i?.room ? (this.one('SELECT name FROM companies WHERE room = ?', i.room)?.name ?? '') : '',
      by: i ? (this.one('SELECT name FROM people WHERE id = ?', i.by)?.name ?? '') : '',
    }
  }
  private link(kind: 'account' | 'company' | 'password', email: string, room: string, by: string) {
    const code = random(24)
    this.db.exec('INSERT OR REPLACE INTO invites (code, kind, email, room, by, until) VALUES (?, ?, ?, ?, ?, ?)', code, kind, email, room, by, Date.now() + WEEK)
    return code
  }
  /** Makes an account, or gives one a new password. An invite alone never opens an account that is there: see `accept`. */
  async join(code: string, name: string, password: string): Promise<Said<{ id: string; slug: string }>> {
    name = tidyName(name)
    if (!name) return no('Write your name, so the others know who you are.')
    if (password.length < SHORTEST) return no(`Use at least ${SHORTEST} characters.`)
    const salt = random()
    const hashed = await hash(password, salt)
    const used = await digest(code)
    const link = await this.peek(code) // only now: two people may have pressed the button at once
    if (!link) return no('This link has been used or is too old. Ask for a new one.')
    let id = this.one('SELECT id FROM people WHERE email = ?', link.email)?.id as string | undefined
    if (id) {
      if (link.kind !== 'setup' && link.kind !== 'password') return no('You have an account already. Use its password.')
      this.db.exec('UPDATE people SET name = ?, salt = ?, hash = ?, round = round + 1 WHERE id = ?', name, salt, hashed, id)
      this.shut(id)
    } else {
      if (link.kind === 'password') return no('This account is gone.')
      id = docId()
      this.db.exec('INSERT INTO people (id, email, name, salt, hash, at) VALUES (?, ?, ?, ?, ?, ?)', id, link.email, name, salt, hashed, Date.now())
    }
    if (link.kind === 'setup') this.set('setupUsed', used)
    return { ok: true, id, slug: this.use(code, id) }
  }
  /** Somebody who has an account, and has shown it, takes an invite. */
  async accept(code: string, person: string): Promise<Said<{ id: string; slug: string }>> {
    const link = await this.peek(code)
    if (!link || link.kind === 'setup' || link.kind === 'password') return no('This link has been used or is too old. Ask for a new one.')
    if (this.one('SELECT email FROM people WHERE id = ?', person)?.email !== link.email) return no('This invite is for somebody else.')
    return { ok: true, id: person, slug: this.use(code, person) }
  }
  private use(code: string, person: string): string {
    const i = this.one('SELECT kind, email, room FROM invites WHERE code = ?', code)
    this.db.exec('DELETE FROM invites WHERE code = ?', code)
    if (i) this.db.exec(`DELETE FROM invites WHERE email = ? AND kind IN ('account', 'password')`, i.email)
    const c = i?.room ? this.one('SELECT room, slug FROM companies WHERE room = ?', i.room) : undefined
    if (!c) return ''
    this.seat(person, c.room, 'member')
    this.nudge(c.room)
    return c.slug
  }
  private seat(person: string, room: string, role: Role) {
    this.db.exec('INSERT OR IGNORE INTO members (id, person, room, role, agentKey, at) VALUES (?, ?, ?, ?, ?, ?)', docId(), person, room, role, `ak_${random(21)}`, Date.now())
  }

  // ——— passwords ———

  /** Counts first and forgives after, so many tries at once don't slip through. */
  private held(who: string, most: number) {
    const now = Date.now()
    if (this.tries.size > 5000) for (const [k, t] of this.tries) if (t.until < now) this.tries.delete(k)
    const t = this.tries.get(who)
    if (!t || t.until < now) { this.tries.set(who, { n: 1, until: now + WINDOW }); return false }
    return ++t.n > most
  }
  async enter(email: string, password: string, from: string): Promise<{ id: string } | 'no' | 'wait'> {
    email = tidyEmail(email)
    const [here, them] = [`from ${from}`, `to ${email}`]
    const [a, b] = [this.held(here, TRIES), this.held(them, TRIES * 4)]
    if (a || b) return 'wait'
    const p = this.one('SELECT id, salt, hash FROM people WHERE email = ?', email)
    // The same work for an address nobody has, so the answer doesn't come sooner.
    const right = same(await hash(password, p?.salt ?? 'nobody'), p?.hash ?? '')
    if (!p || !right) return 'no'
    this.tries.delete(here); this.tries.delete(them)
    return { id: p.id }
  }
  async setPassword(id: string, old: string, next: string, from: string): Promise<Said> {
    if (next.length < SHORTEST) return no(`Use at least ${SHORTEST} characters.`)
    const answer = await this.enter(this.one('SELECT email FROM people WHERE id = ?', id)?.email ?? '', old, from)
    if (answer === 'wait') return no('Too many tries. Wait ten minutes.')
    if (answer === 'no') return no('Your present password isn’t right.')
    const salt = random()
    this.db.exec('UPDATE people SET salt = ?, hash = ?, round = round + 1 WHERE id = ?', salt, await hash(next, salt), id)
    // This browser gets its new pass first, then every window opened with the old password closes.
    this.shut(id, 1500)
    return { ok: true }
  }

  // ——— one person ———

  async rename(id: string, name: string) {
    if (tidyName(name)) this.db.exec('UPDATE people SET name = ? WHERE id = ?', tidyName(name), id)
    for (const m of this.many('SELECT room FROM members WHERE person = ?', id)) this.nudge(m.room)
  }
  async newAgentKey(member: string) {
    const key = `ak_${random(21)}`
    this.db.exec('UPDATE members SET agentKey = ? WHERE id = ?', key, member)
    const m = this.one('SELECT person, room FROM members WHERE id = ?', member)
    if (m) this.ctx.waitUntil(this.kick(m.room, m.person, 'k'))
    return key
  }

  // ——— companies ———

  /** The site admin's first one takes over the documents from before there were companies. */
  async found(person: string, name: string): Promise<Said<{ room: string; slug: string }>> {
    name = tidyName(name)
    if (!name) return no('Give it a name.')
    if (this.many(`SELECT id FROM members WHERE person = ? AND role = 'owner'`, person).length >= MOST) return no(`${MOST} companies is the most one person can have.`)
    const first = !this.get('mainTaken') && this.one('SELECT email FROM people WHERE id = ?', person)?.email === this.boss
    if (first) this.set('mainTaken', '1')
    const room = first ? 'main' : docId()
    const slug = slugFor(name, (s) => !!this.one('SELECT room FROM companies WHERE slug = ?', s))
    this.db.exec('INSERT INTO companies (room, slug, name, at) VALUES (?, ?, ?, ?)', room, slug, name, Date.now())
    this.seat(person, room, 'owner')
    return { ok: true, room, slug }
  }
  async renameCompany(room: string, name: string) { if (tidyName(name)) this.db.exec('UPDATE companies SET name = ? WHERE room = ?', tidyName(name), room); this.nudge(room) }
  /** For good, with every document and picture. */
  async close(room: string, name: string): Promise<Said> {
    const c = this.one('SELECT name FROM companies WHERE room = ?', room)
    if (!c || c.name.trim().toLowerCase() !== tidyName(name).toLowerCase()) return no('That isn’t its name.')
    await this.raze(room)
    return { ok: true }
  }
  private async raze(room: string) {
    for (const q of ['DELETE FROM companies WHERE room = ?', 'DELETE FROM members WHERE room = ?', 'DELETE FROM invites WHERE room = ?']) this.db.exec(q, room)
    await (await this.shelf(room)).wipe()
  }

  /** Only names: what anyone in the company may see of the others. */
  async members(room: string): Promise<{ id: string; name: string }[]> {
    return this.many('SELECT p.id, p.name FROM members m JOIN people p ON p.id = m.person WHERE m.room = ? ORDER BY p.name COLLATE NOCASE', room)
  }
  async list(room: string): Promise<{ people: Listed[]; invites: Invite[] }> {
    this.db.exec('DELETE FROM invites WHERE until < ?', Date.now())
    return {
      people: this.many<Listed>('SELECT p.id, p.email, p.name, m.role FROM members m JOIN people p ON p.id = m.person WHERE m.room = ? ORDER BY m.at', room),
      invites: this.many<Invite>(`SELECT code, email, until FROM invites WHERE kind = 'company' AND room = ? ORDER BY until DESC`, room),
    }
  }
  async invite(room: string, email: string, by: string): Promise<Said<{ code: string }>> {
    email = tidyEmail(email)
    if (!isEmail(email)) return no('That isn’t an email address.')
    if (this.one('SELECT m.id FROM members m JOIN people p ON p.id = m.person WHERE m.room = ? AND p.email = ?', room, email)) return no('This person is here already.')
    const code = this.link('company', email, room, by)
    this.nudge(room)
    return { ok: true, code }
  }
  async uninvite(room: string, code: string) { this.db.exec('DELETE FROM invites WHERE code = ? AND room = ?', code, room); this.nudge(room) }
  private role(room: string, person: string) { return this.one('SELECT role FROM members WHERE room = ? AND person = ?', room, person)?.role as Role | undefined }
  /** Only the owner can hand the company over, and is an admin afterwards. */
  async setRole(room: string, person: string, role: Role, by: string): Promise<Said> {
    const now = this.role(room, person)
    if (!now) return no('This person isn’t here.')
    if (now === 'owner') return no('The owner has to hand the company over first.')
    if (role === 'owner') {
      if (this.role(room, by) !== 'owner') return no('Only the owner can do that.')
      this.db.exec(`UPDATE members SET role = 'admin' WHERE room = ? AND person = ?`, room, by)
    }
    this.db.exec('UPDATE members SET role = ? WHERE room = ? AND person = ?', role, room, person)
    if (role === 'member') this.db.exec('DELETE FROM invites WHERE room = ? AND by = ?', room, person)
    this.nudge(room)
    return { ok: true }
  }
  async remove(room: string, person: string): Promise<Said> {
    const now = this.role(room, person)
    if (!now) return no('This person isn’t here.')
    if (now === 'owner') return no('The owner can’t leave. Hand the company over first, or delete it.')
    this.db.exec('DELETE FROM members WHERE room = ? AND person = ?', room, person)
    this.db.exec('DELETE FROM invites WHERE room = ? AND by = ?', room, person)
    await this.kick(room, person)
    this.nudge(room)
    return { ok: true }
  }

  // ——— the whole site ———

  /** Accounts and the names of companies, never what is in them. */
  async everyone(me: string): Promise<Site> {
    this.db.exec('DELETE FROM invites WHERE until < ?', Date.now())
    return {
      people: this.many('SELECT id, email, name FROM people ORDER BY at').map((p) => ({
        ...p, admin: p.email === this.boss,
        companies: this.many('SELECT c.slug, c.name, m.role, (SELECT COUNT(*) FROM members x WHERE x.room = c.room) n FROM members m JOIN companies c ON c.room = m.room WHERE m.person = ? ORDER BY m.at', p.id).map(({ n, ...c }) => ({ ...c, alone: n === 1 })),
      })),
      companies: this.many('SELECT c.slug, c.name, m.role FROM companies c LEFT JOIN members m ON m.room = c.room AND m.person = ? ORDER BY c.at', me),
      invites: this.many(`SELECT i.code, i.email, i.until, IFNULL(c.slug, '') "into" FROM invites i LEFT JOIN companies c ON c.room = i.room
        WHERE i.kind = 'account' OR (i.kind = 'company' AND i.room IN (SELECT room FROM members WHERE person = ? AND role != 'member')) ORDER BY i.until DESC`, me),
    }
  }
  async inviteAccount(email: string, by: string): Promise<Said<{ code: string }>> {
    email = tidyEmail(email)
    if (!isEmail(email)) return no('That isn’t an email address.')
    if (this.one('SELECT id FROM people WHERE email = ?', email)) return no('This person has an account already, and can start companies. To get them into one of yours, choose it here.')
    return { ok: true, code: this.link('account', email, '', by) }
  }
  async uninviteAccount(code: string) { this.db.exec(`DELETE FROM invites WHERE code = ? AND kind = 'account'`, code) }
  async passwordLink(id: string, by: string): Promise<Said<{ code: string }>> {
    const p = this.one('SELECT email FROM people WHERE id = ?', id)
    if (!p) return no('This account is gone.')
    if (p.email === this.boss) return no('Change your own password in Settings.')
    return { ok: true, code: this.link('password', p.email, '', by) }
  }
  /** Their companies go to the next in line. One nobody else is in goes with them. */
  async removeAccount(id: string): Promise<Said> {
    const p = this.one('SELECT email FROM people WHERE id = ?', id)
    if (!p) return no('This account is gone.')
    if (p.email === this.boss) return no('The admin of the site can’t be removed.')
    const seats = this.many<{ room: string; role: Role }>('SELECT room, role FROM members WHERE person = ?', id)
    this.db.exec('DELETE FROM people WHERE id = ?', id)
    this.db.exec('DELETE FROM members WHERE person = ?', id)
    this.db.exec('DELETE FROM invites WHERE by = ? OR (email = ? AND kind = \'password\')', id, p.email)
    for (const { room, role } of seats) {
      const next = this.one(`SELECT id FROM members WHERE room = ? ORDER BY role != 'admin', at LIMIT 1`, room)
      if (!next) { await this.raze(room); continue }
      if (role === 'owner') this.db.exec(`UPDATE members SET role = 'owner' WHERE id = ?`, next.id)
      await this.kick(room, id)
      this.nudge(room)
    }
    return { ok: true }
  }

  // ——— telling the companies ———

  private shelf(room: string) { return getServerByName(this.env.Workspace, room) }
  private async kick(room: string, person: string, only?: Kind) { await (await this.shelf(room)).kick(person, only) }
  /** Closes every open window of one person. Whoever may still come in is back in a second. */
  private shut(person: string, after = 0) {
    const rooms = this.many<{ room: string }>('SELECT room FROM members WHERE person = ?', person)
    this.ctx.waitUntil(new Promise((r) => setTimeout(r, after)).then(() => Promise.allSettled(rooms.map((m) => this.kick(m.room, person)))))
  }
  /** Open windows look again at who they are and who else is here. */
  private nudge(room: string) { this.ctx.waitUntil(this.shelf(room).then((s) => s.nudge()).catch((e) => console.error(e))) }
}

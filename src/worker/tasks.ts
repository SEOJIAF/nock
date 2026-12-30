/** A company's tasks, as rows next to its documents. Plain functions over SQL, so tests can run them on any SQLite. */
import { docId } from '../shared/id'
import { isClosed, PRIORITIES, TASK_STATUSES, type Priority, type Task, type TaskAsk, type TaskStatus } from '../shared/types'

/** What a Durable Object's `ctx.storage.sql` gives, and all this needs. */
export interface Sql { exec<T = any>(query: string, ...values: any[]): { toArray(): T[] } }
export type Done<T = Task> = { ok: true; task: T } | { ok: false; status: number; error: string }

export const MOST = { title: 300, description: 10_000, labels: 20, label: 40, assignees: 20 }

export function setUp(db: Sql) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY, n INTEGER NOT NULL UNIQUE, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'todo', priority TEXT NOT NULL DEFAULT 'none', assignees TEXT NOT NULL DEFAULT '[]', agent INTEGER NOT NULL DEFAULT 0,
      labels TEXT NOT NULL DEFAULT '[]', due TEXT, doc TEXT, parent TEXT, pos REAL NOT NULL,
      createdBy TEXT NOT NULL DEFAULT '', createdAt INTEGER NOT NULL, updatedBy TEXT NOT NULL DEFAULT '', updatedAt INTEGER NOT NULL, doneAt INTEGER, trashedAt INTEGER);
    CREATE INDEX IF NOT EXISTS tasks_column ON tasks (status, pos);
    CREATE TABLE IF NOT EXISTS counters (k TEXT PRIMARY KEY, n INTEGER NOT NULL);
  `)
}

const no = (status: number, error: string) => ({ ok: false as const, status, error })
const fromRow = (r: any): Task => ({ ...r, ref: `T-${r.n}`, assignees: JSON.parse(r.assignees), labels: JSON.parse(r.labels), agent: !!r.agent })
const column = (s: TaskStatus) => TASK_STATUSES.indexOf(s)

export interface TaskFilter {
  status?: TaskStatus[]
  assignee?: string
  label?: string
  priority?: Priority[]
  /** A task's id for its subtasks, or "none" for only the ones on top. */
  parent?: string
  doc?: string
  agent?: boolean
  q?: string
  trashed?: boolean
}

/** Board order: column by column, then each column top to bottom. */
export function listTasks(db: Sql, f: TaskFilter = {}): Task[] {
  const all = db.exec(`SELECT * FROM tasks WHERE (trashedAt IS NOT NULL) = ? ORDER BY pos`, f.trashed ? 1 : 0).toArray().map(fromRow)
  const q = f.q?.trim().toLowerCase()
  const parent = f.parent && f.parent !== 'none' ? findTask(db, f.parent)?.id ?? '?' : f.parent
  return all.filter((t) =>
    (!f.status?.length || f.status.includes(t.status)) &&
    (!f.priority?.length || f.priority.includes(t.priority)) &&
    (!f.assignee || (f.assignee === 'none' ? !t.assignees.length : t.assignees.includes(f.assignee))) &&
    (!f.label || t.labels.some((l) => l.toLowerCase() === f.label!.toLowerCase())) &&
    (parent === undefined || (parent === 'none' ? !t.parent : t.parent === parent)) &&
    (!f.doc || t.doc === f.doc) &&
    (f.agent === undefined || t.agent === f.agent) &&
    (!q || t.title.toLowerCase().includes(q) || t.ref.toLowerCase() === q),
  ).sort((a, b) => column(a.status) - column(b.status) || a.pos - b.pos)
}

/** By id, by "T-42", or by "42". */
export function findTask(db: Sql, ref: string): Task | null {
  const m = /^(?:t-?)?(\d+)$/i.exec(ref.trim())
  const row = m ? db.exec('SELECT * FROM tasks WHERE n = ?', Number(m[1])).toArray()[0] : db.exec('SELECT * FROM tasks WHERE id = ?', ref.trim()).toArray()[0]
  return row ? fromRow(row) : null
}

const isDay = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().startsWith(d)
const uniq = (xs: string[]) => { const seen = new Set<string>(); return xs.filter((x) => { const k = x.toLowerCase(); return !seen.has(k) && (seen.add(k), true) }) }

/** Checks and tidies what was asked. Assignees arrive already resolved to account ids. */
function tidy(db: Sql, ask: TaskAsk, self?: string): { ok: true; set: Record<string, any> } | { ok: false; status: number; error: string } {
  const set: Record<string, any> = {}
  if (ask.title !== undefined) {
    const t = String(ask.title).replace(/\s+/g, ' ').trim()
    if (!t) return no(400, 'A task needs a title.')
    if (t.length > MOST.title) return no(400, `That title is ${t.length} characters. The most is ${MOST.title}.`)
    set.title = t
  }
  if (ask.description !== undefined) {
    const d = String(ask.description ?? '')
    if (d.length > MOST.description) return no(400, `That description is too long. The most is ${MOST.description} characters.`)
    set.description = d
  }
  if (ask.status !== undefined) {
    if (!TASK_STATUSES.includes(ask.status)) return no(400, `There is no status "${ask.status}". There are: ${TASK_STATUSES.join(', ')}.`)
    set.status = ask.status
  }
  if (ask.priority !== undefined) {
    if (!PRIORITIES.includes(ask.priority)) return no(400, `There is no priority "${ask.priority}". There are: ${PRIORITIES.join(', ')}.`)
    set.priority = ask.priority
  }
  if (ask.assignees !== undefined) {
    if (!Array.isArray(ask.assignees) || !ask.assignees.every((a) => typeof a === 'string')) return no(400, 'Assignees are a list of people.')
    const people = uniq(ask.assignees.filter(Boolean))
    if (people.length > MOST.assignees) return no(400, `Up to ${MOST.assignees} people can share a task.`)
    set.assignees = JSON.stringify(people)
  }
  if (ask.agent !== undefined) set.agent = ask.agent ? 1 : 0
  if (ask.labels !== undefined) {
    if (!Array.isArray(ask.labels) || !ask.labels.every((l) => typeof l === 'string')) return no(400, 'Labels are a list of words.')
    const labels = uniq(ask.labels.map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean))
    if (labels.length > MOST.labels) return no(400, `A task can have up to ${MOST.labels} labels.`)
    const long = labels.find((l) => l.length > MOST.label)
    if (long) return no(400, `The label "${long.slice(0, 50)}…" is too long. The most is ${MOST.label} characters.`)
    set.labels = JSON.stringify(labels)
  }
  if (ask.due !== undefined) {
    if (ask.due !== null && ask.due !== '' && !isDay(String(ask.due))) return no(400, `"${ask.due}" isn't a day. Write it like 2027-01-31.`)
    set.due = ask.due || null
  }
  if (ask.doc !== undefined) {
    if (ask.doc && !db.exec('SELECT id FROM docs WHERE id = ?', ask.doc).toArray().length) return no(404, `There is no document "${ask.doc}".`)
    set.doc = ask.doc || null
  }
  if (ask.parent !== undefined) {
    if (ask.parent) {
      const up = findTask(db, ask.parent)
      if (!up) return no(404, `There is no task "${ask.parent}".`)
      // Never under itself, nor under one of its own subtasks.
      for (let p: string | null = up.id; p; p = db.exec<{ parent: string | null }>('SELECT parent FROM tasks WHERE id = ?', p).toArray()[0]?.parent ?? null) if (p === self) return no(400, 'A task can’t be a subtask of itself.')
      set.parent = up.id
    } else set.parent = null
  }
  return { ok: true, set }
}

const end = (db: Sql, status: string) => (db.exec<{ p: number | null }>('SELECT MAX(pos) p FROM tasks WHERE status = ? AND trashedAt IS NULL', status).toArray()[0]?.p ?? 0) + 1
function nextN(db: Sql) {
  const top = db.exec<{ n: number | null }>('SELECT MAX(n) n FROM tasks').toArray()[0]?.n ?? 0
  const kept = db.exec<{ n: number }>(`SELECT n FROM counters WHERE k = 'task'`).toArray()[0]?.n ?? 0
  const n = Math.max(top, kept) + 1
  db.exec(`INSERT INTO counters (k, n) VALUES ('task', ?) ON CONFLICT(k) DO UPDATE SET n = excluded.n`, n)
  return n
}

export function createTask(db: Sql, ask: TaskAsk, by: string): Done {
  if (!ask.title?.trim()) return no(400, 'A task needs a title.')
  const r = tidy(db, ask)
  if (!r.ok) return r
  const s = r.set
  const id = docId()
  const now = Date.now()
  const status: TaskStatus = s.status ?? 'todo'
  db.exec(`INSERT INTO tasks (id, n, title, description, status, priority, assignees, agent, labels, due, doc, parent, pos, createdBy, createdAt, updatedBy, updatedAt, doneAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, id, nextN(db), s.title, s.description ?? '', status, s.priority ?? 'none', s.assignees ?? '[]', s.agent ?? 0,
  s.labels ?? '[]', s.due ?? null, s.doc ?? null, s.parent ?? null, end(db, status), by, now, by, now, isClosed(status) ? now : null)
  return { ok: true, task: findTask(db, id)! }
}

export function updateTask(db: Sql, ref: string, ask: TaskAsk, by: string): Done {
  const was = findTask(db, ref)
  if (!was) return no(404, `There is no task "${ref}".`)
  const r = tidy(db, ask, was.id)
  if (!r.ok) return r
  const s = r.set
  const now = Date.now()
  if (s.status && s.status !== was.status) {
    // Into another column: at its bottom, as on the board.
    s.pos = end(db, s.status)
    if (isClosed(s.status) !== isClosed(was.status) || !was.doneAt) s.doneAt = isClosed(s.status) ? now : null
  }
  if (ask.trashed !== undefined && ask.trashed !== !!was.trashedAt) {
    for (const id of family(db, was.id)) db.exec('UPDATE tasks SET trashedAt = ? WHERE id = ?', ask.trashed ? now : null, id)
    // Back from the trash under a parent that is still there: its own again.
    if (!ask.trashed && was.parent && findTask(db, was.parent)?.trashedAt) s.parent = null
  }
  Object.assign(s, { updatedBy: by, updatedAt: now })
  const keys = Object.keys(s)
  db.exec(`UPDATE tasks SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...keys.map((k) => s[k]), was.id)
  return { ok: true, task: findTask(db, was.id)! }
}

/** Puts a task in a column, right above `before`, or at the bottom when there is none. */
export function moveTask(db: Sql, ref: string, status: TaskStatus, before: string | null, by: string): Done {
  const was = findTask(db, ref)
  if (!was) return no(404, `There is no task "${ref}".`)
  if (!TASK_STATUSES.includes(status)) return no(400, `There is no status "${status}". There are: ${TASK_STATUSES.join(', ')}.`)
  const next = before ? findTask(db, before) : null
  if (before && !next) return no(404, `There is no task "${before}".`)
  const kin = db.exec<{ id: string; pos: number }>('SELECT id, pos FROM tasks WHERE status = ? AND trashedAt IS NULL AND id != ? ORDER BY pos', status, was.id).toArray()
  let at = next ? kin.findIndex((k) => k.id === next.id) : -1
  if (at < 0) at = kin.length
  const [lo, hi] = [kin[at - 1]?.pos, kin[at]?.pos]
  let pos = lo === undefined && hi === undefined ? 1 : lo === undefined ? hi! - 1 : hi === undefined ? lo + 1 : (lo + hi) / 2
  if (lo !== undefined && hi !== undefined && hi - lo < 1e-6) {
    // Too close to split again: number the column afresh.
    kin.splice(at, 0, { id: was.id, pos: 0 })
    kin.forEach((k, n) => db.exec('UPDATE tasks SET pos = ? WHERE id = ?', n + 1, k.id))
    pos = at + 1
  }
  const now = Date.now()
  const doneAt = status === was.status ? was.doneAt : isClosed(status) ? (isClosed(was.status) ? was.doneAt ?? now : now) : null
  db.exec('UPDATE tasks SET status = ?, pos = ?, doneAt = ?, updatedBy = ?, updatedAt = ? WHERE id = ?', status, pos, doneAt, by, now, was.id)
  return { ok: true, task: findTask(db, was.id)! }
}

/** Gone for good. Its subtasks stay, on their own. */
export function deleteTask(db: Sql, ref: string): Done<{ id: string }> {
  const was = findTask(db, ref)
  if (!was) return no(404, `There is no task "${ref}".`)
  db.exec('UPDATE tasks SET parent = NULL WHERE parent = ?', was.id)
  db.exec('DELETE FROM tasks WHERE id = ?', was.id)
  return { ok: true, task: { id: was.id } }
}

/** A document went for good: its tasks stay, without the link. */
export const unlinkDocs = (db: Sql, ids: string[]) => { for (const id of ids) db.exec('UPDATE tasks SET doc = NULL WHERE doc = ?', id) }

function family(db: Sql, id: string): string[] {
  return [id, ...db.exec<{ id: string }>('SELECT id FROM tasks WHERE parent = ?', id).toArray().flatMap((r) => family(db, r.id))]
}

/** Tasks for an agent to read, grouped by column. */
export function tasksMarkdown(tasks: Task[], nameOf: (id: string) => string, title = 'Tasks'): string {
  if (!tasks.length) return `# ${title}\n\nNo tasks yet.\n`
  const refOf = new Map(tasks.map((t) => [t.id, t.ref]))
  const line = (t: Task) => [
    `- **${t.ref}** ${t.title}`,
    t.priority !== 'none' && t.priority,
    t.assignees.length ? `@${t.assignees.map(nameOf).join(', @')}` : '',
    t.agent && 'for an agent',
    t.due && `due ${t.due}`,
    t.labels.length && t.labels.map((l) => `#${l}`).join(' '),
    t.parent && `under ${refOf.get(t.parent) ?? 'another task'}`,
    t.doc && `[doc](/d/${t.doc}.md)`,
  ].filter(Boolean).join(' · ')
  const parts = TASK_STATUSES.map((s) => [s, tasks.filter((t) => t.status === s)] as const).filter(([, ts]) => ts.length)
  return `# ${title}\n\n${parts.map(([s, ts]) => `## ${s}\n\n${ts.map(line).join('\n')}`).join('\n\n')}\n`
}

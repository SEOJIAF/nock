/** What the board and the list work out from the tasks. No screen in here, so tests can run it. */
import { isClosed, PRIORITIES, PRIORITY_LABEL, TASK_STATUSES, TASK_STATUS_LABEL, type HIGHLIGHTS, type Member, type Priority, type Task, type TaskStatus } from '../../shared/types'

// ——— days ———
const two = (n: number) => String(n).padStart(2, '0')
/** A day as it is written down: "2027-01-31", on this person's calendar. */
export const dayOf = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
export const dateOf = (day: string) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d) }
export const plus = (day: string, n: number) => { const d = dateOf(day); d.setDate(d.getDate() + n); return dayOf(d) }
const apart = (a: string, b: string) => Math.round((dateOf(b).getTime() - dateOf(a).getTime()) / 864e5)

export interface Due { words: string; tone: 'late' | 'today' | 'calm' }
/** How a due day reads today. A closed task is never late. */
export function dueOf(t: Pick<Task, 'due' | 'status'>, today = dayOf(new Date())): Due | null {
  if (!t.due) return null
  const n = apart(today, t.due)
  const date = dateOf(t.due).toLocaleDateString([], { day: 'numeric', month: 'short', ...(t.due.slice(0, 4) !== today.slice(0, 4) && Math.abs(n) > 180 && { year: 'numeric' }) })
  if (isClosed(t.status)) return { words: date, tone: 'calm' }
  if (n < 0) return { words: n === -1 ? '1 day late' : n > -15 ? `${-n} days late` : `Late, ${date}`, tone: 'late' }
  if (n === 0) return { words: 'Today', tone: 'today' }
  if (n === 1) return { words: 'Tomorrow', tone: 'calm' }
  return { words: n < 7 ? dateOf(t.due).toLocaleDateString([], { weekday: 'long' }) : date, tone: 'calm' }
}

// ——— labels ———
const TINTS: (typeof HIGHLIGHTS)[number][] = ['blue', 'green', 'violet', 'orange', 'yellow', 'red', 'gray']
/** A label keeps its color, wherever and by whomever it is used. */
export const tintOf = (label: string) => TINTS[[...label.toLowerCase()].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % TINTS.length]

// ——— what is shown ———
export interface Filter { q: string; who: string; priority: Priority[]; label: string[]; status: TaskStatus[] }
export type View = 'board' | 'list'
export type Group = 'status' | 'person' | 'priority' | 'due'
export const GROUP_LABEL: Record<Group, string> = { status: 'Status', person: 'Person', priority: 'Priority', due: 'Due day' }

const some = <T extends string>(v: string | null, known: readonly T[]) => (v?.split(',') ?? []).filter((x): x is T => known.includes(x as T))
/** The filter lives in the address, so a view can be sent to somebody. `who`: "me", "none" or an account id. */
export function readFilter(search: string): Filter {
  const p = new URLSearchParams(search)
  return { q: p.get('q') ?? '', who: p.get('assignee') ?? '', priority: some(p.get('priority'), PRIORITIES), label: p.getAll('label'), status: some(p.get('status'), TASK_STATUSES) }
}
/** The address with something changed. Empty values leave it. */
export function withQuery(search: string, change: Record<string, string | string[] | null>) {
  const p = new URLSearchParams(search)
  for (const [k, v] of Object.entries(change)) {
    p.delete(k)
    if (Array.isArray(v)) v.forEach((x) => p.append(k, x))
    else if (v) p.set(k, v)
  }
  return p.size ? `?${p}` : ''
}
export const isFiltered = (f: Filter) => !!(f.q.trim() || f.who || f.priority.length || f.label.length || f.status.length)
export function matches(t: Task, f: Filter, me: string) {
  const q = f.q.trim().toLowerCase()
  const has = t.labels.map((l) => l.toLowerCase())
  return (!q || t.title.toLowerCase().includes(q) || t.ref.toLowerCase() === q || String(t.n) === q || has.some((l) => l.includes(q)))
    && (!f.who || (f.who === 'none' ? !t.assignees.length && !t.agent : f.who === 'agent' ? t.agent : t.assignees.includes(f.who === 'me' ? me : f.who)))
    && (!f.priority.length || f.priority.includes(t.priority))
    && (!f.label.length || f.label.some((l) => has.includes(l.toLowerCase())))
    && (!f.status.length || f.status.includes(t.status))
}

// ——— the board ———
export type Columns = Record<TaskStatus, string[]>
export function columnsOf(tasks: Task[]): Columns {
  const out = Object.fromEntries(TASK_STATUSES.map((s) => [s, [] as string[]])) as Columns
  for (const t of [...tasks].sort((a, b) => a.pos - b.pos)) out[t.status].push(t.id)
  return out
}
/**
 * Which task the moved one goes right above. `shown` is the column as seen, with the moved one in its new place; `all` is the whole
 * column, hidden ones too. It stays with the card above it, so a hidden card never slips in between.
 */
export function beforeOf(id: string, shown: string[], all: string[]): string | null {
  const rest = all.filter((x) => x !== id)
  const at = shown.indexOf(id)
  if (at > 0) return rest[rest.indexOf(shown[at - 1]) + 1] ?? null
  return shown[at + 1] ?? null
}
/** A number between its new neighbours, until the server answers with the real one. */
export function posOf(tasks: Task[], id: string, status: TaskStatus, before: string | null) {
  const line = tasks.filter((t) => t.status === status && t.id !== id).sort((a, b) => a.pos - b.pos)
  const at = before ? line.findIndex((t) => t.id === before) : line.length
  const lo = line[(at < 0 ? line.length : at) - 1]?.pos, hi = at < 0 ? undefined : line[at]?.pos
  return lo === undefined ? (hi === undefined ? 1 : hi - 1) : hi === undefined ? lo + 1 : (lo + hi) / 2
}
/** What the server says, without going back in time for a task we already have newer. */
export function newer(cur: Task[] | undefined, said: Task[]): Task[] {
  const had = new Map(cur?.map((t) => [t.id, t]))
  return said.map((t) => { const h = had.get(t.id); return h && h.updatedAt > t.updatedAt ? h : t })
}

// ——— the list ———
export interface Section { key: string; title: string; tasks: Task[]; status?: TaskStatus; late?: boolean }
export function sectionsOf(tasks: Task[], group: Group, people: Member[], me: string, today = dayOf(new Date())): Section[] {
  const rank = (t: Task) => TASK_STATUSES.indexOf(t.status)
  const line = [...tasks].sort((a, b) => rank(a) - rank(b) || a.pos - b.pos)
  const make = (key: string, title: string, on: (t: Task) => boolean, more?: Partial<Section>): Section => ({ key, title, tasks: line.filter(on), ...more })
  let out: Section[]
  if (group === 'status') out = TASK_STATUSES.map((s) => make(s, TASK_STATUS_LABEL[s], (t) => t.status === s, { status: s }))
  else if (group === 'priority') out = PRIORITIES.map((p) => make(p, PRIORITY_LABEL[p], (t) => t.priority === p))
  else if (group === 'person') {
    const known = new Set(people.map((p) => p.id))
    out = [
      ...[...people].sort((a, b) => Number(b.id === me) - Number(a.id === me) || a.name.localeCompare(b.name)).map((p) => make(p.id, p.id === me ? `${p.name} (you)` : p.name, (t) => t.assignees.includes(p.id))),
      make('gone', 'Someone who left', (t) => t.assignees.some((a) => !known.has(a))),
      make('agent', 'For an agent', (t) => t.agent),
      make('none', 'Nobody yet', (t) => !t.assignees.length && !t.agent),
    ]
  } else {
    const week = plus(today, 7)
    const open = (t: Task) => !isClosed(t.status)
    line.sort((a, b) => (a.due ?? '9').localeCompare(b.due ?? '9'))
    out = [
      make('late', 'Late', (t) => open(t) && !!t.due && t.due < today, { late: true }),
      make('today', 'Today', (t) => open(t) && t.due === today),
      make('week', 'Next 7 days', (t) => open(t) && !!t.due && t.due > today && t.due <= week),
      make('later', 'Later', (t) => open(t) && !!t.due && t.due > week),
      make('never', 'No due day', (t) => open(t) && !t.due),
      make('closed', 'Finished', (t) => !open(t)),
    ]
  }
  return out.filter((s) => s.tasks.length)
}

/** How many subtasks a task has, and how many of them are finished. Canceled ones don't count. */
export function kidsOf(tasks: Task[]) {
  const out = new Map<string, { done: number; all: number }>()
  for (const t of tasks) if (t.parent && t.status !== 'canceled') { const k = out.get(t.parent) ?? { done: 0, all: 0 }; k.all++; if (t.status === 'done') k.done++; out.set(t.parent, k) }
  return out
}

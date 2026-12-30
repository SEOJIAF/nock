/** Changing tasks. The screen moves at once; the server has the last word. */
import { isClosed, TASK_STATUS_LABEL, type Member, type Task, type TaskAsk, type TaskStatus } from '@shared/types'
import { useEffect } from 'react'
import { toast } from 'sonner'
import { api } from '../lib/api'
import { docAt, getShelf, go, home, setShelf, useShelf } from '../lib/shelf'
import { kept, store, useStore } from '../lib/store'
import { drawer, sorry } from '../lib/ui'
import { posOf, readFilter, withQuery, type Group, type View } from './model'

/** What the window for a new task starts with. Null: it is closed. */
export const making = store<TaskAsk | null>(null)
/** Read out by a screen reader. */
export const spoken = store('')
export const lastView = kept<View>('nock:tasks-view', 'board')
export const lastGroup = kept<Group>('nock:tasks-group', 'status')
export const folded = kept<TaskStatus[]>('nock:tasks-folded', ['canceled'])

const all = () => getShelf().tasks ?? []
export const taskById = (id: string) => all().find((t) => t.id === id)
const put = (t: Task) => setShelf({ tasks: all().some((x) => x.id === t.id) ? all().map((x) => (x.id === t.id ? t : x)) : [...all(), t] })
const plain = (e: unknown) => sorry(e instanceof TypeError ? new Error('No connection. Nothing was changed.') : e)

/** Per task, the change that was asked for last: an earlier answer must not undo it on the screen. */
const asked = new Map<string, number>()
let count = 0
async function send(was: Task, look: Partial<Task>, ask: () => Promise<Task>): Promise<boolean> {
  const n = ++count
  asked.set(was.id, n)
  // Newer than anything the server may say in the meantime.
  put({ ...was, ...look, updatedAt: Infinity })
  try {
    const t = await ask()
    if (asked.get(was.id) === n) put(t)
    return true
  } catch (e) {
    if (asked.get(was.id) === n) await api.task(was.id).then((t) => (t.trashedAt ? drop(was.id) : put(t)), () => put(was))
    plain(e)
    return false
  }
}
const drop = (id: string) => setShelf({ tasks: all().filter((t) => t.id !== id) })
const finished = (was: Task, status: TaskStatus) => ({ doneAt: isClosed(status) ? was.doneAt ?? Date.now() : null })

export function change(id: string, ask: Omit<TaskAsk, 'trashed'>) {
  const was = taskById(id)
  if (!was) return Promise.resolve(false)
  const { assignees, ...rest } = ask
  const moves = ask.status && ask.status !== was.status
  if (moves) spoken.set(`${was.ref} is in ${TASK_STATUS_LABEL[ask.status!]} now`)
  return send(was, { ...rest, ...(assignees && { assignees }), ...(moves && { pos: posOf(all(), id, ask.status!, null), ...finished(was, ask.status!) }) }, () => api.updateTask(id, ask))
}
export function place(id: string, status: TaskStatus, before: string | null) {
  const was = taskById(id)
  if (!was) return
  const pos = posOf(all(), id, status, before)
  const line = all().filter((t) => t.status === status && t.id !== id)
  spoken.set(`${was.ref} is in ${TASK_STATUS_LABEL[status]}, ${line.filter((t) => t.pos < pos).length + 1} of ${line.length + 1}`)
  void send(was, { status, pos, ...finished(was, status) }, () => api.moveTask(id, status, before))
}
export async function create(ask: TaskAsk) {
  try { const t = await api.createTask(ask); put(t); return t } catch (e) { plain(e); return null }
}
export async function trash(id: string) {
  const t = taskById(id)
  if (!t) return
  const kids = all().filter((k) => k.parent === id).length
  try { await api.updateTask(id, { trashed: true }) } catch (e) { plain(e); return }
  drop(id)
  if (openRef() === t.ref) openTask(null)
  toast(`${t.ref} is in the trash${kids ? ', with its subtasks' : ''}`, { action: { label: 'Undo', onClick: () => { api.updateTask(id, { trashed: false }).then(put, plain) } } })
}

// ——— where we are ———
const openRef = () => new URLSearchParams(location.search).get('task')
export const askFor = (change: Record<string, string | string[] | null>, replace = true) => go('/tasks' + withQuery(location.search, change), replace)
export const openTask = (ref: string | null) => askFor({ task: ref }, !ref)
export const newTask = (ask: TaskAsk = {}) => making.set(ask)

/** From the list on the left. On a phone that list closes again. */
export const showTasks = (who?: string) => { drawer.set(false); go('/tasks' + withQuery('', { assignee: who ?? null })) }
/** What a new task already knows from where somebody is: the page they are reading, or the filter they look through. */
export function startHere(): TaskAsk {
  const f = readFilter(location.search)
  const doc = docAt(location.pathname.slice(home.length))
  return { ...(doc && { doc }), ...(f.who === 'me' ? { assignees: [getShelf().me.id] } : f.who === 'agent' ? { agent: true } : f.who && f.who !== 'none' ? { assignees: [f.who] } : {}), ...(f.priority.length === 1 && { priority: f.priority[0] }), ...(f.label.length && { labels: f.label }) }
}

// ——— people ———
const members = store<Member[]>([])
let loaded: number | undefined | null = null
/** Everyone in the company. Fetched when first needed, and again when somebody comes or goes. */
export function useMembers() {
  const { peopleAt } = useShelf()
  useEffect(() => {
    if (loaded === peopleAt) return
    loaded = peopleAt
    api.members().then(members.set, () => { loaded = null })
  }, [peopleAt])
  return useStore(members)
}
export const nameIn = (people: Member[], id: string) => people.find((p) => p.id === id)?.name ?? (people.length ? 'Someone who left' : '')

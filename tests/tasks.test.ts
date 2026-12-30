import { DatabaseSync } from 'node:sqlite'
import { beforeEach, expect, test } from 'vitest'
import { createTask, deleteTask, findTask, listTasks, moveTask, setUp, tasksMarkdown, unlinkDocs, updateTask, type Sql } from '../src/worker/tasks'

/** The same calls a Durable Object's SQL takes, on Node's own SQLite. */
const sqlite = (): Sql => {
  const db = new DatabaseSync(':memory:')
  // Like the real one, it runs right away, whether or not the rows are read.
  return { exec: (q: string, ...v: any[]) => { const rows = v.length || !q.includes(';') ? db.prepare(q).all(...v) as any[] : (db.exec(q), []); return { toArray: () => rows } } }
}
let db: Sql
beforeEach(() => {
  db = sqlite()
  db.exec('CREATE TABLE docs (id TEXT PRIMARY KEY, title TEXT);')
  db.exec('INSERT INTO docs (id, title) VALUES (?, ?)', 'doc12345', 'Pricing')
  setUp(db)
})
const make = (title: string, more = {}) => { const r = createTask(db, { title, ...more }, 'Ana'); if (!r.ok) throw new Error(r.error); return r.task }
const column = (status: string) => listTasks(db, { status: [status as any] }).map((t) => t.title)

test('a new task gets the next short id, which is never used twice', () => {
  expect(make('One').ref).toBe('T-1')
  const two = make('Two')
  expect(two).toMatchObject({ ref: 'T-2', n: 2, status: 'todo', priority: 'none', assignees: [], labels: [], agent: false, createdBy: 'Ana', doneAt: null })
  deleteTask(db, 'T-2')
  expect(make('Three').ref).toBe('T-3')
  expect(findTask(db, 't-3')?.title).toBe('Three')
  expect(findTask(db, '3')?.title).toBe('Three')
  expect(findTask(db, two.id)).toBeNull()
})

test('what is asked gets checked and tidied', () => {
  expect(createTask(db, { title: '  ' }, 'Ana')).toMatchObject({ ok: false, status: 400 })
  expect(createTask(db, { title: 'x'.repeat(301) }, 'Ana')).toMatchObject({ ok: false, status: 400 })
  expect(createTask(db, { title: 'A', status: 'later' as any }, 'Ana')).toMatchObject({ ok: false })
  expect(createTask(db, { title: 'A', priority: 'meh' as any }, 'Ana')).toMatchObject({ ok: false })
  expect(createTask(db, { title: 'A', due: '2027-02-30' }, 'Ana')).toMatchObject({ ok: false })
  expect(createTask(db, { title: 'A', doc: 'nothere1' }, 'Ana')).toMatchObject({ ok: false, status: 404 })
  const t = make('  Write   the page ', { labels: ['Bug', 'bug', ' ui '], assignees: ['p1', 'p1', 'p2'], due: '2027-01-31', doc: 'doc12345', agent: true })
  expect(t).toMatchObject({ title: 'Write the page', labels: ['Bug', 'ui'], assignees: ['p1', 'p2'], due: '2027-01-31', doc: 'doc12345', agent: true })
  expect(updateTask(db, t.ref, { due: null, doc: null }, 'Ben')).toMatchObject({ ok: true, task: { due: null, doc: null, updatedBy: 'Ben' } })
})

test('a 200-character title fits, and 10 people can share a task', () => {
  const t = make('y'.repeat(200), { assignees: Array.from({ length: 10 }, (_, n) => `p${n}`) })
  expect(t.title.length).toBe(200)
  expect(t.assignees.length).toBe(10)
})

test('changing only some fields leaves the rest', () => {
  const t = make('Ship it', { priority: 'high', labels: ['launch'] })
  const r = updateTask(db, t.ref, { assignees: ['p9'] }, 'Ben')
  expect(r).toMatchObject({ ok: true, task: { title: 'Ship it', priority: 'high', labels: ['launch'], assignees: ['p9'] } })
  expect(updateTask(db, 'T-99', { title: 'x' }, 'Ben')).toMatchObject({ ok: false, status: 404 })
})

test('done and canceled carry the moment they were finished', () => {
  const t = make('Finish')
  const done = updateTask(db, t.ref, { status: 'done' }, 'Ana')
  expect(done.ok && done.task.doneAt).toBeTypeOf('number')
  const canceled = updateTask(db, t.ref, { status: 'canceled' }, 'Ana')
  expect(canceled.ok && done.ok && canceled.task.doneAt).toBe(done.ok && done.task.doneAt)
  expect(updateTask(db, t.ref, { status: 'todo' }, 'Ana')).toMatchObject({ ok: true, task: { doneAt: null } })
  expect(moveTask(db, t.ref, 'done', null, 'Ana')).toMatchObject({ ok: true, task: { status: 'done' } })
  expect(findTask(db, t.ref)?.doneAt).toBeTypeOf('number')
})

test('cards go where they are dropped, in their column and into others', () => {
  const [a, b, c] = ['A', 'B', 'C'].map((t) => make(t))
  expect(column('todo')).toEqual(['A', 'B', 'C'])
  moveTask(db, c.ref, 'todo', a.ref, 'Ana')
  expect(column('todo')).toEqual(['C', 'A', 'B'])
  moveTask(db, c.ref, 'todo', null, 'Ana')
  expect(column('todo')).toEqual(['A', 'B', 'C'])
  moveTask(db, b.ref, 'in_progress', null, 'Ana')
  expect(column('todo')).toEqual(['A', 'C'])
  expect(column('in_progress')).toEqual(['B'])
  moveTask(db, a.ref, 'in_progress', b.ref, 'Ana')
  expect(column('in_progress')).toEqual(['A', 'B'])
  expect(moveTask(db, a.ref, 'nope' as any, null, 'Ana')).toMatchObject({ ok: false, status: 400 })
  expect(moveTask(db, a.ref, 'todo', 'T-99', 'Ana')).toMatchObject({ ok: false, status: 404 })
})

test('many drops into the same gap still keep their order', () => {
  const [first, last] = [make('first'), make('last')]
  const between = Array.from({ length: 60 }, (_, n) => make(`m${n}`))
  // Each one goes right above `last`, so they stay in the order they came.
  for (const t of between) moveTask(db, t.ref, 'todo', last.ref, 'Ana')
  expect(column('todo')).toEqual(['first', ...between.map((t) => t.title), 'last'])
  // And pushed again and again into the top gap.
  let top = first
  for (const t of between.slice(0, 50)) { moveTask(db, t.ref, 'todo', top.ref, 'Ana'); top = t }
  expect(column('todo')[0]).toBe('m49')
  expect(new Set(listTasks(db).map((t) => t.pos)).size).toBe(62)
})

test('the board lists columns left to right, then top to bottom', () => {
  make('Later', { status: 'backlog' })
  make('Now', { status: 'in_progress' })
  make('Next')
  expect(listTasks(db).map((t) => t.title)).toEqual(['Later', 'Next', 'Now'])
})

test('filters find mine, by label, by priority and by words', () => {
  make('Bug one', { assignees: ['me1'], labels: ['Bug'], priority: 'urgent' })
  make('Bug two', { assignees: ['me1', 'you'], labels: ['bug'] })
  make('Nobody', { priority: 'low', agent: true })
  expect(listTasks(db, { assignee: 'me1' }).map((t) => t.title)).toEqual(['Bug one', 'Bug two'])
  expect(listTasks(db, { assignee: 'none' }).map((t) => t.title)).toEqual(['Nobody'])
  expect(listTasks(db, { label: 'BUG' }).length).toBe(2)
  expect(listTasks(db, { priority: ['urgent', 'low'] }).length).toBe(2)
  expect(listTasks(db, { q: 'two' }).map((t) => t.title)).toEqual(['Bug two'])
  expect(listTasks(db, { q: 't-3' }).map((t) => t.title)).toEqual(['Nobody'])
  expect(listTasks(db, { agent: true }).map((t) => t.title)).toEqual(['Nobody'])
})

test('subtasks: under a parent, never under themselves', () => {
  const top = make('Launch')
  const sub = make('Write the post', { parent: top.ref })
  const subsub = make('Pick a picture', { parent: sub.ref })
  expect(sub.parent).toBe(top.id)
  expect(listTasks(db, { parent: top.ref }).map((t) => t.title)).toEqual(['Write the post'])
  expect(listTasks(db, { parent: 'none' }).map((t) => t.title)).toEqual(['Launch'])
  expect(updateTask(db, top.ref, { parent: subsub.ref }, 'Ana')).toMatchObject({ ok: false, status: 400 })
  expect(updateTask(db, top.ref, { parent: top.ref }, 'Ana')).toMatchObject({ ok: false, status: 400 })
  expect(createTask(db, { title: 'x', parent: 'T-99' }, 'Ana')).toMatchObject({ ok: false, status: 404 })
  deleteTask(db, sub.ref)
  expect(findTask(db, subsub.ref)?.parent).toBeNull()
})

test('trash takes the subtasks along, and they come back', () => {
  const top = make('Launch')
  make('Sub', { parent: top.ref })
  make('Other')
  updateTask(db, top.ref, { trashed: true }, 'Ana')
  expect(listTasks(db).map((t) => t.title)).toEqual(['Other'])
  expect(listTasks(db, { trashed: true }).map((t) => t.title).sort()).toEqual(['Launch', 'Sub'])
  updateTask(db, top.ref, { trashed: false }, 'Ana')
  expect(listTasks(db).length).toBe(3)
})

test('a document gone for good leaves its tasks without the link', () => {
  const t = make('Price it', { doc: 'doc12345' })
  unlinkDocs(db, ['doc12345'])
  expect(findTask(db, t.ref)?.doc).toBeNull()
})

test('agents read the board as Markdown', () => {
  const top = make('Launch', { status: 'in_progress', priority: 'high', assignees: ['p1'], due: '2027-01-31', labels: ['web'] })
  make('Post', { parent: top.ref, agent: true })
  const text = tasksMarkdown(listTasks(db), (id) => ({ p1: 'Ana' })[id] ?? '?')
  expect(text).toContain('## todo\n\n- **T-2** Post · for an agent · under T-1')
  expect(text).toContain('## in_progress\n\n- **T-1** Launch · high · @Ana · due 2027-01-31 · #web')
  expect(tasksMarkdown([], () => '')).toContain('No tasks yet.')
})

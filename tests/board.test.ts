import { describe, expect, it } from 'vitest'
import { beforeOf, columnsOf, dueOf, kidsOf, matches, newer, plus, posOf, readFilter, sectionsOf, tintOf, withQuery } from '../src/app/tasks/model'
import type { Task } from '../src/shared/types'

let n = 0
const task = (t: Partial<Task> = {}): Task => { n++; return { id: `t${n}`, n, ref: `T-${n}`, title: `Task ${n}`, description: '', status: 'todo', priority: 'none', assignees: [], agent: false, labels: [], due: null, doc: null, parent: null, pos: n, createdBy: '', createdAt: 0, updatedBy: '', updatedAt: 1, doneAt: null, trashedAt: null, ...t } }

describe('where a card lands', () => {
  it('goes above the card below it', () => expect(beforeOf('x', ['x', 'a', 'b'], ['a', 'b'])).toBe('a'))
  it('goes to the bottom', () => expect(beforeOf('x', ['a', 'b', 'x'], ['a', 'b'])).toBe(null))
  it('goes into an empty column', () => expect(beforeOf('x', ['x'], [])).toBe(null))
  it('moves within its own column', () => expect(beforeOf('a', ['b', 'a', 'c'], ['a', 'b', 'c'])).toBe('c'))
  it('stays right under the card above it when others are hidden', () => expect(beforeOf('x', ['a', 'x', 'c'], ['a', 'hidden', 'c'])).toBe('hidden'))
  it('guesses a place between its neighbours', () => {
    const [a, b, c] = [task({ pos: 1 }), task({ pos: 2 }), task({ pos: 9, status: 'done' })]
    const all = [a, b, c]
    expect(posOf(all, c.id, 'todo', b.id)).toBe(1.5)
    expect(posOf(all, c.id, 'todo', a.id)).toBe(0)
    expect(posOf(all, c.id, 'todo', null)).toBe(3)
    expect(posOf(all, a.id, 'backlog', null)).toBe(1)
  })
  it('sorts each column by place', () => expect(columnsOf([task({ id: 'low', pos: 5 }), task({ id: 'high', pos: 2 })]).todo).toEqual(['high', 'low']))
})

describe('due days', () => {
  const on = (due: string, status: Task['status'] = 'todo') => dueOf({ due, status }, '2026-12-30')
  it('says how late', () => { expect(on('2026-12-29')).toEqual({ words: '1 day late', tone: 'late' }); expect(on('2026-12-27')?.words).toBe('3 days late') })
  it('knows today and tomorrow, over the new year too', () => { expect(on('2026-12-30')?.tone).toBe('today'); expect(on('2026-12-31')?.words).toBe('Tomorrow'); expect(plus('2026-12-31', 1)).toBe('2027-01-01') })
  it('a finished task is never late', () => expect(on('2026-12-01', 'done')?.tone).toBe('calm'))
})

describe('filters', () => {
  it('survive the address', () => {
    const f = readFilter(withQuery('', { assignee: 'me', priority: 'urgent,high,odd', label: ['a, b', 'c'], q: null }))
    expect(f).toEqual({ q: '', who: 'me', priority: ['urgent', 'high'], label: ['a, b', 'c'], status: [] })
  })
  it('match', () => {
    const t = task({ assignees: ['u1'], labels: ['Bug'], priority: 'high' })
    const f = (s: string) => matches(t, readFilter(s), 'u1')
    expect([f('?assignee=me'), f('?assignee=u2'), f('?assignee=none'), f('?label=bug'), f(`?q=${t.ref}`), f('?priority=low')]).toEqual([true, false, false, true, true, false])
  })
})

it('groups the list, leaving out what is empty', () => {
  const list = [task({ due: '2026-12-01' }), task({ due: '2026-12-01', status: 'done' }), task({ assignees: ['u1', 'gone'] })]
  expect(sectionsOf(list, 'due', [], '', '2026-12-30').map((s) => [s.key, s.tasks.length])).toEqual([['late', 1], ['never', 1], ['closed', 1]])
  expect(sectionsOf(list, 'person', [{ id: 'u1', name: 'Anna' }], 'u1').map((s) => s.title)).toEqual(['Anna (you)', 'Someone who left', 'Nobody yet'])
})
it('counts subtasks', () => {
  const up = task()
  expect(kidsOf([up, task({ parent: up.id, status: 'done' }), task({ parent: up.id }), task({ parent: up.id, status: 'canceled' })]).get(up.id)).toEqual({ done: 1, all: 2 })
})
it('keeps what is newer', () => {
  const t = task({ updatedAt: 5, title: 'new' })
  expect(newer([t], [{ ...t, updatedAt: 4, title: 'old' }])[0].title).toBe('new')
  expect(newer([t], [])).toEqual([])
})
it('gives a label one color', () => expect(tintOf('Bug')).toBe(tintOf('bug')))

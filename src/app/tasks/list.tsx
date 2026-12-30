/** The same tasks, one line each, in groups. */
import type { Task, TaskAsk } from '@shared/types'
import { ChevronRight, ListChecks, Plus } from 'lucide-react'
import { memo, useMemo, useState } from 'react'
import { ArrowSign, Tool } from '../components/kit'
import { titleOf, useShelf } from '../lib/shelf'
import { cx } from '../lib/ui'
import { onTaskKey, pickFor, TaskLink, TaskMenu } from './card'
import { kidsOf, sectionsOf, type Group, type Section } from './model'
import { Bars, DueTag, Faces, Labels, TaskSign } from './signs'
import { newTask, useMembers } from './state'

/** What a new task in this group already knows. */
const startOf = (group: Group, s: Section): TaskAsk | null =>
  group === 'status' ? { status: s.status } : group === 'priority' ? { priority: s.key as Task['priority'] } : group === 'person' && s.key !== 'gone' ? (s.key === 'agent' ? { agent: true } : s.key === 'none' ? {} : { assignees: [s.key] }) : null

export function List({ tasks, shown, open, group, start }: { tasks: Task[]; shown: Task[]; open: string | null; group: Group; start: TaskAsk }) {
  const { me } = useShelf()
  const people = useMembers()
  const kids = useMemo(() => kidsOf(tasks), [tasks])
  const sections = useMemo(() => sectionsOf(shown, group, people, me.id), [shown, group, people, me.id])
  const [shut, setShut] = useState<string[]>([])
  function keys(e: React.KeyboardEvent) {
    const id = onTaskKey(e)
    if (!id || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return
    e.preventDefault()
    const all = [...e.currentTarget.querySelectorAll<HTMLElement>('[data-task]')]
    all[all.indexOf(e.target as HTMLElement) + (e.key === 'ArrowDown' ? 1 : -1)]?.focus()
  }
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-16 md:px-5" onKeyDown={keys}>
      {sections.map((s) => {
        const key = `${group}:${s.key}`
        const off = shut.includes(key)
        const ask = startOf(group, s)
        return (
          <section key={key} aria-label={`${s.title}, ${s.tasks.length}`} className="mb-3">
            <header className="sticky top-0 z-20 flex h-10 items-center gap-2 rounded-lg bg-shell pr-1 pl-1.5">
              <button aria-expanded={!off} className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => setShut((x) => (off ? x.filter((k) => k !== key) : [...x, key]))}>
                <ChevronRight className={cx('size-4 flex-none text-faint transition-transform', !off && 'rotate-90')} />
                {s.status && <TaskSign status={s.status} className="size-4 flex-none text-soft" />}
                {group === 'priority' && <Bars priority={s.key as Task['priority']} className="size-4 flex-none text-soft" />}
                <h2 className={cx('truncate font-semibold', s.late && 'text-(--t-red)')}>{s.title}</h2><span className="key">{s.tasks.length}</span>
              </button>
              {ask && <Tool label={`New task: ${s.title}`} onClick={() => newTask({ ...start, ...ask })}><Plus /></Tool>}
            </header>
            {!off && <ul>{s.tasks.map((t) => <Row key={t.id} task={t} open={open === t.ref} kids={kids.get(t.id)} />)}</ul>}
          </section>
        )
      })}
    </div>
  )
}

const Row = memo(function Row({ task: t, open, kids }: { task: Task; open: boolean; kids?: { done: number; all: number } }) {
  const cell = 'relative z-10 grid size-7 flex-none place-items-center rounded-md text-soft hover:bg-hover hover:text-ink'
  const quiet = t.status === 'done' || t.status === 'canceled'
  return (
    <li data-card className={cx('group relative flex min-h-10 items-center gap-1.5 rounded-lg pr-1 pl-1.5 [contain-intrinsic-size:auto_40px] [content-visibility:auto] hover:bg-sunk has-[[data-task]:focus-visible]:outline-2 has-[[data-task]:focus-visible]:-outline-offset-2 has-[[data-task]:focus-visible]:outline-ink', open && 'bg-sunk ring-2 ring-sign ring-inset')}>
      <button className={cell} aria-label="Priority" onClick={(e) => pickFor(t.id, 'priority', e.currentTarget)}><Bars priority={t.priority} /></button>
      <span className="key hidden w-11 flex-none sm:block">{t.ref}</span>
      <button className={cell} aria-label="Move to" onClick={(e) => pickFor(t.id, 'status', e.currentTarget)}><TaskSign status={t.status} /></button>
      <TaskLink task={t} open={open} className={cx('min-w-0 flex-1 truncate font-medium', quiet && 'text-soft', t.status === 'canceled' && 'line-through decoration-line-strong')} />
      <span className="flex flex-none items-center gap-3 text-[12.5px] text-faint tabular-nums">
        {kids && <span className="hidden items-center gap-1 sm:inline-flex" title={`${kids.done} of ${kids.all} subtasks done`}><ListChecks className="size-3.5" />{kids.done}/{kids.all}</span>}
        {t.doc && titleOf(t.doc) !== undefined && <span className="hidden sm:block" title={`Belongs to ${titleOf(t.doc) || 'Untitled'}`}><ArrowSign className="size-3.5" /></span>}
        {t.labels.length > 0 && <span className="hidden items-center gap-1 lg:flex"><Labels names={t.labels} most={2} /></span>}
        <DueTag task={t} icon={false} />
        <span className="flex min-w-[66px] justify-end"><Faces task={t} /></span>
      </span>
      <TaskMenu task={t} className="max-sm:hidden" />
    </li>
  )
})

/** What to show. Everything here is in the address, so a view can be sent to somebody. */
import { PRIORITIES, PRIORITY_LABEL, TASK_STATUS_LABEL, TASK_STATUSES, type Task } from '@shared/types'
import { ChevronDown, Search, X } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Face, Item, Menu, Rule } from '../components/kit'
import { useShelf } from '../lib/shelf'
import { cx } from '../lib/ui'
import { GROUP_LABEL, isFiltered, type Filter, type Group, type View } from './model'
import { Bars, Label, TaskSign } from './signs'
import { askFor, lastGroup, nameIn, useMembers } from './state'

function Chip({ name, said, children }: { name: string; said: ReactNode; children: ReactNode }) {
  return (
    <Menu width={230} trigger={<button className={cx('tool flex-none', !!said && '!bg-hover !text-ink')}>{name}{said && <span className="max-w-[160px] truncate font-semibold">{said}</span>}<ChevronDown className="!size-3.5 opacity-60" /></button>}>
      <div className="max-h-[320px] overflow-y-auto">{children}</div>
    </Menu>
  )
}
const flip = <T,>(list: T[], x: T) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x])
const few = (names: string[]) => (names.length > 1 ? `${names[0]} +${names.length - 1}` : names[0])

export function Filters({ filter: f, tasks, view, group }: { filter: Filter; tasks: Task[]; view: View; group: Group }) {
  const { me } = useShelf()
  const people = useMembers()
  const [q, setQ] = useState(f.q)
  useEffect(() => { if (f.q !== q.trim()) setQ(f.q) }, [f.q])
  useEffect(() => { if (q.trim() === f.q) return; const t = setTimeout(() => askFor({ q: q.trim() }), 150); return () => clearTimeout(t) }, [q])
  const labels = useMemo(() => [...new Map(tasks.flatMap((t) => t.labels).map((l) => [l.toLowerCase(), l])).values()].sort((a, b) => a.localeCompare(b)), [tasks])
  const who = f.who === 'me' ? 'Me' : f.who === 'none' ? 'Nobody' : f.who === 'agent' ? 'An agent' : f.who && nameIn(people, f.who)
  const person = (id: string) => askFor({ assignee: f.who === id ? null : id })
  return (
    <div className="flex flex-none items-center gap-1 overflow-x-auto px-3 pt-2.5 pb-3 [scrollbar-width:none] md:px-5" role="group" aria-label="Filter">
      <label className="mr-1 flex h-8 w-[180px] flex-none items-center gap-2 rounded-[7px] border border-line-strong bg-page px-2.5 text-faint focus-within:border-ink">
        <Search className="size-4 flex-none" />
        <input id="task-search" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') { setQ(''); e.currentTarget.blur() } }} placeholder="Find a task" aria-label="Find a task" className="w-full min-w-0 bg-transparent text-ink outline-none pointer-coarse:text-[16px]" />
      </label>
      <Chip name="Person" said={who}>
        <Item icon={<Face name={me.name} size={18} />} on={f.who === 'me'} onClick={() => person('me')}>Me</Item>
        {people.filter((p) => p.id !== me.id).map((p) => <Item key={p.id} icon={<Face name={p.name} size={18} />} on={f.who === p.id} onClick={() => person(p.id)}>{p.name}</Item>)}
        <Item icon={<Face name="An agent" agent size={18} />} on={f.who === 'agent'} onClick={() => person('agent')}>An agent</Item>
        <Rule />
        <Item on={f.who === 'none'} onClick={() => person('none')}>Nobody yet</Item>
      </Chip>
      <Chip name="Priority" said={few(f.priority.map((p) => PRIORITY_LABEL[p]))}>
        {PRIORITIES.map((p) => <Item key={p} icon={<Bars priority={p} />} on={f.priority.includes(p)} onClick={() => askFor({ priority: flip(f.priority, p).join(',') })}>{PRIORITY_LABEL[p]}</Item>)}
      </Chip>
      <Chip name="Label" said={few(f.label)}>
        {labels.map((l) => <Item key={l} on={f.label.includes(l)} onClick={() => askFor({ label: flip(f.label, l) })}><Label name={l} className="align-middle" /></Item>)}
        {!labels.length && <p className="px-2 py-1.5 text-faint">No labels yet.</p>}
      </Chip>
      {view === 'list' && <Chip name="Status" said={few(f.status.map((s) => TASK_STATUS_LABEL[s]))}>
        {TASK_STATUSES.map((s) => <Item key={s} icon={<TaskSign status={s} />} on={f.status.includes(s)} onClick={() => askFor({ status: flip(f.status, s).join(',') })}>{TASK_STATUS_LABEL[s]}</Item>)}
      </Chip>}
      {isFiltered(f) && <button className="tool flex-none" onClick={clear}><X />Clear</button>}
      {view === 'list' && <span className="ml-auto flex-none"><Menu align="end" width={180} trigger={<button className="tool">Group by <span className="font-semibold text-ink">{GROUP_LABEL[group]}</span><ChevronDown className="!size-3.5 opacity-60" /></button>}>
        {(Object.keys(GROUP_LABEL) as Group[]).map((g) => <Item key={g} on={g === group} onClick={() => { lastGroup.set(g); askFor({ group: g }) }}>{GROUP_LABEL[g]}</Item>)}
      </Menu></span>}
    </div>
  )
}
export const clear = () => askFor({ q: null, assignee: null, priority: null, label: null, status: null })

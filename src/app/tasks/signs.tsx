import type { Priority, Task, TaskStatus } from '@shared/types'
import { PRIORITY_LABEL, TASK_STATUS_LABEL } from '@shared/types'
import { CalendarDays } from 'lucide-react'
import { Face, StatusSign } from '../components/kit'
import { cx } from '../lib/ui'
import { dueOf, tintOf } from './model'
import { nameIn, useMembers } from './state'

/** The same signs a page has, for the same feeling: open, half, full, struck out. */
const SIGN: Record<TaskStatus, string> = { backlog: 'backlog', todo: 'draft', in_progress: 'review', done: 'agreed', canceled: 'outdated' }
export const TaskSign = ({ status, className = 'size-4' }: { status: TaskStatus; className?: string }) => <StatusSign status={SIGN[status]} className={className} />

const BARS: Record<Priority, number> = { none: 0, low: 1, medium: 2, high: 3, urgent: 3 }
/** Bars, like signal strength. Urgent is a full red sign, so it is told apart by shape as well. */
export function Bars({ priority, className = 'size-4' }: { priority: Priority; className?: string }) {
  if (priority === 'urgent') return <svg viewBox="0 0 16 16" className={className} aria-hidden><rect x="1" y="1" width="14" height="14" rx="4" fill="var(--t-red)" /><path d="M8 4.4v4.2M8 11.3v.2" stroke="var(--page)" strokeWidth="2" strokeLinecap="round" /></svg>
  const n = BARS[priority]
  return (
    <svg viewBox="0 0 16 16" className={className} aria-hidden fill={priority === 'high' ? 'var(--t-orange)' : 'currentColor'}>
      {n === 0 ? [2, 6.75, 11.5].map((x) => <rect key={x} x={x} y="7.25" width="2.5" height="1.5" rx=".75" opacity=".6" />)
        : [6, 9, 12].map((h, i) => <rect key={h} x={1.5 + i * 4.75} y={14 - h} width="3.5" height={h} rx="1.2" opacity={i < n ? 1 : 0.25} />)}
    </svg>
  )
}

export function DueTag({ task, icon = true }: { task: Pick<Task, 'due' | 'status'>; icon?: boolean }) {
  const due = dueOf(task)
  if (!due) return null
  return <span className={cx('inline-flex items-center gap-1 whitespace-nowrap', due.tone === 'late' && 'font-semibold text-(--t-red)', due.tone === 'today' && 'font-semibold text-(--t-orange)')}>{icon && <CalendarDays className="size-3.5 flex-none" />}{due.words}</span>
}

export const Label = ({ name, className }: { name: string; className?: string }) => <span className={cx('inline-block h-5 max-w-[150px] truncate rounded-[5px] px-1.5 text-[12px] leading-5 font-medium text-ink', className)} style={{ background: `var(--b-${tintOf(name)})` }}>{name}</span>
export function Labels({ names, most = 3 }: { names: string[]; most?: number }) {
  const rest = names.length - most
  return <>{names.slice(0, most).map((l) => <Label key={l} name={l} />)}{rest > 0 && <span className="text-[12px] text-faint" title={names.slice(most).join(', ')}>+{rest}</span>}</>
}

/** Who does it. More than three become a number. */
export function Faces({ task, size = 22, most = 3 }: { task: Pick<Task, 'assignees' | 'agent'>; size?: number; most?: number }) {
  const people = useMembers()
  const names = task.assignees.map((id) => nameIn(people, id))
  if (task.agent) names.unshift('')
  if (!names.length) return null
  const shown = names.length > most ? names.slice(0, most - 1) : names
  const all = [...(task.agent ? ['an agent'] : []), ...task.assignees.map((id) => nameIn(people, id))].join(', ')
  return (
    <span className="flex flex-none items-center" role="img" aria-label={`For ${all}`} title={all}>
      {shown.map((n, i) => <span key={i} className="-ml-0.5 rounded-full ring-2 ring-page first:ml-0"><Face name={n} agent={task.agent && i === 0} size={size} /></span>)}
      {names.length > shown.length && <span className="-ml-0.5 grid place-items-center rounded-full bg-hover text-[10.5px] font-bold text-soft ring-2 ring-page tabular-nums" style={{ minWidth: size, height: size }}>+{names.length - shown.length}</span>}
    </span>
  )
}
export const signLabel = (t: Task) => `${TASK_STATUS_LABEL[t.status]}, ${PRIORITY_LABEL[t.priority]}`

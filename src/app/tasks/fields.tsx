/** A task's properties as buttons that say what they hold. Shared by the panel and the window for a new task. */
import { PRIORITY_LABEL, TASK_STATUS_LABEL } from '@shared/types'
import { CalendarDays, Tag, UserRound } from 'lucide-react'
import type { ReactElement, ReactNode } from 'react'
import { ArrowSign, Face } from '../components/kit'
import { titleOf } from '../lib/shelf'
import { Pick, type Fields, type Kind } from './pick'
import { Bars, DueTag, Faces, Label, TaskSign } from './signs'
import { nameIn, taskById, useMembers } from './state'

/** `empty`: what it says when nothing is chosen. */
export function useSaid(v: Fields): Record<Kind, { icon: ReactNode; said: ReactNode; empty: string }> {
  const people = useMembers()
  const up = v.parent ? taskById(v.parent) : undefined
  const names = [...(v.agent ? ['An agent'] : []), ...v.assignees.map((id) => nameIn(people, id))]
  return {
    status: { icon: <TaskSign status={v.status} />, said: TASK_STATUS_LABEL[v.status], empty: '' },
    priority: { icon: <Bars priority={v.priority} />, said: v.priority !== 'none' && PRIORITY_LABEL[v.priority], empty: 'No priority' },
    people: { icon: names.length === 0 ? <UserRound /> : names.length === 1 ? <Face name={names[0]} agent={v.agent} size={20} /> : <Faces task={v} size={20} />, said: names.length > 2 ? `${names.length} people` : names.join(', '), empty: 'Nobody yet' },
    due: { icon: <CalendarDays />, said: v.due && <DueTag task={v} icon={false} />, empty: 'No due day' },
    labels: { icon: v.labels.length ? null : <Tag />, said: v.labels.length > 0 && <span className="flex flex-wrap gap-1">{v.labels.map((l) => <Label key={l} name={l} />)}</span>, empty: 'No labels' },
    doc: { icon: <ArrowSign />, said: v.doc && (titleOf(v.doc) || 'Untitled'), empty: 'No page' },
    parent: { icon: up ? <TaskSign status={up.status} /> : null, said: up?.title, empty: 'On its own' },
  }
}
export const PickField = ({ kind, value, set, self, trigger }: { kind: Kind; value: Fields; set: (c: Partial<Fields>) => void; self?: string; trigger: ReactElement }) => <Pick kind={kind} value={value} set={set} self={self} trigger={trigger} />

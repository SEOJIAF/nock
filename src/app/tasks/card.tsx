/** One task on the board, and what a card and a row can both do. */
import type { Task } from '@shared/types'
import { ArrowDown, ArrowUp, CalendarDays, Link2, ListChecks, MoreHorizontal, SignalHigh, Tag, Trash2, UserRound } from 'lucide-react'
import { memo, useEffect } from 'react'
import { ArrowSign, Item, Menu, Rule } from '../components/kit'
import { home, titleOf, useShelf } from '../lib/shelf'
import { store, useStore } from '../lib/store'
import { copy, cx } from '../lib/ui'
import { Pick, type Kind } from './pick'
import { Bars, DueTag, Faces, Labels, signLabel, TaskSign } from './signs'
import { change, openTask, trash } from './state'

export const taskLink = (ref: string) => `${home}/tasks?task=${ref}`
export const linkOf = (id: string) => document.querySelector<HTMLElement>(`[data-task="${CSS.escape(id)}"]`)

// ——— picking something for a card or a row ———
const picking = store<{ id: string; kind: Kind; anchor: HTMLElement } | null>(null)
export const pickFor = (id: string, kind: Kind, anchor?: HTMLElement | null) => { const at = anchor ?? linkOf(id)?.closest<HTMLElement>('[data-card]'); if (at) picking.set({ id, kind, anchor: at }) }
export function Picking() {
  const p = useStore(picking)
  const { tasks } = useShelf()
  const t = p && tasks?.find((x) => x.id === p.id)
  // It moved, or was filtered away: the window has nothing to hang on to.
  useEffect(() => { if (p && (!t || !p.anchor.isConnected)) picking.set(null) })
  useEffect(() => () => picking.set(null), [])
  return p && t ? <Pick key={p.id + p.kind} kind={p.kind} value={t} self={t.id} set={(c) => void change(t.id, c)} anchor={p.anchor} back={() => linkOf(t.id)} onClose={() => picking.set(null)} /> : null
}

const KEYS: Record<string, Kind> = { s: 'status', a: 'people', p: 'priority', d: 'due', l: 'labels' }
/** Single keys on the task that has the keyboard. Moving about and moving it are up to the board and the list. */
export function onTaskKey(e: React.KeyboardEvent): string | null {
  const id = (e.target as HTMLElement).dataset?.task
  if (!id || e.ctrlKey || e.metaKey || e.altKey) return null
  const kind = !e.shiftKey && KEYS[e.key.toLowerCase()]
  if (kind) { e.preventDefault(); pickFor(id, kind); return null }
  return id
}

export type Step = 'up' | 'down' | 'top'
export function TaskMenu({ task: t, step, className }: { task: Task; step?: (id: string, to: Step) => void; className?: string }) {
  // The menu gives the keyboard back first, then the next window takes it.
  const pick = (kind: Kind) => setTimeout(() => pickFor(t.id, kind), 30)
  return (
    <Menu align="end" width={216} trigger={<button aria-label={`More for ${t.ref}`} className={cx('relative z-10 grid size-7 flex-none place-items-center rounded-md text-soft opacity-0 group-hover:opacity-100 hover:bg-hover hover:text-ink focus-visible:opacity-100 data-popup-open:bg-hover data-popup-open:opacity-100 pointer-coarse:opacity-100', className)}><MoreHorizontal className="size-4" /></button>}>
      <Item icon={<TaskSign status={t.status} />} keys="S" onClick={() => pick('status')}>Move to…</Item>
      <Item icon={<UserRound />} keys="A" onClick={() => pick('people')}>Who does it…</Item>
      <Item icon={<SignalHigh />} keys="P" onClick={() => pick('priority')}>Priority…</Item>
      <Item icon={<CalendarDays />} keys="D" onClick={() => pick('due')}>Due day…</Item>
      <Item icon={<Tag />} keys="L" onClick={() => pick('labels')}>Labels…</Item>
      {step && <>
        <Rule />
        <Item icon={<ArrowUp />} keys="Shift ↑" onClick={() => step(t.id, 'up')}>Move up</Item>
        <Item icon={<ArrowDown />} keys="Shift ↓" onClick={() => step(t.id, 'down')}>Move down</Item>
        <Item icon={<ArrowUp />} onClick={() => step(t.id, 'top')}>Move to the top</Item>
      </>}
      <Rule />
      <Item icon={<Link2 />} onClick={() => void copy(location.origin + taskLink(t.ref), 'Link copied')}>Copy link</Item>
      <Item icon={<Trash2 />} danger onClick={() => void trash(t.id)}>Move to trash</Item>
    </Menu>
  )
}

/** Opens the task beside the board. With Ctrl it is a link like any other. The whole card can be clicked. */
export const TaskLink = ({ task: t, open, className }: { task: Task; open: boolean; className?: string }) => (
  <a data-task={t.id} href={taskLink(t.ref)} draggable={false} aria-current={open || undefined} aria-description={signLabel(t)} className={cx('outline-none after:absolute after:inset-0', className)}
    onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); openTask(t.ref) }}>{t.title}</a>
)

interface CardProps { task: Task; open: boolean; /** The title of the task it is part of. */ up?: string; kids?: { done: number; all: number }; step?: (id: string, to: Step) => void; lifted?: boolean }
export const Card = memo(function Card({ task: t, open, up, kids, step, lifted }: CardProps) {
  const quiet = t.status === 'canceled' || t.status === 'done'
  return (
    <div data-card className={cx('group relative rounded-lg bg-page p-3 pb-2.5 select-none has-[[data-task]:focus-visible]:outline-2 has-[[data-task]:focus-visible]:outline-offset-1 has-[[data-task]:focus-visible]:outline-ink', open ? 'ring-2 ring-sign' : 'ring-1 ring-line hover:ring-line-strong', lifted && 'scale-[1.02] cursor-grabbing shadow-(--shade)')}>
      {up && <p className="mb-0.5 truncate pr-7 text-[12px] text-faint">{up}</p>}
      <TaskLink task={t} open={open} className={cx('line-clamp-3 pr-6 text-[14.5px] leading-[1.35] font-medium [overflow-wrap:anywhere]', quiet && 'text-soft', t.status === 'canceled' && 'line-through decoration-line-strong')} />
      <TaskMenu task={t} step={step} className="!absolute top-2 right-2" />
      {t.labels.length > 0 && <div className="mt-2 flex flex-wrap items-center gap-1"><Labels names={t.labels} /></div>}
      <div className="mt-2 flex min-h-[22px] flex-wrap items-center gap-x-2.5 gap-y-1 text-[12.5px] text-faint tabular-nums">
        <span className="inline-flex flex-none items-center gap-1.5 whitespace-nowrap">{t.priority !== 'none' && <Bars priority={t.priority} className="size-3.5" />}{t.ref}</span>
        <DueTag task={t} icon={!kids} />
        {kids && <span className="inline-flex items-center gap-1" title={`${kids.done} of ${kids.all} subtasks done`}><ListChecks className="size-3.5" />{kids.done}/{kids.all}</span>}
        {t.doc && titleOf(t.doc) !== undefined && <span title={`Belongs to ${titleOf(t.doc) || 'Untitled'}`}><ArrowSign className="size-3.5" /></span>}
        <span className="ml-auto"><Faces task={t} most={kids && t.due ? 2 : 3} /></span>
      </div>
    </div>
  )
})

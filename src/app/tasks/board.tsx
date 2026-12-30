/** The board: a lane for each status. Cards are dragged, or moved with Shift and the arrow keys, or from their menu. */
import { closestCenter, DndContext, DragOverlay, getFirstCollision, MeasuringStrategy, MouseSensor, pointerWithin, rectIntersection, TouchSensor, useDroppable, useSensor, useSensors, type CollisionDetection, type DragEndEvent, type DragOverEvent, type UniqueIdentifier } from '@dnd-kit/core'
import { arrayMove, SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS as Css } from '@dnd-kit/utilities'
import { TASK_STATUS_LABEL, TASK_STATUSES, type Task, type TaskAsk, type TaskStatus } from '@shared/types'
import { ChevronsLeftRight, ChevronsRightLeft, Plus } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Tool } from '../components/kit'
import { useStore } from '../lib/store'
import { cx } from '../lib/ui'
import { Card, linkOf, onTaskKey, type Step } from './card'
import { beforeOf, columnsOf, kidsOf, type Columns } from './model'
import { TaskSign } from './signs'
import { folded, newTask, place } from './state'

const EMPTY: Record<TaskStatus, string> = { backlog: 'Nothing waiting.', todo: 'Nothing to pick up.', in_progress: 'Nobody is on anything.', done: 'Nothing finished yet.', canceled: 'Nothing canceled.' }
const laneOf = (id: UniqueIdentifier | undefined) => (String(id).startsWith('lane:') ? (String(id).slice(5) as TaskStatus) : null)
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const setFold = (s: TaskStatus, on: boolean) => folded.set((f) => (on ? [...f, s] : f.filter((x) => x !== s)))

export function Board({ tasks, shown, open, start }: { tasks: Task[]; shown: Task[]; open: string | null; start: TaskAsk }) {
  const closed = useStore(folded)
  const byId = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks])
  const full = useMemo(() => columnsOf(tasks), [tasks])
  const seen = useMemo(() => columnsOf(shown), [shown])
  const kids = useMemo(() => kidsOf(tasks), [tasks])
  /** While a card is in the hand the lanes are a copy, so nobody else's change pulls them away. */
  const [hand, setHand] = useState<{ id: string; lanes: Columns } | null>(null)
  const lanes = hand?.lanes ?? seen
  const now = useRef({ seen, full, lanes })
  now.current = { seen, full, lanes }

  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 5 } }), useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }))
  const hits: CollisionDetection = useCallback((args) => {
    const under = pointerWithin(args)
    const all = under.length ? under : rectIntersection(args)
    const card = all.find((c) => !laneOf(c.id))
    if (card) return [card]
    const lane = laneOf(getFirstCollision(all, 'id') ?? undefined)
    if (!lane) return []
    const ids = new Set<UniqueIdentifier>(folded.get().includes(lane) ? [] : now.current.lanes[lane])
    const near = closestCenter({ ...args, droppableContainers: args.droppableContainers.filter((d) => ids.has(d.id)) })
    return near.length ? [near[0]] : [{ id: `lane:${lane}` }]
  }, [])
  const where = (id: UniqueIdentifier) => laneOf(id) ?? TASK_STATUSES.find((s) => lanes[s].includes(String(id))) ?? null

  function over({ active, over }: DragOverEvent) {
    if (!over || !hand) return
    const [from, to] = [where(active.id), where(over.id)]
    // A folded lane takes the card when it is let go. Until then the card stays where it was.
    if (!from || !to || from === to || closed.includes(to)) return
    const id = String(active.id)
    const line = [...lanes[to]]
    const at = line.indexOf(String(over.id))
    const r = active.rect.current.translated
    const below = !!r && r.top + r.height / 2 > over.rect.top + over.rect.height / 2
    line.splice(at < 0 ? line.length : at + (below ? 1 : 0), 0, id)
    setHand({ id, lanes: { ...lanes, [from]: lanes[from].filter((x) => x !== id), [to]: line } })
  }
  function drop({ active, over }: DragEndEvent) {
    setHand(null)
    const id = String(active.id)
    const was = byId.get(id)
    const to = over && where(over.id)
    if (!was || !to) return
    if (closed.includes(to)) { if (was.status !== to) place(id, to, null); return }
    const line = lanes[to]
    const at = line.indexOf(String(over.id))
    const next = at < 0 ? line : arrayMove(line, line.indexOf(id), at)
    if (was.status === to && next.join() === seen[to].join()) return
    place(id, to, beforeOf(id, next, full[to]))
  }
  // Letting go of a card is not a click on it.
  useEffect(() => {
    if (!hand) return
    const stop = (e: MouseEvent) => { e.preventDefault(); e.stopPropagation() }
    addEventListener('click', stop, true)
    return () => { setTimeout(() => removeEventListener('click', stop, true), 0) }
  }, [!!hand])

  // ——— without a mouse ———
  const focus = (id: string) => requestAnimationFrame(() => { const el = linkOf(id); el?.focus(); el?.closest('[data-card]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) })
  const step = useCallback((id: string, to: Step | 'left' | 'right') => {
    const { seen, full } = now.current
    const s = TASK_STATUSES.findIndex((x) => seen[x].includes(id))
    if (s < 0) return
    const from = TASK_STATUSES[s]
    const line = seen[from], at = line.indexOf(id)
    if (to === 'left' || to === 'right') {
      const next = TASK_STATUSES[s + (to === 'left' ? -1 : 1)]
      if (!next) return
      if (folded.get().includes(next)) setFold(next, false)
      const there = [...seen[next]]
      there.splice(Math.min(at, there.length), 0, id)
      place(id, next, beforeOf(id, there, full[next]))
    } else {
      const want = to === 'up' ? at - 1 : to === 'down' ? at + 1 : 0
      if (want < 0 || want >= line.length || want === at) return
      place(id, from, beforeOf(id, arrayMove(line, at, want), full[from]))
    }
    focus(id)
  }, [])
  function keys(e: React.KeyboardEvent) {
    const id = onTaskKey(e)
    if (!id || !e.key.startsWith('Arrow')) return
    e.preventDefault()
    const to = e.key.slice(5).toLowerCase() as 'up' | 'down' | 'left' | 'right'
    if (e.shiftKey) { step(id, to); return }
    const open = TASK_STATUSES.filter((s) => !closed.includes(s) && lanes[s].length)
    const s = open.findIndex((x) => lanes[x].includes(id))
    const at = lanes[open[s]].indexOf(id)
    const goal = to === 'up' ? lanes[open[s]][at - 1] : to === 'down' ? lanes[open[s]][at + 1] : (() => { const l = lanes[open[s + (to === 'left' ? -1 : 1)]]; return l?.[Math.min(at, l.length - 1)] })()
    if (goal) focus(goal)
  }

  // The open task stays in sight beside its panel.
  const openId = open && tasks.find((t) => t.ref === open)?.id
  useEffect(() => { if (openId) linkOf(openId)?.closest('[data-card]')?.scrollIntoView({ block: 'nearest', inline: 'center' }) }, [openId])

  const held = hand && byId.get(hand.id)
  const upOf = (t: Task) => (t.parent ? byId.get(t.parent)?.title : undefined)
  return (
    <DndContext sensors={sensors} collisionDetection={hits} measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
      accessibility={{ announcements: { onDragStart: () => undefined, onDragOver: () => undefined, onDragEnd: () => undefined, onDragCancel: () => undefined } }}
      onDragStart={({ active }) => setHand({ id: String(active.id), lanes: seen })} onDragOver={over} onDragEnd={drop} onDragCancel={() => setHand(null)}>
      <div className={cx('flex min-h-0 flex-1 gap-2 overflow-x-auto px-3 pb-3 md:px-5 md:pb-5', !hand && 'max-md:snap-x max-md:snap-proximity max-md:scroll-px-3')} onKeyDown={keys}>
        {TASK_STATUSES.map((s) => (
          <Lane key={s} status={s} ids={lanes[s]} count={full[s].length} byId={byId} kids={kids} open={open} step={step} fold={closed.includes(s)} start={start} holding={!!hand} />
        ))}
      </div>
      <DragOverlay dropAnimation={calm() ? null : { duration: 180, easing: 'cubic-bezier(.2,.8,.2,1)' }}>{held && <Card task={held} open={false} up={upOf(held)} kids={kids.get(held.id)} lifted />}</DragOverlay>
    </DndContext>
  )
}

const PAGE = 40
interface LaneProps { status: TaskStatus; ids: string[]; count: number; byId: Map<string, Task>; kids: Map<string, { done: number; all: number }>; open: string | null; step: (id: string, to: Step) => void; fold: boolean; start: TaskAsk; holding: boolean }
function Lane({ status, ids, count, byId, kids, open, step, fold, start, holding }: LaneProps) {
  const { setNodeRef, isOver } = useDroppable({ id: `lane:${status}` })
  const [most, setMost] = useState(PAGE)
  const name = TASK_STATUS_LABEL[status]
  const tail = useRef<HTMLButtonElement>(null)
  const more = ids.length > most
  // Long lanes are drawn as far as somebody has scrolled.
  useEffect(() => {
    if (!more || !tail.current) return
    const o = new IntersectionObserver(([e]) => { if (e.isIntersecting) setMost((m) => m + PAGE) }, { rootMargin: '300px' })
    o.observe(tail.current)
    return () => o.disconnect()
  }, [more, most])
  if (fold) return (
    <button ref={setNodeRef} onClick={() => setFold(status, false)} aria-label={`Open ${name}, ${count}`} title={`Open ${name}`} className={cx('flex w-11 flex-none flex-col items-center gap-2.5 rounded-xl bg-shell py-3.5 text-soft hover:bg-hover hover:text-ink', isOver && 'bg-hover ring-2 ring-ink ring-inset')}>
      <TaskSign status={status} /><span className="font-semibold [writing-mode:vertical-rl]">{name}</span><span className="key">{count || ''}</span>
    </button>
  )
  const drawn = ids.slice(0, most)
  return (
    <section aria-label={`${name}, ${count}`} className="group/lane flex max-w-[360px] min-w-[256px] flex-1 flex-col rounded-xl bg-shell max-md:w-[82vw] max-md:flex-none max-md:snap-start">
      <header className="flex h-11 flex-none items-center gap-2 pr-1.5 pl-3">
        <TaskSign status={status} className="size-4 text-soft" />
        <h2 className="font-semibold">{name}</h2>
        <span className="key flex-1">{ids.length === count || holding ? count || '' : `${ids.length} of ${count}`}</span>
        <Tool label={`Fold ${name}`} className="opacity-0 group-hover/lane:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100" onClick={() => setFold(status, true)}><ChevronsRightLeft /></Tool>
        <Tool label={`New task in ${name}`} onClick={() => newTask({ ...start, status })}><Plus /></Tool>
      </header>
      <div ref={setNodeRef} className={cx('min-h-0 flex-1 overflow-y-auto overscroll-y-contain rounded-xl px-2 pt-0.5 pb-3', isOver && !ids.length && 'ring-2 ring-line-strong ring-inset')}>
        <SortableContext items={drawn} strategy={verticalListSortingStrategy}>
          <ul className="flex flex-col gap-2">
            {drawn.map((id) => { const t = byId.get(id); return t && <Spot key={id} task={t} up={t.parent ? byId.get(t.parent)?.title : undefined} open={open === t.ref} kids={kids.get(id)} step={step} /> })}
          </ul>
        </SortableContext>
        {more && <button ref={tail} className="tool mt-2 w-full" onClick={() => setMost((m) => m + PAGE)}><ChevronsLeftRight className="rotate-90" />{ids.length - most} more</button>}
        {!ids.length && <p className="px-1.5 py-2 text-faint">{count ? 'Nothing here fits the filter.' : EMPTY[status]}</p>}
      </div>
    </section>
  )
}

function Spot({ task, open, up, kids, step }: { task: Task; open: boolean; up?: string; kids?: { done: number; all: number }; step: (id: string, to: Step) => void }) {
  const { setNodeRef, listeners, transform, transition, isDragging } = useSortable({ id: task.id, transition: { duration: 180, easing: 'cubic-bezier(.2,.8,.2,1)' } })
  return (
    <li ref={setNodeRef} {...listeners} style={{ transform: Css.Translate.toString(transform), transition }} className="touch-manipulation">
      {/* The card stays the same element: a finger that holds one that is taken away is no longer heard. */}
      <div className={cx('rounded-lg', isDragging && 'bg-hover *:invisible')}><Card task={task} open={open} up={up} kids={kids} step={step} /></div>
    </li>
  )
}

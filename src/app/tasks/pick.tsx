/** One window to pick anything for a task: its status, who does it, when. Used from cards, rows, the panel and the window for a new one. */
import { Popover } from '@base-ui/react/popover'
import { PRIORITIES, PRIORITY_LABEL, TASK_STATUS_LABEL, TASK_STATUSES, type Task } from '@shared/types'
import { Command } from 'cmdk'
import { Check, ChevronLeft, ChevronRight, Plus, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react'
import { ArrowSign, Face } from '../components/kit'
import { useShelf } from '../lib/shelf'
import { cx } from '../lib/ui'
import { dateOf, dayOf, plus } from './model'
import { Bars, Label, TaskSign } from './signs'
import { useMembers } from './state'

export type Kind = 'status' | 'priority' | 'people' | 'due' | 'labels' | 'doc' | 'parent'
export type Fields = Pick<Task, 'status' | 'priority' | 'assignees' | 'agent' | 'labels' | 'due' | 'doc' | 'parent'>
interface Body { kind: Kind; value: Fields; set: (change: Partial<Fields>) => void; self?: string; close: () => void }
const TITLE: Record<Kind, string> = { status: 'Move to', priority: 'Priority', people: 'Who does it', due: 'Due day', labels: 'Labels', doc: 'Page', parent: 'Part of' }

export function Pick({ trigger, anchor, back, onClose, align = 'start', ...body }: Omit<Body, 'close'> & { align?: 'start' | 'end' } & ({ trigger: ReactElement; anchor?: undefined; back?: undefined; onClose?: undefined } | { trigger?: undefined; anchor: HTMLElement; /** Where the keyboard goes afterwards. */ back: () => HTMLElement | null; onClose: () => void })) {
  const [own, setOwn] = useState(false)
  const open = anchor ? true : own
  const close = () => { setOwn(false); onClose?.() }
  return (
    <Popover.Root open={open} onOpenChange={(o) => (o ? setOwn(true) : close())}>
      {trigger && <Popover.Trigger render={trigger} />}
      <Popover.Portal>
        <Popover.Positioner anchor={anchor} align={align} side="bottom" sideOffset={6} collisionPadding={8} className="isolate z-50">
          <Popover.Popup aria-label={TITLE[body.kind]} finalFocus={back} className="w-[264px] origin-(--transform-origin) rounded-[10px] bg-page text-ink shadow-(--shade) ring-1 ring-line outline-none duration-100 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95">
            {body.kind === 'due' ? <Days {...body} close={close} /> : <Lines {...body} close={close} />}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

interface Line { id: string; text: string; icon: ReactNode; on: boolean; pick: () => void; keep?: boolean }
const without = (list: string[], x: string) => list.filter((y) => y !== x)

function useLines({ kind, value, set, self }: Omit<Body, 'close'>): Line[] {
  const { me, docs, tasks = [] } = useShelf()
  const people = useMembers()
  if (kind === 'status') return TASK_STATUSES.map((s) => ({ id: s, text: TASK_STATUS_LABEL[s], icon: <TaskSign status={s} />, on: value.status === s, pick: () => { if (s !== value.status) set({ status: s }) } }))
  if (kind === 'priority') return PRIORITIES.map((p) => ({ id: p, text: PRIORITY_LABEL[p], icon: <Bars priority={p} />, on: value.priority === p, pick: () => set({ priority: p }) }))
  if (kind === 'people') {
    const known = new Set(people.map((p) => p.id))
    const line = (id: string, name: string, text = name): Line => { const on = value.assignees.includes(id); return { id, text, icon: <Face name={name} size={20} />, on, keep: true, pick: () => set({ assignees: on ? without(value.assignees, id) : [...value.assignees, id] }) } }
    const mine = people.find((p) => p.id === me.id)
    return [
      ...(mine ? [line(mine.id, mine.name, `${mine.name} (you)`)] : []),
      ...people.filter((p) => p.id !== me.id).sort((a, b) => a.name.localeCompare(b.name)).map((p) => line(p.id, p.name)),
      ...value.assignees.filter((a) => people.length && !known.has(a)).map((a) => line(a, 'Someone who left')),
      { id: 'agent', text: 'An agent', icon: <Face name="An agent" agent size={20} />, on: value.agent, keep: true, pick: () => set({ agent: !value.agent }) },
    ]
  }
  if (kind === 'labels') {
    const known = new Map<string, string>()
    for (const l of [...value.labels, ...tasks.flatMap((t) => t.labels)]) if (!known.has(l.toLowerCase())) known.set(l.toLowerCase(), l)
    return [...known.values()].sort((a, b) => a.localeCompare(b)).map((l) => { const on = value.labels.some((x) => x.toLowerCase() === l.toLowerCase()); return { id: l, text: l, icon: null, on, keep: true, pick: () => set({ labels: on ? value.labels.filter((x) => x.toLowerCase() !== l.toLowerCase()) : [...value.labels, l] }) } })
  }
  if (kind === 'doc') return [
    ...(value.doc ? [{ id: '-', text: 'No page', icon: <X />, on: false, pick: () => set({ doc: null }) }] : []),
    ...docs.filter((d) => !d.trashedAt).sort((a, b) => b.updatedAt - a.updatedAt).map((d) => ({ id: d.id, text: d.title || 'Untitled', icon: <ArrowSign />, on: value.doc === d.id, pick: () => set({ doc: d.id }) })),
  ]
  // Not itself, nor anything under it.
  const under = new Set(self ? [self] : [])
  for (let size = -1; size !== under.size;) { size = under.size; for (const t of tasks) if (t.parent && under.has(t.parent)) under.add(t.id) }
  return [
    ...(value.parent ? [{ id: '-', text: 'On its own', icon: <X />, on: false, pick: () => set({ parent: null }) }] : []),
    ...tasks.filter((t) => !under.has(t.id)).sort((a, b) => b.updatedAt - a.updatedAt).map((t) => ({ id: t.id, text: `${t.ref} ${t.title}`, icon: <TaskSign status={t.status} />, on: value.parent === t.id, pick: () => set({ parent: t.id }) })),
  ]
}

const ASK: Record<Exclude<Kind, 'due'>, string> = { status: 'Move to…', priority: 'Set priority…', people: 'Find somebody…', labels: 'Find or make a label…', doc: 'Find a page…', parent: 'Find a task…' }
function Lines({ close, ...p }: Body) {
  const [q, setQ] = useState('')
  const lines = useLines(p)
  const words = q.trim().toLowerCase()
  // A long list only shows what can be read. The rest is found by typing.
  const shown = lines.filter((l) => l.text.toLowerCase().includes(words)).slice(0, 50)
  const fresh = p.kind === 'labels' && words && !lines.some((l) => l.text.toLowerCase() === words) ? q.trim().slice(0, 40) : ''
  return (
    <Command shouldFilter={false} loop defaultValue={lines.find((l) => l.on)?.id}>
      <Command.Input value={q} onValueChange={setQ} placeholder={ASK[p.kind as Exclude<Kind, 'due'>]} className="h-10 w-full border-b border-line bg-transparent px-3 outline-none pointer-coarse:text-[16px]" />
      <Command.List className="max-h-[280px] overflow-y-auto p-1.5">
        {shown.map((l) => (
          <Command.Item key={l.id} value={l.id} onSelect={() => { l.pick(); if (!l.keep) close(); else setQ('') }} className="flex min-h-8 cursor-pointer items-center gap-2.5 rounded-md px-2 py-1 data-[selected=true]:bg-hover [&_svg]:flex-none">
            {l.icon && <span className="grid w-5 flex-none place-items-center text-soft [&>svg]:size-4">{l.icon}</span>}
            <span className="min-w-0 flex-1 truncate">{p.kind === 'labels' ? <Label name={l.text} className="align-middle" /> : l.text}</span>
            {l.on && <Check aria-label="chosen" className="size-4" />}
          </Command.Item>
        ))}
        {fresh && <Command.Item value="make" onSelect={() => { p.set({ labels: [...p.value.labels, fresh] }); setQ('') }} className="flex min-h-8 cursor-pointer items-center gap-2.5 rounded-md px-2 data-[selected=true]:bg-hover"><Plus className="size-4 flex-none text-soft" /><span className="truncate">Make “{fresh}”</span></Command.Item>}
        {!shown.length && !fresh && <p className="px-2 py-1.5 text-faint">{words ? 'Nothing by that name.' : p.kind === 'labels' ? 'No labels yet. Type one.' : p.kind === 'doc' ? 'No pages yet.' : 'Nothing here yet.'}</p>}
      </Command.List>
    </Command>
  )
}

const starts = () => { try { const l = new Intl.Locale(navigator.language) as any; return ((l.getWeekInfo?.() ?? l.weekInfo)?.firstDay ?? 1) % 7 } catch { return 1 } }
function Days({ value, set, close }: Body) {
  const today = dayOf(new Date())
  const [at, setAt] = useState(value.due ?? today)
  const grid = useRef<HTMLDivElement>(null)
  const moved = useRef(false)
  useEffect(() => { if (moved.current) grid.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus() }, [at])
  const pick = (due: string | null) => { set({ due }); close() }
  const month = dateOf(at)
  const first = new Date(month.getFullYear(), month.getMonth(), 1)
  const start = plus(dayOf(first), -((first.getDay() - starts() + 7) % 7))
  const days = Array.from({ length: 42 }, (_, i) => plus(start, i))
  const turn = (n: number) => { moved.current = false; const d = new Date(month.getFullYear(), month.getMonth() + n, 1); setAt(dayOf(d)) }
  const monday = plus(today, ((8 - dateOf(today).getDay()) % 7) || 7)
  const STEP: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }
  return (
    <div className="p-2">
      <div className="mb-1.5 grid grid-cols-3 gap-1">
        {([['Today', today], ['Tomorrow', plus(today, 1)], ['Monday', monday]] as const).map(([l, d]) => <button key={l} className="tool !px-1" onClick={() => pick(d)}>{l}</button>)}
      </div>
      <div className="flex items-center border-t border-line pt-1.5">
        <span className="flex-1 pl-2 font-semibold" aria-live="polite">{month.toLocaleDateString([], { month: 'long', year: 'numeric' })}</span>
        <button className="tool" aria-label="Month before" onClick={() => turn(-1)}><ChevronLeft /></button>
        <button className="tool" aria-label="Month after" onClick={() => turn(1)}><ChevronRight /></button>
      </div>
      <div ref={grid} className="grid grid-cols-7 text-center tabular-nums" onKeyDown={(e) => { const n = STEP[e.key]; if (n) { e.preventDefault(); moved.current = true; setAt(plus(at, n)) } }}>
        {days.slice(0, 7).map((d) => <span key={d} className="py-1 text-[12px] text-faint" aria-hidden>{dateOf(d).toLocaleDateString([], { weekday: 'narrow' })}</span>)}
        {days.map((d) => {
          const on = d === value.due
          return <button key={d} tabIndex={d === at ? 0 : -1} aria-pressed={on} aria-current={d === today ? 'date' : undefined} aria-label={dateOf(d).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })} onClick={() => pick(d)}
            className={cx('grid h-8 place-items-center rounded-md', on ? 'bg-ink font-semibold text-page' : 'hover:bg-hover', !on && d.slice(0, 7) !== at.slice(0, 7) && 'text-faint', d === today && !on && 'font-bold underline underline-offset-4')}>{Number(d.slice(8))}</button>
        })}
      </div>
      {value.due && <button className="tool mt-1 w-full" onClick={() => pick(null)}><X />No due day</button>}
    </div>
  )
}

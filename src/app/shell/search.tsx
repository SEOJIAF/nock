import { STATUS_LABEL } from '@shared/types'
import { Command } from 'cmdk'
import { Bot, Building2, CircleHelp, ShieldUser, FilePlus2, SquareCheckBig, SquareKanban, Moon, Search as Glass, LogOut, Settings, Sun, UserPlus } from 'lucide-react'
import { Fragment, useEffect, useState, type ReactNode } from 'react'
import type { Found } from '../../worker/workspace'
import { newDoc } from '../app'
import { StatusSign } from '../components/kit'
import { Dialog, DialogContent, DialogTitle } from '../components/ui/dialog'
import { api } from '../lib/api'
import { look, tone } from '../lib/look'
import { ago, go, openDoc, useShelf } from '../lib/shelf'
import { useStore } from '../lib/store'
import { panel } from '../lib/ui'
import { TaskSign } from '../tasks/signs'
import { newTask, startHere } from '../tasks/state'

/** Words that were found come between two marks the server puts there. */
const Lit = ({ text }: { text: string }) => <>{text.split(/(\u0002.*?\u0003)/).map((t, n) => (t[0] === "\u0002" ? <mark key={n} className="rounded-sm bg-(--sel) text-inherit">{t.slice(1, -1)}</mark> : <Fragment key={n}>{t}</Fragment>))}</>

export function Search() {
  const open = useStore(panel) === 'search'
  const dark = useStore(tone) === 'dark'
  const { docs, me, place, tasks = [] } = useShelf()
  const [q, setQ] = useState('')
  const [found, setFound] = useState<Found[]>([])
  useEffect(() => { if (open) { setQ(''); setFound([]) } }, [open])
  useEffect(() => {
    if (!q.trim()) { setFound([]); return }
    let on = true
    const t = setTimeout(() => api.search(q).then((r) => { if (on) setFound(r) }, () => {}), 90)
    return () => { on = false; clearTimeout(t) }
  }, [q])
  const [at, setAt] = useState('')
  const run = (f: () => void) => { panel.set(null); f() }
  const words = q.trim().toLowerCase()
  const live = docs.filter((d) => !d.trashedAt)
  const recent = live.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 7)
  const byTitle = words ? live.filter((d) => d.title.toLowerCase().includes(words)).slice(0, 6) : []
  const inTasks = words ? tasks.filter((t) => t.title.toLowerCase().includes(words) || t.ref.toLowerCase() === words).slice(0, 5) : []
  const inText = found.filter((f) => !byTitle.some((d) => d.id === f.id))
  const actions: [string, ReactNode, () => void][] = ([
    ['New page', <FilePlus2 />, () => void newDoc()],
    ['New task', <SquareCheckBig />, () => newTask(startHere())],
    ['Tasks', <SquareKanban />, () => go('/tasks')],
    ['Still open', <CircleHelp />, () => go('/open')],
    ['Connect an agent', <Bot />, () => panel.set('connect')],
    [dark ? 'Light colors' : 'Dark colors', dark ? <Sun /> : <Moon />, () => look.set(dark ? 'light' : 'dark')],
    ...(place.role !== 'member' ? [['Invite someone', <UserPlus />, () => panel.set('people')]] : []),
    ...(me.admin ? [['Admin', <ShieldUser />, () => location.assign('/admin')]] : []),
    ...(me.agent ? [] : [['Start another company', <Building2 />, () => location.assign('/new')]]),
    ['Settings', <Settings />, () => panel.set('settings')],
    ...(me.agent ? [] : [['Sign out', <LogOut />, () => void api.signOut()]]),
  ] as [string, ReactNode, () => void][]).filter(([l]) => !words || l.toLowerCase().includes(words))
  const first = !words ? recent[0]?.id : (byTitle[0]?.id ?? inTasks[0]?.id ?? (inText[0] ? `in-${inText[0].id}` : (actions[0]?.[0] ?? 'make')))
  useEffect(() => { setAt(first ?? 'New page') }, [first, open])
  const line = 'flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 data-[selected=true]:bg-hover [&_svg]:size-4 [&_svg]:flex-none [&_svg]:text-soft'
  const head = '[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-[13px] [&_[cmdk-group-heading]]:text-faint'
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) panel.set(null) }}>
      <DialogContent showCloseButton={false} className="top-[12vh] block translate-y-0 overflow-hidden rounded-2xl p-0 sm:max-w-[620px]">
        <DialogTitle className="sr-only">Search</DialogTitle>
        <Command shouldFilter={false} loop value={at} onValueChange={setAt}>
          <div className="flex items-center gap-3 border-b border-line px-4"><Glass className="size-[18px] text-faint" /><Command.Input autoFocus value={q} onValueChange={setQ} placeholder="Search everything, or type a command" className="h-14 flex-1 bg-transparent text-[17px] outline-none" /></div>
          <Command.List className="max-h-[min(56vh,480px)] overflow-y-auto p-2 pb-3">
            {!words && recent.length > 0 && <Command.Group heading="Lately" className={head}>{recent.map((d) => <Command.Item key={d.id} value={d.id} className={line} onSelect={() => run(() => openDoc(d.id))}><StatusSign status={d.status} /><span className="min-w-0 flex-1 truncate font-medium">{d.title || 'Untitled'}</span><span className="text-[13px] text-faint">{ago(d.updatedAt)}</span></Command.Item>)}</Command.Group>}
            {byTitle.length > 0 && <Command.Group heading="Pages" className={head}>{byTitle.map((d) => <Command.Item key={d.id} value={d.id} className={line} onSelect={() => run(() => openDoc(d.id))}><StatusSign status={d.status} /><span className="min-w-0 flex-1 truncate font-medium">{d.title || 'Untitled'}</span><span className="text-[13px] text-faint">{STATUS_LABEL[d.status]}</span></Command.Item>)}</Command.Group>}
            {inTasks.length > 0 && <Command.Group heading="Tasks" className={head}>{inTasks.map((t) => <Command.Item key={t.id} value={t.id} className={line} onSelect={() => run(() => go(`/tasks?task=${t.ref}`))}><TaskSign status={t.status} className="size-3.5" /><span className="min-w-0 flex-1 truncate font-medium">{t.title}</span><span className="text-[13px] text-faint">{t.ref}</span></Command.Item>)}</Command.Group>}
            {inText.length > 0 && <Command.Group heading="In the text" className={head}>{inText.map((f) => <Command.Item key={f.id} value={`in-${f.id}`} className={line} onSelect={() => run(() => openDoc(f.id))}><StatusSign status={f.status} className="size-3.5 self-start mt-1" /><span className="min-w-0 flex-1"><span className="block truncate font-medium">{f.title || 'Untitled'}</span><span className="line-clamp-2 text-soft"><Lit text={f.snippet} /></span></span></Command.Item>)}</Command.Group>}
            {actions.length > 0 && <Command.Group heading="Do" className={head}>{actions.map(([label, icon, f]) => <Command.Item key={label} value={label} className={line} onSelect={() => run(f)}>{icon}{label}</Command.Item>)}</Command.Group>}
            {words && <Command.Item value="make-task" className={line} onSelect={() => run(() => newTask({ ...startHere(), title: q.trim() }))}><SquareCheckBig />New task called “{q.trim()}”</Command.Item>}
            {words && <Command.Item value="make" className={line} onSelect={() => run(() => void newDoc(null, q.trim()))}><FilePlus2 />New page called “{q.trim()}”</Command.Item>}
          </Command.List>
        </Command>
      </DialogContent>
    </Dialog>
  )
}

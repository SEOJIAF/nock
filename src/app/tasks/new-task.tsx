import type { TaskAsk } from '@shared/types'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { Dialog, DialogContent, DialogTitle } from '../components/ui/dialog'
import { useStore } from '../lib/store'
import { ctrl, cx } from '../lib/ui'
import { useSaid, PickField } from './fields'
import type { Fields, Kind } from './pick'
import { create, making, openTask } from './state'

const NAME: Partial<Record<Kind, string>> = { status: 'Status', priority: 'Priority', people: 'Who does it', due: 'Due day', labels: 'Labels', doc: 'Page' }

/** The window for a new task. It can be opened from anywhere with C. */
export function NewTask() {
  const start = useStore(making)
  return (
    <Dialog open={!!start} onOpenChange={(o) => { if (!o) making.set(null) }}>
      <DialogContent showCloseButton={false} className="top-[14vh] block max-h-[80dvh] translate-y-0 overflow-y-auto rounded-2xl p-0 sm:max-w-[600px]">
        <DialogTitle className="sr-only">New task</DialogTitle>
        {start && <Form start={start} />}
      </DialogContent>
    </Dialog>
  )
}

const blank = (s: TaskAsk): Fields => ({ status: s.status ?? 'todo', priority: s.priority ?? 'none', assignees: s.assignees ?? [], agent: s.agent ?? false, labels: s.labels ?? [], due: s.due ?? null, doc: s.doc ?? null, parent: s.parent ?? null })
function Form({ start }: { start: TaskAsk }) {
  const [title, setTitle] = useState(start.title ?? '')
  const [description, setDescription] = useState('')
  const [v, setV] = useState(() => blank(start))
  const [more, setMore] = useState(false)
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLTextAreaElement>(null)
  const said = useSaid(v)
  const kinds: Kind[] = ['status', 'people', 'priority', 'due', 'labels', 'doc']
  async function send() {
    if (!title.trim() || busy) return
    setBusy(true)
    const t = await create({ ...v, title, description })
    setBusy(false)
    if (!t) return
    toast(`${t.ref} is in ${said.status.said}`, { action: { label: 'Open', onClick: () => openTask(t.ref) } })
    if (!more) { making.set(null); return }
    setTitle(''); setDescription('')
    input.current?.focus()
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); void send() }} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void send() } }}>
      <div className="px-5 pt-5">
        <textarea ref={input} autoFocus rows={1} maxLength={300} value={title} onChange={(e) => setTitle(e.target.value.replace(/\n/g, ' '))} onKeyDown={(e) => { if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); void send() } }}
          placeholder="What needs doing?" aria-label="Title" className="block w-full resize-none bg-transparent text-[20px] leading-snug font-semibold tracking-tight outline-none [field-sizing:content]" />
        <textarea rows={3} maxLength={10000} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Say more, if it helps" aria-label="Description" className="mt-2 block max-h-[34dvh] min-h-[72px] w-full resize-none bg-transparent text-[15px] leading-relaxed outline-none [field-sizing:content] pointer-coarse:text-[16px]" />
      </div>
      <div className="flex flex-wrap gap-1.5 px-5 pt-2 pb-4">
        {kinds.map((k) => {
          const s = said[k]
          return <PickField key={k} kind={k} value={v} set={(c) => setV((x) => ({ ...x, ...c }))} trigger={<button type="button" aria-label={NAME[k]} className={cx('tool !h-auto min-h-8 max-w-full ring-1 ring-line ring-inset', !!s.said && '!text-ink')}>{s.icon}<span className="min-w-0 truncate">{s.said || NAME[k]}</span></button>} />
        })}
      </div>
      <footer className="flex items-center gap-2 border-t border-line px-5 py-3">
        <label className="flex flex-1 cursor-pointer items-center gap-2 text-soft"><input type="checkbox" className="size-4 accent-(--ink)" checked={more} onChange={(e) => setMore(e.target.checked)} />Make another one after</label>
        <button type="button" className="tool !px-3" onClick={() => making.set(null)}>Cancel</button>
        <button className="main-button" disabled={!title.trim() || busy} title={`${ctrl}Enter`}>Make task</button>
      </footer>
    </form>
  )
}

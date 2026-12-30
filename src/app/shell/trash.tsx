import type { Task } from '@shared/types'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { api } from '../lib/api'
import { ago, useShelf } from '../lib/shelf'
import { sorry } from '../lib/ui'

export function Trash() {
  const { docs, tasks } = useShelf()
  const [old, setOld] = useState<Task[]>([])
  useEffect(() => { api.trashedTasks().then(setOld, () => {}) }, [tasks])
  const [sure, setSure] = useState<string | null>(null)
  useEffect(() => { document.title = 'Trash' }, [])
  const ids = new Set(docs.filter((d) => d.trashedAt).map((d) => d.id))
  const gone = docs.filter((d) => d.trashedAt && !(d.parent && ids.has(d.parent))).sort((a, b) => b.trashedAt! - a.trashedAt!)
  return (
    <div className="mx-auto max-w-[760px] px-6 pt-[11vh] pb-24 sm:px-10">
      <h1 className="text-[34px] leading-tight font-bold tracking-[-.025em]">Trash</h1>
      <p className="mt-1.5 mb-6 text-[16px] text-soft">{gone.length || old.length ? 'Pages and tasks stay here until you delete them for good.' : 'It’s empty.'}</p>
      {gone.map((d) => (
        <Gone key={d.id} title={d.title || 'Untitled'} at={d.trashedAt!} sure={sure === d.id} setSure={(on) => setSure(on ? d.id : null)}
          back={() => api.trash(d.id, false)} forget={() => api.forget(d.id)} />
      ))}
      {old.length > 0 && <h2 className="mt-10 mb-2 text-[19px] font-bold tracking-tight">Tasks</h2>}
      {[...old].sort((a, b) => b.trashedAt! - a.trashedAt!).map((t) => (
        <Gone key={t.id} title={t.title} mark={t.ref} at={t.trashedAt!} sure={sure === t.id} setSure={(on) => setSure(on ? t.id : null)}
          back={() => api.updateTask(t.id, { trashed: false })} forget={() => api.forgetTask(t.id)} />
      ))}
    </div>
  )
}

function Gone({ title, mark, at, sure, setSure, back, forget }: { title: string; mark?: string; at: number; sure: boolean; setSure: (on: boolean) => void; back: () => Promise<unknown>; forget: () => Promise<unknown> }) {
  return (
    <div className="flex min-h-12 items-center gap-3 border-t border-line py-2">
      {mark && <span className="key w-11">{mark}</span>}
      <span className="min-w-0 flex-1 truncate text-[16px] font-semibold">{title}</span>
      {sure ? <>
        <span className="text-soft">Delete for good?</span>
        <button className="main-button !bg-(--red)" onClick={() => { forget().then(() => toast.success('Deleted'), sorry); setSure(false) }}>Delete</button>
        <button className="tool" onClick={() => setSure(false)}>Keep</button>
      </> : <>
        <span className="text-faint">{ago(at)}</span>
        <button className="plain-button" onClick={() => { back().then(() => toast.success('Put back'), sorry) }}>Put back</button>
        <button className="tool" onClick={() => setSure(true)}>Delete…</button>
      </>}
    </div>
  )
}

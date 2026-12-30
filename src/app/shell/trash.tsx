import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { api } from '../lib/api'
import { ago, useShelf } from '../lib/shelf'
import { sorry } from '../lib/ui'

export function Trash() {
  const { docs } = useShelf()
  const [sure, setSure] = useState<string | null>(null)
  useEffect(() => { document.title = 'Trash' }, [])
  const ids = new Set(docs.filter((d) => d.trashedAt).map((d) => d.id))
  const gone = docs.filter((d) => d.trashedAt && !(d.parent && ids.has(d.parent))).sort((a, b) => b.trashedAt! - a.trashedAt!)
  return (
    <div className="mx-auto max-w-[760px] px-6 pt-[11vh] pb-24 sm:px-10">
      <h1 className="text-[34px] leading-tight font-bold tracking-[-.025em]">Trash</h1>
      <p className="mt-1.5 mb-6 text-[16px] text-soft">{gone.length ? 'Pages stay here until you delete them for good.' : 'It’s empty.'}</p>
      {gone.map((d) => (
        <div key={d.id} className="flex min-h-12 items-center gap-3 border-t border-line py-2">
          <span className="min-w-0 flex-1 truncate text-[16px] font-semibold">{d.title || 'Untitled'}</span>
          {sure === d.id ? <>
            <span className="text-soft">Delete for good?</span>
            <button className="main-button !bg-(--red)" onClick={() => { api.forget(d.id).then(() => toast.success('Deleted'), sorry); setSure(null) }}>Delete</button>
            <button className="tool" onClick={() => setSure(null)}>Keep</button>
          </> : <>
            <span className="text-faint">{ago(d.trashedAt!)}</span>
            <button className="plain-button" onClick={() => { api.trash(d.id, false).then(() => toast.success('Put back'), sorry) }}>Put back</button>
            <button className="tool" onClick={() => setSure(d.id)}>Delete…</button>
          </>}
        </div>
      ))}
    </div>
  )
}

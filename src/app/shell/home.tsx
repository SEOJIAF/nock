import type { DocInfo } from '@shared/types'
import { STATUS_LABEL } from '@shared/types'
import { Bot, FilePlus2, Upload } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { OpenItem } from '../../worker/workspace'
import { newDoc } from '../app'
import { StatusSign } from '../components/kit'
import { api } from '../lib/api'
import { ago, go, linkTo, openDoc, useShelf } from '../lib/shelf'
import { panel } from '../lib/ui'
import { OpenList } from './open'
import { importFiles } from './sidebar'

export function DocLine({ d }: { d: DocInfo }) {
  return (
    <a href={linkTo(d.id, d.title)} onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); openDoc(d.id) }} className="group -mx-3 flex items-baseline gap-4 rounded-lg px-3 py-2.5 hover:bg-sunk">
      <span className="min-w-0 flex-1 truncate text-[17px] font-semibold">{d.title || <span className="text-faint">Untitled</span>}</span>
      <span className="hidden w-24 items-baseline gap-1.5 text-soft sm:inline-flex"><StatusSign status={d.status} className="size-3.5 self-center" />{STATUS_LABEL[d.status]}</span>
      <span className="w-36 truncate text-right text-faint">{ago(d.updatedAt)}{d.updatedBy && d.updatedBy !== 'Someone' && ` by ${d.updatedBy}`}</span>
    </a>
  )
}

export function Home() {
  const { docs, place: { name } } = useShelf()
  const [open, setOpen] = useState<OpenItem[]>([])
  const [all, setAll] = useState(false)
  const pick = useRef<HTMLInputElement>(null)
  const live = docs.filter((d) => !d.trashedAt).sort((a, b) => b.updatedAt - a.updatedAt)
  useEffect(() => { api.open().then(setOpen, () => {}) }, [docs])
  useEffect(() => { document.title = name }, [name])
  const questions = open.filter((o) => o.kind === 'question')
  return (
    <div className="mx-auto max-w-[760px] px-6 pt-[11vh] pb-24 sm:px-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-[34px] leading-tight font-bold tracking-[-.025em]">{live.length ? 'Lately' : 'Write the first page'}</h1>
        <div className="flex gap-2">
          <button className="plain-button" onClick={() => pick.current?.click()}><Upload />Import</button>
          <button className="main-button" onClick={() => void newDoc()}><FilePlus2 />New page</button>
        </div>
        <input ref={pick} type="file" accept=".md,.markdown,.txt" multiple hidden onChange={(e) => { if (e.target.files?.length) void importFiles(e.target.files); e.target.value = '' }} />
      </header>
      {live.length ? (
        <div className="mt-6">
          {live.slice(0, all ? undefined : 8).map((d) => <DocLine key={d.id} d={d} />)}
          {live.length > 8 && !all && <button className="mt-2 text-soft underline decoration-line-strong underline-offset-3 hover:text-ink" onClick={() => setAll(true)}>Show all {live.length}</button>}
        </div>
      ) : (
        <p className="mt-3 max-w-[52ch] text-[17px] leading-relaxed text-soft">Put in a picture, select some words and point an arrow from one to the other. An agent can do the same: <button className="font-semibold text-ink underline decoration-line-strong decoration-[1.5px] underline-offset-3 hover:decoration-ink" onClick={() => panel.set('connect')}><Bot className="mr-1 inline size-4 -translate-y-px" />connect one</button>.</p>
      )}
      {questions.length > 0 && (
        <section className="mt-14">
          <h2 className="mb-2 text-[21px] font-bold tracking-tight">Waiting for an answer</h2>
          <OpenList items={questions.slice(0, 5)} />
          {open.length > Math.min(5, questions.length) && <button className="mt-2 text-soft underline decoration-line-strong underline-offset-3 hover:text-ink" onClick={() => go('/open')}>Everything still open</button>}
        </section>
      )}
    </div>
  )
}

import { Bot, MessageSquare, Square } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { OpenItem } from '../../worker/workspace'
import { api } from '../lib/api'
import { openDoc, useShelf } from '../lib/shelf'

export function OpenList({ items, plain }: { items: OpenItem[]; plain?: boolean }) {
  return (
    <ul>
      {items.map((o, n) => (
        <li key={n}>
          <button className="-mx-3 flex w-[calc(100%+24px)] items-start gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-sunk" onClick={() => openDoc(o.doc)}>
            <span className="mt-[3px] grid size-5 flex-none place-items-center text-soft [&_svg]:size-[17px]">{o.kind === 'question' ? <span className="grid size-5 place-items-center rounded-full bg-sign text-[13px] font-bold text-on-sign">?</span> : o.kind === 'todo' ? <Square /> : o.agent ? <Bot /> : <MessageSquare />}</span>
            <span className="min-w-0 flex-1 text-[16px] leading-relaxed">{o.text || 'Nothing written yet'}{!plain && <span className="block text-[14px] text-faint">{o.title || 'Untitled'}</span>}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

export function Open() {
  const { docs } = useShelf()
  const [items, setItems] = useState<OpenItem[] | null>(null)
  useEffect(() => { api.open().then(setItems, () => setItems([])) }, [docs])
  useEffect(() => { document.title = 'Still open' }, [])
  const pages = [...Map.groupBy(items ?? [], (o) => o.doc)]
  return (
    <div className="mx-auto max-w-[760px] px-6 pt-[11vh] pb-24 sm:px-10">
      <h1 className="text-[34px] leading-tight font-bold tracking-[-.025em]">Still open</h1>
      <p className="mt-1.5 text-[16px] text-soft">Questions, to-dos and notes nobody has finished yet.</p>
      {items && !items.length && <p className="mt-10 text-[17px]">Nothing. Everything has been answered.</p>}
      {pages.map(([id, list]) => (
        <section key={id} className="mt-9">
          <h2 className="mb-1 text-[19px] font-bold tracking-tight"><button className="hover:underline" onClick={() => openDoc(id)}>{list[0].title || 'Untitled'}</button></h2>
          <OpenList items={list} plain />
        </section>
      ))}
    </div>
  )
}

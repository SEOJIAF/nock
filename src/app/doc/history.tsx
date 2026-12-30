/** Earlier versions, and what is different in them. Also how an agent's changes are looked over. */
import { writeBlock, writeDoc } from '@shared/markdown/write'
import type { DocData, Json, Version } from '@shared/types'
import { diffArrays, diffWordsWithSpace } from 'diff'
import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Dialog, DialogContent, DialogTitle } from '../components/ui/dialog'
import { api } from '../lib/api'
import { ago } from '../lib/shelf'
import { cx, sorry } from '../lib/ui'
import type { Live } from './live'
import { Face } from '../components/kit'

const KIND: Record<string, string> = { image: 'Picture', chart: 'Chart', diagram: 'Diagram', embed: 'Embedded page', file: 'File', table: 'Table', codeBlock: 'Code', horizontalRule: 'Line' }
/** A block as people would read it: no braces, no addresses. */
function said(node: Json, data: DocData): string {
  const t = writeBlock(node, data.arrows)
  if (node.type === 'image') return [node.attrs?.caption, node.attrs?.alt].filter(Boolean).join(' – ') || 'Picture'
  if (KIND[node.type]) return t.replace(/^```\w* ?|```$/g, '').trim()
  return t.replace(/!\[([^\]]*)\]\([^)]*\)(\{[^}]*\})?/g, '$1').replace(/\[([^\]]*)\]\((#[^)\s]*)(?: "([^"]*)")?\)(\{[^}]*\})?/g, (_, w, _s, l) => `${w}${l ? ` → ${l}` : ' →'}`).replace(/\[@?([^\]]*)\]\([^)]*\)/g, '$1').replace(/\[([^\]]*)\]\{[^}]*\}/g, '$1').replace(/^#{1,6} /gm, '').replace(/\*\*|==|~~|`|<\/?\w+>/g, '').replace(/^> ?(\[!(\w+)\])?/gm, (_, _a, k) => (k ? `${k[0]}${k.slice(1).toLowerCase()}: ` : '')).replace(/^:::.*$/gm, '').replace(/\n{2,}/g, '\n').trim()
}
interface Row { kind: 'same' | 'gone' | 'new' | 'changed'; node: Json; a?: string; b?: string }
export function compare(a: DocData, b: DocData): Row[] {
  const [A, B] = [a.doc.content ?? [], b.doc.content ?? []]
  const [ka, kb] = [A.map((n) => writeBlock(n, a.arrows)), B.map((n) => writeBlock(n, b.arrows))]
  const rows: Row[] = []
  let [i, j] = [0, 0]
  let gone: number[] = []
  const flush = () => { for (const n of gone) rows.push({ kind: 'gone', node: A[n], a: said(A[n], a) }); gone = [] }
  for (const part of diffArrays(ka, kb)) {
    if (part.removed) { flush(); gone = part.value.map(() => i++) }
    else if (part.added) for (let n = 0; n < part.value.length; n++) {
      const node = B[j++]
      const old = gone[0] !== undefined && A[gone[0]].type === node.type ? gone.shift()! : null
      rows.push(old === null ? { kind: 'new', node, b: said(node, b) } : { kind: 'changed', node, a: said(A[old], a), b: said(node, b) })
    } else { flush(); for (let n = 0; n < part.value.length; n++) { rows.push({ kind: 'same', node: B[j], b: said(B[j], b) }); i++; j++ } }
  }
  flush()
  return rows.filter((r) => r.a || r.b)
}
const Del = ({ children }: { children: string }) => <del className="rounded-sm bg-[color-mix(in_srgb,var(--red)_14%,var(--page))] text-(--t-red) decoration-from-font">{children}</del>
const Ins = ({ children }: { children: string }) => <ins className="rounded-sm bg-[color-mix(in_srgb,var(--green)_17%,var(--page))] text-(--t-green) no-underline">{children}</ins>

export function Changes({ a, b }: { a: DocData; b: DocData }) {
  const rows = useMemo(() => compare(a, b), [a, b])
  const [open, setOpen] = useState<number[]>([])
  const near = rows.map((_, n) => rows.slice(Math.max(0, n - 1), n + 2).some((r) => r.kind !== 'same'))
  if (!rows.some((r) => r.kind !== 'same') && a.meta.title === b.meta.title) return <p className="py-8 text-soft">{writeDoc(a) === writeDoc(b) ? 'The text is the same in both.' : 'Only arrows or settings changed.'}</p>
  const out: React.ReactNode[] = []
  if (a.meta.title !== b.meta.title) out.push(<div key="title" className="mb-4 text-[24px] leading-tight font-bold tracking-tight"><Words a={a.meta.title} b={b.meta.title} /></div>)
  for (let n = 0; n < rows.length; n++) {
    const r = rows[n]
    if (r.kind === 'same' && !near[n] && !open.includes(n)) {
      let end = n
      while (end + 1 < rows.length && rows[end + 1].kind === 'same' && !near[end + 1]) end++
      const [from, count] = [n, end - n + 1]
      out.push(<button key={n} className="my-2 block w-full rounded-md py-1 text-left text-[13px] text-faint hover:text-ink" onClick={() => setOpen((o) => [...o, ...Array.from({ length: count }, (_, k) => from + k)])}>{count === 1 ? '1 part' : `${count} parts`} without changes</button>)
      n = end
      continue
    }
    const kind = KIND[r.node.type]
    const big = r.node.type === 'heading' ? 'text-[18px] font-bold mt-5' : ''
    out.push(<div key={n} className={cx('my-2.5 whitespace-pre-wrap', big, r.kind === 'same' && 'text-faint', kind && 'rounded-lg bg-sunk px-3 py-2 text-[14px]')}>{kind && <div className="mb-0.5 text-[13px] text-soft">{kind}{r.kind === 'new' ? ' added' : r.kind === 'gone' ? ' removed' : ''}</div>}{r.kind === 'same' ? r.b : r.kind === 'new' ? <Ins>{r.b!}</Ins> : r.kind === 'gone' ? <Del>{r.a!}</Del> : <Words a={r.a!} b={r.b!} />}</div>)
  }
  return <div className="text-[16px] leading-relaxed">{out}</div>
}
function Words({ a, b }: { a: string; b: string }) {
  const parts = diffWordsWithSpace(a, b)
  const kept = parts.filter((p) => !p.added && !p.removed).reduce((n, p) => n + p.value.length, 0)
  // When nearly everything is new, two whole texts read better than confetti.
  if (kept < Math.max(a.length, b.length) * 0.3) return <><Del>{a}</Del>{'\n'}<Ins>{b}</Ins></>
  return <>{parts.map((p, n) => (p.added ? <Ins key={n}>{p.value}</Ins> : p.removed ? <Del key={n}>{p.value}</Del> : <span key={n}>{p.value}</span>))}</>
}

export function History({ live, start }: { live: Live; start?: { from: number; to: number } }) {
  const [list, setList] = useState<Version[] | null>(null)
  const [at, setAt] = useState<number | null>(start?.to ?? null)
  const [pair, setPair] = useState<{ a: DocData; b: DocData } | null>(null)
  const [sure, setSure] = useState(false)
  useEffect(() => { api.versions(live.id).then((v) => { setList(v); setAt((n) => n ?? v[0]?.n ?? null) }, sorry) }, [])
  useEffect(() => {
    if (!list || at === null) return
    let on = true
    setPair(null); setSure(false)
    const i = list.findIndex((v) => v.n === at)
    const before = start && at === start.to ? start.from : list[i + 1]?.n
    Promise.all([before ? api.version(live.id, before) : null, api.version(live.id, at)]).then(([a, b]) => { if (on && b) setPair({ a: a ?? { ...b, meta: { title: '' }, doc: { type: 'doc', content: [] } }, b }) }, sorry)
    return () => { on = false }
  }, [at, list])
  const now = list?.[0]?.n === at
  return (
    <Dialog open onOpenChange={() => live.history.set(false)}>
      <DialogContent className="grid h-[min(86dvh,820px)] grid-rows-[auto_1fr] gap-0 overflow-hidden p-0 sm:max-w-[960px] md:grid-cols-[250px_1fr] md:grid-rows-1">
        <div className="max-h-[30dvh] overflow-y-auto bg-shell p-3 md:max-h-none">
          <DialogTitle className="px-2 pt-1.5 pb-3 text-[16px] font-bold">History</DialogTitle>
          {list?.map((v) => (
            <button key={v.n} className={cx('flex w-full items-start gap-2.5 rounded-lg px-2 py-2 text-left hover:bg-hover', at === v.n && '!bg-sign !text-on-sign')} onClick={() => setAt(v.n)}>
              <Face name={v.by} agent={v.agent} size={22} /><span className="min-w-0 flex-1"><span className="block truncate font-medium">{v.why || v.by}</span><span className={cx('block truncate text-[13px]', at === v.n ? '' : 'text-faint')}>{v.why ? `${v.by}, ` : ''}{ago(v.at)}</span></span>
            </button>
          ))}
        </div>
        <div className="flex min-h-0 flex-col">
          <div className="min-h-0 flex-1 overflow-y-auto px-7 pt-6 pb-8">{pair ? <Changes a={pair.a} b={pair.b} /> : <p className="text-faint">Loading…</p>}</div>
          {!now && list && <div className="flex items-center justify-end gap-2 border-t border-line px-5 py-3">
            {sure ? <><span className="text-soft">The page as it is now stays in this list.</span><button className="tool" onClick={() => setSure(false)}>Cancel</button><button className="main-button" onClick={() => { api.restore(live.id, at!).then(() => { toast.success('The page is back to that version'); live.history.set(false) }, sorry) }}>Go back to it</button></> : <button className="plain-button" onClick={() => setSure(true)}>Go back to this version</button>}
          </div>}
        </div>
      </DialogContent>
    </Dialog>
  )
}

import { readRows, writeRows } from '@shared/csv'
import { CHARTS } from '@shared/types'
import type { NodeViewProps } from '@tiptap/react'
import { ChartArea, ChartColumn, ChartLine, ChartPie, ChartScatter, Pencil, Plus, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Tool } from '../components/kit'
import { useLive } from '../doc/live'
import { cx } from '../lib/ui'
import { ChartDraw } from './chart-draw'
import { Block, PointButton, Tools, useName } from './frame'

const ICON = { bar: ChartColumn, line: ChartLine, area: ChartArea, donut: ChartPie, scatter: ChartScatter }
const NAME = { bar: 'Bars', line: 'Line', area: 'Area', donut: 'Ring', scatter: 'Dots' }
export const newCharts = new Set<string>()

export function ChartView(props: NodeViewProps) {
  const { node, updateAttributes, selected, getPos, deleteNode } = props
  const a = node.attrs
  const live = useLive()
  const id = useName(props, a.title)
  const [edit, setEdit] = useState(() => newCharts.delete(a.data))
  useEffect(() => { requestAnimationFrame(() => live.moved.set((n) => n + 1)) }, [a.data, a.kind, a.stacked, a.sideways, a.title, a.unit, edit])
  return (
    <Block props={props}>
      <div className="framed font-sans" data-target={id ?? ''} data-drag-handle="">
        {a.title && !edit && <div className="mb-3 text-[16px] leading-snug font-bold">{a.title}</div>}
        {edit && <input className="mb-3 w-full bg-transparent text-[16px] leading-snug font-bold outline-none" placeholder="What the chart shows" aria-label="Title" value={a.title} onChange={(e) => updateAttributes({ title: e.target.value })} />}
        <div className="leading-normal"><ChartDraw kind={a.kind} data={a.data} unit={a.unit} stacked={a.stacked} sideways={a.sideways} title={a.title} /></div>
      </div>
      <Tools show={selected || edit}>
        <PointButton pos={getPos as any} />
        <Tool label={edit ? 'Close the numbers' : 'Edit the numbers'} on={edit} onClick={() => setEdit(!edit)}><Pencil /></Tool>
        <Tool label="Delete" onClick={deleteNode}><Trash2 /></Tool>
      </Tools>
      {edit && (
        <div className="no-print mt-4 rounded-xl bg-sunk p-3 font-sans text-[14px] leading-normal" contentEditable={false}>
          <div className="mb-3 flex flex-wrap items-center gap-1">
            {CHARTS.map((k) => { const Icon = ICON[k]; return <button key={k} className="tool" aria-pressed={a.kind === k} onClick={() => updateAttributes({ kind: k })}><Icon />{NAME[k]}</button> })}
            <span className="flex-1" />
            {a.kind === 'bar' && <Check label="Sideways" on={a.sideways} set={(sideways) => updateAttributes({ sideways })} />}
            {(a.kind === 'bar' || a.kind === 'area') && <Check label="Stacked" on={a.stacked} set={(stacked) => updateAttributes({ stacked })} />}
            <label className="ml-2 flex items-center gap-2 text-soft">Unit<input className="field !h-8 !w-16" placeholder="€, %" value={a.unit} onChange={(e) => updateAttributes({ unit: e.target.value.trim() })} /></label>
          </div>
          <Numbers value={a.data} onChange={(data) => updateAttributes({ data })} first={a.kind === 'scatter' ? 'Name' : ''} />
          <div className="mt-3 flex items-center justify-between gap-3"><span className="text-[13px] text-faint">Paste cells from a spreadsheet anywhere in the table.</span><button className="main-button" onClick={() => setEdit(false)}>Done</button></div>
        </div>
      )}
    </Block>
  )
}
const Check = ({ label, on, set }: { label: string; on: boolean; set: (on: boolean) => void }) => <label className="tool cursor-pointer"><input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} className="size-4 accent-(--ink)" />{label}</label>

/** A small spreadsheet: the first row names the series, the first column the points. */
function Numbers({ value, onChange, first }: { value: string; onChange: (v: string) => void; first: string }) {
  const [rows, setRows] = useState(() => readRows(value))
  const sent = useRef(value)
  const table = useRef<HTMLTableElement>(null)
  useEffect(() => { if (value !== sent.current) { sent.current = value; setRows(readRows(value)) } }, [value])
  const put = (next: string[][]) => {
    setRows(next)
    const text = writeRows(next.filter((r, i) => !i || r.some((c) => c.trim())))
    sent.current = text
    onChange(text)
  }
  const cols = Math.max(2, ...rows.map((r) => r.length))
  const full = rows.map((r) => [...r, ...Array(cols - r.length).fill('')])
  const set = (y: number, x: number, v: string) => put(full.map((r, i) => (i === y ? r.map((c, k) => (k === x ? v : c)) : r)))
  const focus = (y: number, x: number) => setTimeout(() => table.current?.querySelector<HTMLInputElement>(`[data-at="${y}-${x}"]`)?.select())
  function paste(e: React.ClipboardEvent, y: number, x: number) {
    const text = e.clipboardData.getData('text/plain')
    if (!/[\t\n]/.test(text.trim())) return
    e.preventDefault()
    const got = text.replace(/\r/g, '').replace(/\n$/, '').split('\n').map((l) => l.split(text.includes('\t') ? '\t' : ',').map((c) => c.trim()))
    const next = full.map((r) => [...r])
    got.forEach((r, i) => r.forEach((c, k) => { while (next.length <= y + i) next.push([]); next[y + i][x + k] = c }))
    const width = Math.min(9, Math.max(...next.map((r) => r.length)))
    put(next.map((r) => Array.from({ length: width }, (_, k) => r[k] ?? '')))
  }
  function key(e: React.KeyboardEvent, y: number, x: number) {
    if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); if (y === full.length - 1 && e.key === 'Enter') put([...full, Array(cols).fill('')]); focus(y + 1, x) }
    if (e.key === 'ArrowUp' && y) { e.preventDefault(); focus(y - 1, x) }
    if (e.key === 'Tab' && !e.shiftKey && y === full.length - 1 && x === cols - 1) { e.preventDefault(); put([...full, Array(cols).fill('')]); focus(y + 1, 0) }
  }
  return (
    <div className="overflow-x-auto">
      <table ref={table} className="numbers">
        <tbody>
          {full.map((r, y) => (
            <tr key={y}>
              {r.map((c, x) => <td key={x} className="group/cell relative"><input data-at={`${y}-${x}`} value={c} placeholder={!y ? (x ? 'Series' : first) : !x ? 'Point' : '0'} aria-label={`Row ${y + 1}, column ${x + 1}`} className={cx((!y || !x) && 'font-semibold', y > 0 && x > 0 && 'text-right tabular-nums')} inputMode={y && x ? 'decimal' : undefined} onChange={(e) => set(y, x, e.target.value)} onPaste={(e) => paste(e, y, x)} onKeyDown={(e) => key(e, y, x)} onFocus={(e) => e.target.select()} />
                {!y && x > 0 && cols > 2 && <button tabIndex={-1} aria-label={`Delete ${c || 'this column'}`} className="gone" onClick={() => put(full.map((q) => q.filter((_, k) => k !== x)))}><X /></button>}</td>)}
              <td className="end">{y === 0 ? (cols < 9 && <button className="tool" aria-label="Add a series" onClick={() => { put(full.map((q) => [...q, ''])); focus(0, cols) }}><Plus /></button>) : full.length > 2 && <button tabIndex={-1} className="tool opacity-0 [tr:hover_&]:opacity-100 focus-visible:opacity-100" aria-label={`Delete ${r[0] || 'this row'}`} onClick={() => put(full.filter((_, i) => i !== y))}><X /></button>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <button className="tool mt-1" onClick={() => { put([...full, Array(cols).fill('')]); focus(full.length, 0) }}><Plus />Row</button>
    </div>
  )
}

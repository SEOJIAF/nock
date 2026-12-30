/** Charts, drawn here so each bar and dot has a name an arrow can point at. */
import { readRows, toNumber } from '@shared/csv'
import type { ChartKind } from '@shared/types'
import { max, min, sum } from 'd3-array'
import { scaleBand, scaleLinear, scalePoint } from 'd3-scale'
import { arc, area, curveMonotoneX, line, pie } from 'd3-shape'
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useAwake } from '../lib/rest'

export interface ChartSpec { kind: ChartKind; data: string; unit?: string; stacked?: boolean; sideways?: boolean; title?: string }
interface Series { name: string; values: (number | null)[]; color: string }

export const hue = (n: number) => `var(--s${(n % 8) + 1})`
export function readChart(text: string) {
  const rows = readRows(text)
  const [head = [], ...body] = rows
  const labels = body.map((r) => r[0] ?? '')
  const series: Series[] = head.slice(1, 9).map((name, i) => ({ name: name || `Series ${i + 1}`, values: body.map((r) => toNumber(r[i + 1] ?? '')), color: hue(i) }))
  return { rows, labels, series }
}
const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })
const plain = new Intl.NumberFormat('en', { maximumFractionDigits: 2 })
export function shown(v: number, unit = '', short = false) {
  const n = short && Math.abs(v) >= 10_000 ? compact.format(v) : plain.format(v)
  return !unit ? n : /^[€$£¥₿]$/.test(unit) ? (v < 0 ? `−${unit}${n.replace('-', '')}` : unit + n) : unit === '%' ? `${n}%` : `${n} ${unit}`
}
/** A bar with its far end rounded and its foot flat. */
function bar(x: number, y: number, w: number, h: number, end: 'top' | 'right' | 'bottom' | 'left' | null) {
  const r = end ? Math.min(4, w / 2, h / 2) : 0
  const [a, b, c, d] = [end === 'top' || end === 'left' ? r : 0, end === 'top' || end === 'right' ? r : 0, end === 'bottom' || end === 'right' ? r : 0, end === 'bottom' || end === 'left' ? r : 0]
  return `M${x + a},${y}H${x + w - b}q${b},0 ${b},${b}V${y + h - c}q0,${c} ${-c},${c}H${x + d}q${-d},0 ${-d},${-d}V${y + a}q0,${-a} ${a},${-a}Z`
}

let ruler: CanvasRenderingContext2D | null = null
const wide = (t: string, size = 12) => {
  ruler ??= document.createElement('canvas').getContext('2d')!
  ruler.font = `500 ${size}px "Schibsted Grotesk Variable", sans-serif`
  return ruler.measureText(t).width
}
const cut = (t: string, room: number) => { if (wide(t) <= room) return t; let s = t; while (s.length > 1 && wide(`${s}…`) > room) s = s.slice(0, -1); return `${s}…` }

interface Tip { x: number; y: number; title: string; lines: { name?: string; color?: string; value: string }[] }

export function ChartDraw(spec: ChartSpec) {
  const { labels, series } = useMemo(() => readChart(spec.data), [spec.data])
  const box = useRef<HTMLDivElement>(null)
  const [W, setW] = useState(0)
  const [tip, setTip] = useState<Tip | null>(null)
  const [awake, hand] = useAwake()
  useLayoutEffect(() => {
    const see = () => setW(Math.round(box.current!.clientWidth))
    see()
    const o = new ResizeObserver(see)
    o.observe(box.current!)
    return () => o.disconnect()
  }, [])
  const some = series.some((s) => s.values.some((v) => v !== null))
  const legend = spec.kind !== 'donut' && spec.kind !== 'scatter' && series.length > 1
  return (
    <div ref={box} className="relative w-full min-w-0" onPointerEnter={hand.onPointerEnter} onPointerLeave={() => { hand.onPointerLeave(); setTip(null) }}>
      {legend && some && <div className="legend mb-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-soft">{series.map((s) => <span key={s.name} className="inline-flex items-center gap-1.5"><i className="size-2.5 rounded-[3px]" style={{ background: s.color }} />{s.name}</span>)}</div>}
      {!some ? <p className="grid h-40 place-items-center text-faint">No numbers yet</p> : W > 0 && <Plot {...spec} W={W} labels={labels} series={series} setTip={setTip} />}
      {tip && awake && (
        <div role="status" className="pointer-events-none absolute z-10 rounded-lg border border-line bg-page px-3 py-2 text-[13px] whitespace-nowrap shadow-(--shade)" style={{ left: Math.min(Math.max(tip.x, 70), Math.max(70, W - 90)), top: tip.y, transform: 'translate(-50%, calc(-100% - 10px))' }}>
          <div className="font-semibold">{tip.title}</div>
          {tip.lines.map((l, n) => <div key={n} className="flex items-center gap-2 tabular-nums">{l.color && <i className="size-2 rounded-[2px]" style={{ background: l.color }} />}{l.name && <span className="text-soft">{l.name}</span>}<span className="ml-auto pl-3 font-medium">{l.value}</span></div>)}
        </div>
      )}
    </div>
  )
}

const text = { fontSize: 12, fontWeight: 500, fill: 'var(--faint)' } as const

function Plot({ W, labels, series, setTip, ...spec }: ChartSpec & { W: number; labels: string[]; series: Series[]; setTip: (t: Tip | null) => void }) {
  if (spec.kind === 'donut') return <Donut {...{ W, labels, series, setTip }} {...spec} />
  if (spec.kind === 'scatter') return <Scatter {...{ W, labels, series, setTip }} {...spec} />
  if (spec.kind === 'bar' && spec.sideways) return <Sideways {...{ W, labels, series, setTip }} {...spec} />
  const stacked = !!spec.stacked && series.length > 1 && spec.kind !== 'line'
  const total = (i: number, up: boolean) => sum(series, (s) => { const v = s.values[i] ?? 0; return (v > 0) === up ? v : 0 })
  const all = series.flatMap((s) => s.values).filter((v): v is number => v !== null)
  const top = Math.max(0, stacked ? max(labels, (_, i) => total(i, true))! : max(all)!)
  const low = Math.min(0, stacked ? min(labels, (_, i) => total(i, false))! : min(all)!)
  const H = Math.round(Math.min(320, Math.max(220, W * 0.42)))
  const y = scaleLinear().domain([low, top || 1]).nice(5).range([H - 28, 14])
  const ticks = y.ticks(5)
  const left = Math.ceil(max(ticks, (t) => wide(shown(t, spec.unit, true)))!) + 12
  const right = 4
  const x = spec.kind === 'bar' ? null : scalePoint<number>().domain(labels.map((_, i) => i)).range([left + 14, W - right - 14])
  const band = scaleBand<number>().domain(labels.map((_, i) => i)).range([left, W - right]).paddingInner(0.28).paddingOuter(0.14)
  const at = (i: number) => (x ? x(i)! : band(i)! + band.bandwidth() / 2)
  const step = x ? x.step() || W : band.step()
  const every = Math.max(1, Math.ceil(Math.min(90, max(labels, (l) => wide(l))! + 10) / step))
  const zero = y(0)
  const see = (i: number) => setTip({ x: at(i), y: Math.min(...series.map((s) => y(stacked ? total(i, true) : Math.max(0, s.values[i] ?? 0)))), title: labels[i], lines: [...series.filter((s) => s.values[i] !== null).map((s) => ({ name: series.length > 1 ? s.name : undefined, color: series.length > 1 ? s.color : undefined, value: shown(s.values[i]!, spec.unit) })), ...(stacked ? [{ name: 'Together', value: shown(total(i, true) + total(i, false), spec.unit) }] : [])] })
  const marks: ReactNode[] = []
  if (spec.kind === 'bar') {
    const n = stacked ? 1 : series.length
    const gap = n > 1 ? 2 : 0
    const w = Math.min(n > 1 ? 24 : 40, (band.bandwidth() - gap * (n - 1)) / n)
    labels.forEach((label, i) => {
      let [up, down] = [0, 0]
      const start = at(i) - (w * n + gap * (n - 1)) / 2
      const last = stacked ? series.findLastIndex((s) => (s.values[i] ?? 0) > 0) : -1
      marks.push(<g key={i} data-key={label}>{series.map((s, k) => {
        const v = s.values[i]
        if (v === null || (stacked && !v)) return null
        const base = stacked ? (v >= 0 ? up : down) : 0
        if (stacked) v >= 0 ? (up += v) : (down += v)
        const [a, b] = [y(base), y(base + v)]
        const [t, h] = [Math.min(a, b), Math.max(1, Math.abs(a - b) - (stacked && base ? 2 : 0))]
        return <path key={k} data-key={`${label}/${s.name}`} d={bar(start + (stacked ? 0 : k * (w + gap)), t, w, h, stacked ? (k === last ? 'top' : null) : v >= 0 ? 'top' : 'bottom')} fill={s.color} />
      })}{series.length === 1 && labels.length <= 12 && series[0].values[i] !== null && step > wide(shown(series[0].values[i]!, spec.unit, true)) + 4 && <text x={at(i)} y={y(Math.max(0, series[0].values[i]!)) - 6} textAnchor="middle" {...text} fill="var(--ink)">{shown(series[0].values[i]!, spec.unit, true)}</text>}</g>)
    })
  } else {
    const floor = series.map((_, k) => labels.map((_, i) => (stacked ? sum(series.slice(0, k), (s) => s.values[i] ?? 0) : 0)))
    series.forEach((s, k) => {
      const points = labels.map((_, i) => ({ i, v: s.values[i] === null ? null : s.values[i]! + floor[k][i], f: floor[k][i] }))
      const [def, X, Y] = [(p: any) => p.v !== null, (p: any) => at(p.i), (p: any) => y(p.v)]
      if (spec.kind === 'area') marks.push(<path key={`a${k}`} d={area<any>().defined(def).x(X).y0((p) => y(p.f)).y1(Y).curve(curveMonotoneX)(points)!} fill={s.color} opacity={stacked ? 0.3 : 0.12} />)
      marks.push(<path key={`l${k}`} data-key={s.name} d={line<any>().defined(def).x(X).y(Y).curve(curveMonotoneX)(points)!} fill="none" stroke={s.color} strokeWidth={2.25} strokeLinejoin="round" strokeLinecap="round" />)
      if (labels.length <= 24) for (const p of points) if (p.v !== null) marks.push(<circle key={`${k}-${p.i}`} data-key={series.length > 1 ? `${labels[p.i]}/${s.name}` : labels[p.i]} cx={at(p.i)} cy={y(p.v)} r={4} fill={s.color} stroke="var(--page)" strokeWidth={2} />)
    })
  }
  return (
    <svg width={W} height={H} role="img" aria-label={`${spec.title || 'Chart'}: ${labels.slice(0, 12).map((l, i) => `${l} ${series.map((s) => s.values[i] ?? '–').join(', ')}`).join('; ')}`} className="block">
      {ticks.map((t) => <g key={t}><line x1={left} x2={W - right} y1={y(t)} y2={y(t)} stroke={t === 0 ? 'var(--line-strong)' : 'var(--line)'} /><text x={left - 8} y={y(t) + 4} textAnchor="end" {...text} style={{ fontVariantNumeric: 'tabular-nums' }}>{shown(t, spec.unit, true)}</text></g>)}
      {marks}
      {labels.map((l, i) => i % every === 0 && <text key={i} x={at(i)} y={H - 8} textAnchor="middle" {...text} fill="var(--soft)">{cut(l, step * every - 6)}</text>)}
      {labels.map((_, i) => <rect key={i} x={at(i) - step / 2} y={0} width={step} height={zero > 0 ? H - 24 : H} fill="transparent" onPointerEnter={() => see(i)} className="reach" />)}
    </svg>
  )
}

type Drawn = ChartSpec & { W: number; labels: string[]; series: Series[]; setTip: (t: Tip | null) => void }

function Sideways({ W, labels, series, setTip, unit, stacked: st, title }: Drawn) {
  const stacked = !!st && series.length > 1
  const n = stacked ? 1 : series.length
  const thick = n > 1 ? 13 : 20
  const rowH = n * thick + (n - 1) * 2 + 16
  const H = labels.length * rowH + 26
  const left = Math.min(W * 0.36, max(labels, (l) => wide(l, 13))! + 14)
  const biggest = stacked ? max(labels, (_, i) => sum(series, (s) => Math.max(0, s.values[i] ?? 0)))! : max(series, (s) => max(s.values, (v) => v ?? 0))!
  const lowest = Math.min(0, min(series, (s) => min(s.values, (v) => v ?? 0))!)
  const room = series.length === 1 ? max(series[0].values, (v) => wide(shown(v ?? 0, unit, true)))! + 10 : 8
  const x = scaleLinear().domain([lowest, biggest || 1]).nice(4).range([left, W - room])
  return (
    <svg width={W} height={H} role="img" aria-label={title || 'Chart'} className="block">
      {x.ticks(Math.max(2, Math.floor(W / 130))).map((t) => <g key={t}><line x1={x(t)} x2={x(t)} y1={0} y2={H - 22} stroke={t === 0 ? 'var(--line-strong)' : 'var(--line)'} /><text x={x(t)} y={H - 6} textAnchor="middle" {...text}>{shown(t, unit, true)}</text></g>)}
      {labels.map((label, i) => {
        let run = 0
        const last = series.findLastIndex((s) => (s.values[i] ?? 0) > 0)
        return (
          <g key={i} data-key={label} onPointerEnter={() => setTip({ x: x(stacked ? sum(series, (s) => s.values[i] ?? 0) / 2 : (series[0].values[i] ?? 0) / 2), y: i * rowH + 6, title: label, lines: series.filter((s) => s.values[i] !== null).map((s) => ({ name: series.length > 1 ? s.name : undefined, color: series.length > 1 ? s.color : undefined, value: shown(s.values[i]!, unit) })) })}>
            <rect x={left} y={i * rowH} width={W - left} height={rowH} fill="transparent" className="reach" />
            <text x={left - 10} y={i * rowH + rowH / 2 + 4.5} textAnchor="end" {...text} fontSize={13} fill="var(--ink)">{cut(label, left - 10)}</text>
            {series.map((s, k) => {
              const v = s.values[i]
              if (v === null || (stacked && !v)) return null
              const base = stacked ? run : 0
              if (stacked) run += v
              const [a, b] = [x(base), x(base + v)]
              return <path key={k} data-key={`${label}/${s.name}`} d={bar(Math.min(a, b) + (stacked && base ? 2 : 0), i * rowH + 8 + (stacked ? 0 : k * (thick + 2)), Math.max(1, Math.abs(b - a) - (stacked && base ? 2 : 0)), thick, stacked ? (k === last ? 'right' : null) : v >= 0 ? 'right' : 'left')} fill={s.color} />
            })}
            {series.length === 1 && series[0].values[i] !== null && <text x={x(Math.max(0, series[0].values[i]!)) + 7} y={i * rowH + rowH / 2 + 4.5} {...text} fontSize={13} fill="var(--ink)" style={{ fontVariantNumeric: 'tabular-nums' }}>{shown(series[0].values[i]!, unit, true)}</text>}
          </g>
        )
      })}
    </svg>
  )
}

function Donut({ W, labels, series, setTip, unit, title }: Drawn) {
  const raw = labels.map((label, i) => ({ label, v: Math.max(0, series[0].values[i] ?? 0) })).filter((d) => d.v > 0)
  // More than eight slices can't be told apart: the smallest go together.
  const parts = raw.length > 8 ? [...raw.slice(0, 7), { label: 'The rest', v: sum(raw.slice(7), (d) => d.v) }] : raw
  const all = sum(parts, (d) => d.v)
  const size = Math.min(W, 230)
  const R = size / 2 - 2
  const slices = pie<(typeof parts)[number]>().value((d) => d.v).sort(null)(parts)
  const cut = arc<any>().innerRadius(R * 0.64).outerRadius(R).cornerRadius(3).padAngle(0.014)
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-10 gap-y-4 py-1">
      <svg width={size} height={size} viewBox={`${-size / 2} ${-size / 2} ${size} ${size}`} role="img" aria-label={`${title || 'Shares'}: ${parts.map((p) => `${p.label} ${Math.round((p.v / all) * 100)}%`).join(', ')}`} className="flex-none">
        {slices.map((s, i) => <path key={i} data-key={s.data.label} d={cut(s)!} fill={hue(i)} onPointerEnter={(e) => { const [x, y] = cut.centroid(s); const b = (e.currentTarget.ownerSVGElement!).getBoundingClientRect(); const o = e.currentTarget.closest('.relative')!.getBoundingClientRect(); setTip({ x: b.left - o.left + size / 2 + x, y: b.top - o.top + size / 2 + y, title: s.data.label, lines: [{ value: `${shown(s.data.v, unit)} · ${((s.data.v / all) * 100).toFixed(1).replace('.0', '')}%` }] }) }} onPointerLeave={() => setTip(null)} />)}
        <text textAnchor="middle" y={title || series[0].name ? 2 : 8} fontSize={24} fontWeight={700} fill="var(--ink)" letterSpacing="-.02em">{shown(all, unit, true)}</text>
        {series[0].name && <text textAnchor="middle" y={21} {...text}>{series[0].name}</text>}
      </svg>
      <ul className="!m-0 !list-none !p-0 text-[14px] leading-snug">{parts.map((p, i) => <li key={i} className="!my-1.5 flex items-center gap-2.5 !p-0"><i className="size-2.5 rounded-[3px]" style={{ background: hue(i) }} /><span className="min-w-20 flex-1">{p.label}</span><span className="pl-5 text-right text-soft tabular-nums">{((p.v / all) * 100).toFixed(1).replace('.0', '')}%</span></li>)}</ul>
    </div>
  )
}

/** Rows are: name, across, up. */
function Scatter({ W, labels, series, setTip, unit, title }: Drawn) {
  const [across, up] = series.length > 1 ? series : [{ name: '', values: labels.map((l) => toNumber(l)), color: '' }, series[0]]
  const dots = labels.map((label, i) => ({ label, x: across.values[i], y: up.values[i] })).filter((d): d is { label: string; x: number; y: number } => d.x !== null && d.y !== null)
  if (!dots.length) return <p className="grid h-40 place-items-center text-faint">Each row needs a name and two numbers</p>
  const H = Math.round(Math.min(360, Math.max(240, W * 0.5)))
  const y = scaleLinear().domain([Math.min(0, min(dots, (d) => d.y)!), max(dots, (d) => d.y)!]).nice(5).range([H - 44, 24])
  const left = Math.ceil(max(y.ticks(5), (t) => wide(shown(t, unit, true)))!) + 12
  const x = scaleLinear().domain([Math.min(0, min(dots, (d) => d.x)!), max(dots, (d) => d.x)!]).nice(6).range([left + 6, W - 16])
  return (
    <svg width={W} height={H} role="img" aria-label={title || 'Scatter chart'} className="block">
      {y.ticks(5).map((t) => <g key={t}><line x1={left} x2={W - 4} y1={y(t)} y2={y(t)} stroke="var(--line)" /><text x={left - 8} y={y(t) + 4} textAnchor="end" {...text}>{shown(t, unit, true)}</text></g>)}
      {x.ticks(6).map((t) => <text key={t} x={x(t)} y={H - 26} textAnchor="middle" {...text}>{shown(t, '', true)}</text>)}
      <text x={0} y={11} {...text} fill="var(--soft)">{up.name}</text>
      <text x={W - 4} y={H - 6} textAnchor="end" {...text} fill="var(--soft)">{across.name}</text>
      {dots.map((d, i) => (
        <g key={i} data-key={d.label} onPointerEnter={() => setTip({ x: x(d.x), y: y(d.y), title: d.label, lines: [{ name: across.name || 'Across', value: shown(d.x) }, { name: up.name, value: shown(d.y, unit) }] })} onPointerLeave={() => setTip(null)}>
          <circle cx={x(d.x)} cy={y(d.y)} r={12} fill="transparent" /><circle cx={x(d.x)} cy={y(d.y)} r={5.5} fill="var(--s1)" stroke="var(--page)" strokeWidth={2} />
          {series.length > 1 && dots.length <= 16 && <text x={x(d.x) + (x(d.x) > W - 90 ? -10 : 10)} y={y(d.y) + 4} textAnchor={x(d.x) > W - 90 ? 'end' : 'start'} {...text} fill="var(--soft)">{d.label}</text>}
        </g>
      ))}
    </svg>
  )
}

/**
 * The page on paper, or as a PDF. The browser would cut pages wherever it likes and shift what follows,
 * and every arrow after that would miss. So the page is laid out for A4 first, blocks that a cut would hit
 * start on the next sheet, the arrows are drawn for that, and only then does it print.
 */
import type { Editor } from '@tiptap/react'
import { asSaved, tone } from '../lib/look'

/** What A4 leaves inside the margins set in doc.css, in pixels. */
const PAGE = 1009.1
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const drawn = async (root: HTMLElement) => {
  for (let n = 0; n < 40; n++) {
    if ([...root.querySelectorAll('img')].every((i) => i.complete) && [...root.querySelectorAll<HTMLElement>('.diagram')].every((d) => d.dataset.drawn)) break
    await wait(100)
  }
}

/** Rules that push each block a cut would hit over to the next sheet. */
function breaks(prose: HTMLElement): string {
  const zero = prose.closest('.sheet')!.getBoundingClientRect().top
  const rules: string[] = []
  let pushed = 0
  const walk = (parent: HTMLElement, path: string) => {
    const all = [...parent.children] as HTMLElement[]
    all.forEach((el, i) => {
      const r = el.getBoundingClientRect()
      if (r.height < 2 || getComputedStyle(el).float !== 'none') return
      const top = r.top - zero + pushed
      const cut = (Math.floor(top / PAGE) + 1) * PAGE
      // A heading goes along with what it is the heading of.
      const next = /^H[1-3]$/.test(el.tagName) ? all[i + 1]?.getBoundingClientRect() : null
      const end = (next ? Math.max(r.bottom, next.top + Math.min(next.height, 80)) : r.bottom) - zero + pushed
      if (end <= cut) return
      const at = `${path} > :nth-child(${i + 1})`
      if (/^(UL|OL)$/.test(el.tagName) && r.height > 90) { walk(el, at); return }
      if (end - top > PAGE || top % PAGE < 2) return
      const before = all[i - 1]?.getBoundingClientRect()
      const gap = before ? r.top - before.bottom : 0
      rules.push(`${at}{margin-top:${(gap + cut - top + 1).toFixed(1)}px !important}`)
      pushed += cut - top + 1
    })
  }
  walk(prose, 'html.on-paper .prose')
  return rules.join('\n')
}

/** A drawing taller than a sheet doesn't print, so each sheet gets its own piece of the arrows. */
function slices(sheet: HTMLElement): HTMLElement {
  const all = document.createElement('div')
  const svg = sheet.querySelector<SVGSVGElement>('svg.arrows')
  const [w, h] = [sheet.offsetWidth, sheet.offsetHeight]
  if (svg?.childElementCount) for (let y = 0; y < h; y += PAGE) {
    const piece = svg.cloneNode(true) as SVGSVGElement
    const tall = Math.min(PAGE - 2, h - y)
    piece.setAttribute('viewBox', `0 ${y} ${w} ${tall}`)
    piece.setAttribute('class', 'arrows piece')
    piece.setAttribute('style', `top:${y}px;height:${tall}px;width:${w}px;bottom:auto;overflow:hidden`)
    all.appendChild(piece)
  }
  sheet.appendChild(all)
  return all
}

let busy = false
export async function printPage(editor: Editor, go: () => void = () => print()) {
  if (busy) return
  busy = true
  const root = document.documentElement
  const panel = document.getElementById('main')
  const at = panel?.scrollTop ?? 0
  const cover = Object.assign(document.createElement('div'), { className: 'paper-cover', textContent: 'Laying it out for paper…' })
  const style = document.createElement('style')
  let pieces: HTMLElement | null = null
  document.body.appendChild(cover)
  try {
    root.classList.add('on-paper')
    if (root.classList.contains('dark')) { root.classList.remove('dark'); editor.view.dom.querySelectorAll<HTMLElement>('.diagram').forEach((d) => { delete d.dataset.drawn }); tone.set('light') }
    editor.view.dom.querySelectorAll('img').forEach((i) => { i.loading = 'eager' })
    await wait(120)
    await drawn(editor.view.dom)
    await wait(200)
    style.textContent = breaks(editor.view.dom)
    document.head.appendChild(style)
    await wait(260)
    pieces = slices(editor.view.dom.closest<HTMLElement>('.sheet')!)
    cover.remove()
    go()
  } finally {
    // The window for printing holds everything until it is closed.
    await wait(300)
    cover.remove(); style.remove(); pieces?.remove()
    root.classList.remove('on-paper')
    panel?.scrollTo({ top: at, behavior: 'instant' })
    asSaved()
    busy = false
  }
}

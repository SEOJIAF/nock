/** Pictures for agents to look at: one with a grid to read spots off, or a whole page as people see it. */
import puppeteer from '@cloudflare/puppeteer'
import type { Env } from './env'

// 3 by 5 digits, one number per row.
const FONT: Record<string, number[]> = {}
;['75557', '26227', '71747', '71717', '55711', '74717', '74757', '71122', '75757', '75717'].forEach((rows, n) => { FONT[n] = [...rows].map(Number) })

function crc(bytes: Uint8Array) {
  let c = ~0
  for (const b of bytes) { c ^= b; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1 }
  return ~c >>> 0
}
async function png(w: number, h: number, rgba: Uint8Array) {
  const raw = new Uint8Array(h * (w * 4 + 1))
  for (let y = 0; y < h; y++) raw.set(rgba.subarray(y * w * 4, (y + 1) * w * 4), y * (w * 4 + 1) + 1)
  const data = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer())
  const chunk = (type: string, body: Uint8Array) => {
    const out = new Uint8Array(body.length + 12)
    const v = new DataView(out.buffer)
    v.setUint32(0, body.length)
    out.set(new TextEncoder().encode(type), 4)
    out.set(body, 8)
    v.setUint32(body.length + 8, crc(out.subarray(4, body.length + 8)))
    return out
  }
  const head = new Uint8Array(13)
  const v = new DataView(head.buffer)
  v.setUint32(0, w); v.setUint32(4, h); head[8] = 8; head[9] = 6
  return new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', data), chunk('IEND', new Uint8Array())])
}

/** A see-through grid: a line every 10%, numbered along the edges and at every crossing of 20. */
export function grid(w: number, h: number): Promise<Blob> {
  const px = new Uint8Array(w * h * 4)
  const dot = (x: number, y: number, r: number, g: number, b: number, a: number) => { if (x < 0 || y < 0 || x >= w || y >= h) return; const i = (y * w + x) * 4; px[i] = r; px[i + 1] = g; px[i + 2] = b; px[i + 3] = a }
  const s = Math.max(2, Math.round(Math.min(w, h) / 260))
  const at = (p: number, size: number) => Math.min(size - 1, Math.round((p / 100) * size))
  for (let p = 10; p < 100; p += 10) {
    const strong = p === 50 ? 230 : 150
    for (let y = 0; y < h; y++) { dot(at(p, w), y, 255, 0, 160, strong); dot(at(p, w) + 1, y, 255, 255, 255, 110) }
    for (let x = 0; x < w; x++) { dot(x, at(p, h), 255, 0, 160, strong); dot(x, at(p, h) + 1, 255, 255, 255, 110) }
  }
  const label = (text: string, cx: number, cy: number, big = 1) => {
    const u = Math.max(1, Math.round(s * big))
    const [tw, th] = [text.length * 4 * u - u, 5 * u]
    const x0 = Math.max(u * 2, Math.min(w - tw - u * 2, Math.round(cx - tw / 2)))
    const y0 = Math.max(u * 2, Math.min(h - th - u * 2, Math.round(cy - th / 2)))
    for (let y = -2 * u; y < th + 2 * u; y++) for (let x = -2 * u; x < tw + 2 * u; x++) dot(x0 + x, y0 + y, 0, 0, 0, 215)
    ;[...text].forEach((ch, n) => (FONT[ch] ?? (ch === ',' ? [0, 0, 0, 2, 4] : [0, 0, 0, 0, 0])).forEach((row, ry) => { for (let rx = 0; rx < 3; rx++) if (row & (4 >> rx)) for (let a = 0; a < u; a++) for (let b = 0; b < u; b++) dot(x0 + (n * 4 + rx) * u + a, y0 + ry * u + b, 255, 255, 255, 255) }))
  }
  for (let p = 10; p < 100; p += 10) { label(String(p), at(p, w), 0); label(String(p), 0, at(p, h)) }
  if (w > 500) for (let x = 20; x < 100; x += 20) for (let y = 20; y < 100; y += 20) label(`${x},${y}`, at(x, w), at(y, h), 0.75)
  return png(w, h, px)
}

const MAX = 1400
export async function withGrid(env: Env, data: ArrayBuffer, w: number, h: number): Promise<Response> {
  const k = Math.min(1, MAX / Math.max(w, h))
  const [gw, gh] = [Math.round(w * k), Math.round(h * k)]
  const lines = await grid(gw, gh)
  const out = await env.IMAGES.input(new Blob([data]).stream()).transform({ width: gw, height: gh, fit: 'squeeze' }).draw(env.IMAGES.input(lines.stream()), { top: 0, left: 0 }).output({ format: 'image/png' })
  return out.response()
}

/** Taller pictures than this come back empty from the browser. */
const TALLEST = 16_000

export async function shoot(env: Env, url: string): Promise<Uint8Array> {
  const browser = await puppeteer.launch(env.BROWSER)
  try {
    const page = await browser.newPage()
    await page.setViewport({ width: 1180, height: 900, deviceScaleFactor: 1 })
    await page.goto(url, { waitUntil: 'load', timeout: 20_000 })
    await page.waitForSelector('html[data-ready]', { timeout: 15_000 })
    // The document scrolls inside #main, so the window has to be as tall as the document to show all of it.
    // Less the empty space kept under the last line (40vh of 900).
    const height = await page.evaluate(() => (document.getElementById('main')?.scrollHeight ?? 1200) - 300)
    if (height > 900) {
      await page.setViewport({ width: 1180, height: Math.min(height, TALLEST), deviceScaleFactor: 1 })
      await new Promise((r) => setTimeout(r, 700))
      await page.waitForSelector('html[data-ready]', { timeout: 15_000 })
    }
    return (await page.screenshot({ type: 'png' })) as Uint8Array
  } finally { await browser.close() }
}

/** The rows behind a chart: comma or tab separated, quotes where a cell needs them. */
export function readRows(text: string): string[][] {
  const rows: string[][] = []
  const sep = /\t/.test(text) && !/,/.test(text.split('\n')[0]) ? '\t' : ','
  let row: string[] = []
  let cell = ''
  let quoted = false
  const push = () => { row.push(cell.trim()); cell = '' }
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++ }
      else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"' && !cell.trim()) { quoted = true; cell = '' }
    else if (c === sep) push()
    else if (c === '\n') { push(); if (row.some(Boolean)) rows.push(row); row = [] }
    else if (c !== '\r') cell += c
  }
  push()
  if (row.some(Boolean)) rows.push(row)
  const width = Math.max(0, ...rows.map((r) => r.length))
  return rows.map((r) => [...r, ...Array(width - r.length).fill('')])
}

export const writeRows = (rows: string[][]) =>
  rows.map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(', ')).join('\n')

/** "1 200", "12,5 %", "€40" and "1.2" are all numbers. */
export function toNumber(cell: string): number | null {
  const s = cell.replace(/[\s\u00a0€$£%]/g, '').replace(/^(-?\d+),(\d{1,2})$/, '$1.$2').replace(/,(?=\d{3}\b)/g, '')
  return s !== '' && Number.isFinite(Number(s)) ? Number(s) : null
}

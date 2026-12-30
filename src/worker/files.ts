/** Pictures and other files, kept in pieces because one row holds at most 2 MB. */
import { DurableObject } from 'cloudflare:workers'
import type { Env } from './env'

const PIECE = 1_500_000
export const MAX_FILE = 25_000_000

export interface FileInfo { name: string; original: string; type: string; size: number; w: number | null; h: number | null }

export class Files extends DurableObject<Env> {
  private sql = this.ctx.storage.sql
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    this.sql.exec(`CREATE TABLE IF NOT EXISTS files (name TEXT PRIMARY KEY, original TEXT, type TEXT, size INTEGER, w INTEGER, h INTEGER, at INTEGER);
      CREATE TABLE IF NOT EXISTS pieces (name TEXT, n INTEGER, data BLOB, PRIMARY KEY (name, n))`)
  }
  async put(info: FileInfo, data: ArrayBuffer) {
    this.ctx.storage.transactionSync(() => {
      this.sql.exec('INSERT OR REPLACE INTO files (name, original, type, size, w, h, at) VALUES (?, ?, ?, ?, ?, ?, ?)', info.name, info.original, info.type, info.size, info.w, info.h, Date.now())
      for (let n = 0; n * PIECE < data.byteLength; n++) this.sql.exec('INSERT OR REPLACE INTO pieces (name, n, data) VALUES (?, ?, ?)', info.name, n, data.slice(n * PIECE, (n + 1) * PIECE))
    })
  }
  async wipe() { await this.ctx.storage.deleteAll() }
  async info(name: string): Promise<FileInfo | null> {
    return (this.sql.exec('SELECT name, original, type, size, w, h FROM files WHERE name = ?', name).toArray()[0] as unknown as FileInfo) ?? null
  }
  async get(name: string): Promise<{ info: FileInfo; data: ArrayBuffer } | null> {
    const info = await this.info(name)
    if (!info) return null
    const out = new Uint8Array(info.size)
    let at = 0
    for (const row of this.sql.exec<{ data: ArrayBuffer }>('SELECT data FROM pieces WHERE name = ? ORDER BY n', name)) { out.set(new Uint8Array(row.data), at); at += row.data.byteLength }
    return { info, data: out.buffer }
  }
}

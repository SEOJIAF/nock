/** What both ways in for agents, plain addresses and MCP tools, do underneath. */
import { imageSize } from 'image-size'
import { getServerByName } from 'partyserver'
import { docId, docPath, idFromSlug, shortId, slugify } from '../shared/id'
import type { DocInfo, Member, Status, Task, TaskAsk, TaskStatus } from '../shared/types'
import type { Place } from './accounts'
import type { Env, Who } from './env'
import { MAX_FILE, type FileInfo } from './files'
import { notesFor, type Outcome, type Refusal } from './page'
import { shoot, withGrid } from './pictures'
import { tasksMarkdown, type Done, type TaskFilter } from './tasks'
import { pageRoom } from './workspace'

export class Refused extends Error { constructor(public status: number, message: string) { super(message) } }

const TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', pdf: 'application/pdf', mp3: 'audio/mpeg', csv: 'text/csv', md: 'text/markdown', txt: 'text/plain', json: 'application/json', zip: 'application/zip' }
const day = (t: number) => new Date(t).toISOString().slice(0, 10)
const words = (text: string) => text.trim().split(/\s+/).filter(Boolean).length

export class Desk {
  readonly key: string
  /** Where people find this company: https://…/acme */
  readonly at: string
  constructor(private env: Env, readonly origin: string, readonly place: Place, readonly who: Who) {
    this.key = place.agentKey
    this.at = `${origin}/${place.slug}`
  }

  shelf() { return getServerByName(this.env.Workspace, this.place.room) }
  page(id: string) { return getServerByName(this.env.Page, pageRoom(this.place.room, id)) }
  files() { return this.env.Files.get(this.env.Files.idFromName(this.place.room)) }

  async docs(): Promise<DocInfo[]> { return (await (await this.shelf()).docs()) as DocInfo[] }

  /** Finds a document by id, by address, or by its exact title. */
  async find(ref: string): Promise<DocInfo> {
    const all = await this.docs()
    const slug = decodeURIComponent(ref.replace(/^https?:\/\/[^/]+/, '').replace(/[?#].*$/, '').replace(/^\/?([a-z0-9-]+\/)?d\//, ''))
    const live = all.filter((d) => !d.trashedAt)
    const hit = all.find((d) => d.id === idFromSlug(slug)) ?? live.find((d) => d.title.toLowerCase() === ref.trim().toLowerCase()) ?? live.find((d) => slugify(d.title) === slugify(slug))
    if (!hit) throw new Refused(404, `There is no document "${ref}". GET /index.md lists them all.`)
    return hit
  }

  async index(): Promise<string> {
    const all = (await this.docs()).filter((d) => !d.trashedAt)
    const line = (d: DocInfo, depth: number): string[] => [
      `${'  '.repeat(depth)}- [${d.title || 'Untitled'}](/d/${d.id}.md) · ${d.status}${d.questions ? ` · ${d.questions} open question${d.questions > 1 ? 's' : ''}` : ''}${d.notes ? ` · ${d.notes} note${d.notes > 1 ? 's' : ''}` : ''} · ${day(d.updatedAt)}${d.updatedBy ? ` by ${d.updatedBy}` : ''}`,
      ...all.filter((c) => c.parent === d.id).flatMap((c) => line(c, depth + 1)),
    ]
    const tops = all.filter((d) => !d.parent || !all.some((p) => p.id === d.parent))
    return `# ${this.place.name}\n\n${tops.flatMap((d) => line(d, 0)).join('\n') || 'No documents yet.'}\n\nHow to read, write and draw arrows: /agents.md\n`
  }

  async read(ref: string, part: { section?: string; outline?: boolean } = {}): Promise<string> {
    const info = await this.find(ref)
    const titles = Object.fromEntries((await this.docs()).map((d) => [d.id, d.title]))
    const { text, version, data } = await (await this.page(info.id)).markdown(titles) as any
    const front = `---\ntitle: ${data.meta.title || 'Untitled'}\nstatus: ${data.meta.status ?? 'draft'}\naddress: ${this.at}${docPath(info.id, data.meta.title)}\nupdated: ${day(info.updatedAt)}${info.updatedBy ? ` by ${info.updatedBy}` : ''}\nversion: ${version}\n---\n\n`
    const notes = notesFor(data)
    const foot = `\n<!-- nock\n${notes ? `${notes}\n` : ''}To edit, draw arrows or open pictures: /agents.md\n-->\n`
    if (part.outline) return `${front}${outline(text)}\n${foot}`
    if (part.section) return `${front}${section(text, part.section)}\n${foot}`
    return front + text + foot
  }

  private done(r: Outcome | Refusal): Outcome {
    if (!r.ok) throw new Refused(r.status, r.error)
    return r
  }
  async edit(ref: string, edits: { old: string; new: string; all?: boolean }[], why = '') {
    return this.done(await (await this.page((await this.find(ref)).id)).edit(edits, this.who, why, this.at) as any)
  }
  async replace(ref: string, markdown: string, why = '', version?: string) {
    return this.done(await (await this.page((await this.find(ref)).id)).replace(markdown, this.who, why, this.at, version) as any)
  }
  async point(ref: string, asks: any[]) { return this.done(await (await this.page((await this.find(ref)).id)).point(asks, this.who) as any) }
  async note(ref: string, ask: { quote?: string; text: string; agent?: boolean }) { return this.done(await (await this.page((await this.find(ref)).id)).note(ask, this.who) as any) }
  async answer(ref: string, id: string, ask: { done?: boolean; reply?: string }) { return this.done(await (await this.page((await this.find(ref)).id)).answer(id, ask, this.who) as any) }

  async create(markdown: string, parent?: string): Promise<Outcome & { id: string }> {
    const id = docId()
    const title = /^#\s+(.+)$/m.exec(markdown)?.[1].trim() ?? ''
    await (await this.shelf()).create({ id, title, parent: parent ? (await this.find(parent)).id : null, by: this.who.name })
    const r = this.done(await (await this.page(id)).replace(markdown || '# \n', this.who, 'Wrote the page', this.at) as any)
    if (this.who.agent) await (await this.page(id)).settle()
    return { ...r, id }
  }

  async search(q: string): Promise<string> {
    const found = await (await this.shelf()).search(q)
    if (!found.length) return `Nothing mentions "${q}".\n`
    return found.map((f) => `- [${f.title || 'Untitled'}](/d/${f.id}.md) · ${f.status}\n  ${f.snippet.replace(/\u0002|\u0003/g, '**').replace(/\s+/g, ' ')}`).join('\n') + '\n'
  }

  // ——— tasks ———

  async members(): Promise<Member[]> { return this.env.Accounts.get(this.env.Accounts.idFromName('main')).members(this.place.room) }
  /** A person by id, by name, or "me": whoever asks, or whoever an agent works for. */
  private async person(ref: string, all: Member[]): Promise<string> {
    const r = ref.trim().replace(/^@/, '')
    if (r.toLowerCase() === 'me') { if (!this.who.person) throw new Refused(400, 'Nobody in particular is asking, so "me" is nobody.'); return this.who.person }
    const hit = all.find((m) => m.id === r) ?? all.find((m) => m.name.toLowerCase() === r.toLowerCase()) ?? all.filter((m) => m.name.toLowerCase().startsWith(r.toLowerCase())).at(0)
    if (!hit) throw new Refused(404, `Nobody here is called "${ref}". There are: ${all.map((m) => m.name).join(', ') || 'nobody'}.`)
    return hit.id
  }
  /** Turns names and addresses into ids before the shelf sees them. */
  private async resolve(ask: TaskAsk): Promise<TaskAsk> {
    const out = { ...ask }
    if (Array.isArray(ask.assignees)) { const all = await this.members(); out.assignees = await Promise.all(ask.assignees.map((a) => this.person(String(a), all))) }
    if (ask.doc) out.doc = (await this.find(ask.doc)).id
    return out
  }
  private settled<T>(r: Done<T>): T { if (!r.ok) throw new Refused(r.status, r.error); return r.task }

  async tasks(f: TaskFilter = {}): Promise<Task[]> {
    const ask = { ...f }
    if (f.assignee && f.assignee !== 'none') ask.assignee = await this.person(f.assignee, await this.members())
    if (f.doc) ask.doc = (await this.find(f.doc)).id
    return (await (await this.shelf()).tasks(ask)) as Task[]
  }
  async task(ref: string): Promise<Task> {
    const t = (await (await this.shelf()).task(ref)) as Task | null
    if (!t) throw new Refused(404, `There is no task "${ref}".`)
    return t
  }
  async createTask(ask: TaskAsk): Promise<Task> { return this.settled((await (await this.shelf()).createTask(await this.resolve(ask), this.who.name)) as Done) }
  async updateTask(ref: string, ask: TaskAsk): Promise<Task> { return this.settled((await (await this.shelf()).updateTask(ref, await this.resolve(ask), this.who.name)) as Done) }
  async moveTask(ref: string, status: TaskStatus, before: string | null): Promise<Task> { return this.settled((await (await this.shelf()).moveTask(ref, status, before, this.who.name)) as Done) }
  async deleteTask(ref: string) { return this.settled((await (await this.shelf()).deleteTask(ref)) as Done<{ id: string }>) }
  async tasksText(f: TaskFilter = {}): Promise<string> {
    const [tasks, all] = [await this.tasks(f), await this.members()]
    const names = new Map(all.map((m) => [m.id, m.name]))
    return tasksMarkdown(tasks, (id) => names.get(id) ?? 'someone who left', `Tasks in ${this.place.name}`) + '\nTo make or change one: /agents.md\n'
  }

  // ——— files ———

  async keep(data: ArrayBuffer, original: string, type = ''): Promise<FileInfo & { path: string; markdown: string }> {
    if (!data.byteLength) throw new Refused(400, 'That file is empty.')
    if (data.byteLength > MAX_FILE) throw new Refused(413, `That file is ${Math.round(data.byteLength / 1e6)} MB. The most is ${MAX_FILE / 1e6} MB.`)
    const ext = (/\.([a-z0-9]{1,6})$/i.exec(original)?.[1] ?? Object.entries(TYPES).find(([, t]) => t === type.split(';')[0])?.[0] ?? 'bin').toLowerCase()
    const mime = TYPES[ext] ?? 'application/octet-stream'
    const base = slugify(original.replace(/\.[^.]+$/, ''), 32) || 'file'
    let size: { width?: number; height?: number; orientation?: number } = {}
    if (mime.startsWith('image/')) { try { size = imageSize(new Uint8Array(data)) } catch { if (ext !== 'svg') throw new Refused(415, `"${original}" doesn't read as a picture.`) } }
    const turned = (size.orientation ?? 1) > 4
    const info: FileInfo = { name: `${base}-${shortId()}.${ext}`, original, type: mime, size: data.byteLength, w: (turned ? size.height : size.width) ?? null, h: (turned ? size.width : size.height) ?? null }
    await this.files().put(info, data)
    const path = `/f/${info.name}`
    return { ...info, path, markdown: /^(image|video)\//.test(mime) ? `![${base.replace(/-/g, ' ')}](${path}){#${base.slice(0, 24).replace(/-+$/, '')}}` : `::file [${original}](${path}) {size=${info.size}}` }
  }
  async fetchFile(url: string) {
    let at: URL
    try { at = new URL(url) } catch { throw new Refused(400, `"${url}" isn't a web address.`) }
    if (!/^https?:$/.test(at.protocol)) throw new Refused(400, 'Only http and https addresses work.')
    const res = await fetch(at, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Nock)' } })
    if (!res.ok) throw new Refused(502, `${at.host} answered ${res.status}.`)
    if (Number(res.headers.get('content-length') ?? 0) > MAX_FILE) throw new Refused(413, 'That file is too big.')
    return this.keep(await res.arrayBuffer(), decodeURIComponent(at.pathname.split('/').pop() || at.host), res.headers.get('content-type') ?? '')
  }
  /** A picture to look at: at most 1400 px a side, with a grid when asked. */
  async look(name: string, withLines: boolean): Promise<Response> {
    const file = await this.files().get(name.replace(/^\/?f\//, '').replace(/\?.*$/, ''))
    if (!file) throw new Refused(404, `There is no file "${name}".`)
    const { info, data } = file
    if (!withLines || !/^image\/(png|jpeg|gif|webp|avif)$/.test(info.type) || !info.w || !info.h) return new Response(data, { headers: { 'Content-Type': info.type } })
    return withGrid(this.env, data, info.w, info.h)
  }
  /** The file behind a picture's name in a document. */
  async pictureIn(ref: string, id: string): Promise<string> {
    const data = await (await this.page((await this.find(ref)).id)).data() as any
    const names: string[] = []
    let src = ''
    const visit = (n: any) => { if (n.type === 'image') { names.push(n.attrs.id); if (n.attrs.id === id) src = n.attrs.src } n.content?.forEach(visit) }
    visit(data.doc)
    if (!src) throw new Refused(404, `No picture here is called "${id}". There ${names.length === 1 ? 'is' : 'are'}: ${names.join(', ') || 'none'}.`)
    return src
  }
  async shot(ref: string): Promise<Uint8Array> {
    const info = await this.find(ref)
    try { return await shoot(this.env, `${this.at}/d/${info.id}?view=page&key=${encodeURIComponent(this.key)}`) } catch (e) {
      console.error(e)
      throw new Refused(503, 'The page couldn’t be photographed just now. Read it as text instead, or try again in a minute.')
    }
  }
}

const heading = (l: string) => /^(#{1,6})\s+(.*)$/.exec(l)
function lines(text: string) {
  let code = false
  return text.split('\n').map((l) => { if (/^\s*(```|~~~)/.test(l)) code = !code; return { l, h: code ? null : heading(l) } })
}
export function outline(text: string): string {
  const out: string[] = []
  let count = 0
  const all = lines(text)
  all.forEach(({ h }, i) => {
    if (!h) return
    let j = i + 1
    while (j < all.length && !all[j].h) j++
    count = words(all.slice(i + 1, j).map((x) => x.l).join(' '))
    out.push(`${'  '.repeat(Math.max(0, h[1].length - 1))}- ${h[2]} (${count} words)`)
  })
  return out.join('\n')
}
export function section(text: string, name: string): string {
  const all = lines(text)
  const want = slugify(name)
  const start = all.findIndex(({ h }) => h && (slugify(h[2]) === want || slugify(h[2]).startsWith(want)))
  if (start < 0) throw new Refused(404, `No heading here is called "${name}". There are:\n${outline(text)}`)
  const level = all[start].h![1].length
  let end = start + 1
  while (end < all.length && !(all[end].h && all[end].h![1].length <= level)) end++
  return all.slice(start, end).map((x) => x.l).join('\n').trimEnd()
}

export type { Status }

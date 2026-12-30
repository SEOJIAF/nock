/** Where every request lands. `gate.ts` finds out who asks and for which company; here is what they get. */
import { Hono } from 'hono'
import { getServerByName } from 'partyserver'
import { docPath, idFromSlug } from '../shared/id'
import { PRIORITIES, TASK_STATUSES, type Priority, type TaskStatus } from '../shared/types'
import { Refused } from './desk'
import type { Env } from './env'
import { gate, meOf, remember, wantsText, type App, type C } from './gate'
import { guide } from './guide'
import { mcp } from './mcp'
import { splitPath } from './names'
import { shell } from './shell'
import type { TaskFilter } from './tasks'
import { pageRoom } from './workspace'

export { Accounts } from './accounts'
export { Files } from './files'
export { Page } from './page'
export { Workspace } from './workspace'

const app = new Hono<App>()
const SLUG = 'x-nock-slug'

app.use('*', async (c, next) => { c.set('slug', c.req.header(SLUG) ?? ''); await next() })
app.use('*', async (c, next) => {
  await next()
  const h = c.res.headers
  if (c.res.status === 101) return
  try {
    h.set('X-Content-Type-Options', 'nosniff')
    h.set('Referrer-Policy', 'same-origin')
    h.set('X-Robots-Tag', 'noindex, nofollow')
    h.set('Strict-Transport-Security', 'max-age=31536000')
    if (!h.has('Cache-Control')) h.set('Cache-Control', 'private, no-store')
    if (!h.has('Content-Security-Policy')) h.set('Content-Security-Policy', "frame-ancestors 'self'")
  } catch { /* some answers can't be changed */ }
})

app.get('/icon.svg', (c) => c.env.ASSETS.fetch(new URL('/icon.svg', c.req.url)))
app.get('/robots.txt', (c) => c.text('User-agent: *\nDisallow: /\n'))

app.route('/', gate)

app.onError((e, c) => {
  if (e instanceof Refused) return c.text(`${e.message}\n`, e.status as any)
  console.error(e)
  return c.text('Something went wrong here. Try once more.\n', 500)
})

// ——— live ———
app.get('/live/:party/:ref', async (c) => {
  const [desk, kind] = [c.get('desk'), c.get('kind')]
  const { party, ref } = c.req.param()
  if (c.req.header('upgrade')?.toLowerCase() !== 'websocket' || (party !== 'workspace' && party !== 'page')) return c.notFound()
  const headers = new Headers(c.req.raw.headers)
  headers.set('x-nock-person', c.get('account').person.id)
  headers.set('x-nock-kind', kind)
  headers.set('x-nock-name', encodeURIComponent(desk.who.name))
  const room = party === 'page' ? pageRoom(desk.place.room, (await desk.find(ref)).id) : desk.place.room
  const stub = await getServerByName((party === 'page' ? c.env.Page : c.env.Workspace) as any, room)
  return stub.fetch(new Request(c.req.raw, { headers })) as unknown as Response
})

// ——— for agents ———
const md = (c: C, text: string, status = 200) => c.body(text, status as any, { 'Content-Type': 'text/markdown; charset=utf-8' })
const flag = (c: C, k: string) => c.req.query(k) !== undefined && c.req.query(k) !== 'false'
const told = (c: C, r: { path: string; version: string; changed: number; problems: string[] }, more = {}) => c.json({ ok: true, address: c.get('desk').at + r.path, version: r.version, changed: r.changed, ...(r.problems.length && { mind: r.problems }), ...more })

app.get('/agents.md', (c) => md(c, guide(c.get('desk').origin, c.get('desk').key, c.get('desk').place.name)))
app.get('/llms.txt', (c) => md(c, guide(c.get('desk').origin, c.get('desk').key, c.get('desk').place.name)))
app.get('/index.md', async (c) => md(c, await c.get('desk').index()))
app.get('/search', async (c) => (wantsText(c.req.raw) || c.get('kind') === 'k' ? md(c, await c.get('desk').search(c.req.query('q') ?? '')) : html(c)))
app.get('/tasks.md', async (c) => md(c, await c.get('desk').tasksText(filterOf(c))))
app.all('/mcp', (c) => mcp(c.req.raw, c.get('desk')))

app.post('/d', async (c) => { const r = await c.get('desk').create(await c.req.text(), c.req.query('parent')); return told(c, r, { id: r.id }) })
app.get('/d/:doc', async (c) => {
  const ref = c.req.param('doc')
  const desk = c.get('desk')
  if (ref.endsWith('.png')) return c.body((await desk.shot(ref)) as any, 200, { 'Content-Type': 'image/png' })
  if (ref.endsWith('.md') || wantsText(c.req.raw)) return md(c, await desk.read(ref, { section: c.req.query('section'), outline: flag(c, 'outline') }))
  return html(c, ref)
})
app.patch('/d/:doc', async (c) => {
  const body = await c.req.json().catch(() => null) as any
  const edits = Array.isArray(body) ? body : (body?.edits ?? (body?.old ? [body] : null))
  if (!Array.isArray(edits) || !edits.every((e) => typeof e?.old === 'string' && typeof e?.new === 'string')) throw new Refused(400, 'Send JSON like {"edits":[{"old":"exact text","new":"new text"}],"why":"what you did"}.')
  return told(c, await c.get('desk').edit(c.req.param('doc'), edits, body.why))
})
app.put('/d/:doc', async (c) => {
  const text = await c.req.text()
  if (!text.trim()) throw new Refused(400, 'The body was empty. Send the whole document as Markdown.')
  return told(c, await c.get('desk').replace(c.req.param('doc'), text, c.req.query('why'), c.req.query('version')))
})
app.post('/d/:doc/arrow', async (c) => {
  const body = await c.req.json().catch(() => null) as any
  const asks = Array.isArray(body) ? body : [body]
  if (!asks.every((a) => typeof a?.from === 'string' && typeof a?.to === 'string')) throw new Refused(400, 'Send JSON like {"from":"exact words","to":"home@62,18","label":"Tap here"}.')
  return told(c, await c.get('desk').point(c.req.param('doc'), asks))
})
app.post('/d/:doc/note/:id?', async (c) => {
  const body = await c.req.json().catch(() => ({})) as any
  const id = c.req.param('id')
  if (!id && !body.text) throw new Refused(400, 'Send JSON like {"quote":"exact words","text":"your note"}.')
  return told(c, id ? await c.get('desk').answer(c.req.param('doc'), id, body) : await c.get('desk').note(c.req.param('doc'), body))
})

// ——— files ———
app.post('/f', async (c) => {
  const type = c.req.header('content-type') ?? ''
  const desk = c.get('desk')
  if (type.includes('application/json')) return c.json(await desk.fetchFile(((await c.req.json()) as any).url))
  if (type.includes('multipart/form-data')) {
    const file = [...(await c.req.formData()).values()].find((v): v is any => typeof v !== 'string') as File | undefined
    if (!file) throw new Refused(400, 'No file came with that. Try: curl -F file=@picture.png …')
    return c.json(await desk.keep(await file.arrayBuffer(), file.name || 'file', file.type))
  }
  return c.json(await desk.keep(await c.req.arrayBuffer(), c.req.query('name') ?? 'file', type))
})
app.get('/f/:name', async (c) => {
  const lines = flag(c, 'grid')
  const res = await c.get('desk').look(c.req.param('name'), lines)
  const out = new Response(res.body, res)
  const type = out.headers.get('content-type') ?? ''
  out.headers.set('Cache-Control', 'private, max-age=31536000, immutable')
  out.headers.set('Content-Security-Policy', "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:; media-src 'self'")
  if (!/^(image|video|audio)\/|^application\/pdf/.test(type)) out.headers.set('Content-Disposition', 'attachment')
  if (type === 'application/pdf') out.headers.delete('Content-Security-Policy')
  // Films need to be read in parts.
  const range = /^bytes=(\d+)-(\d*)$/.exec(c.req.header('range') ?? '')
  if (range && /^(video|audio)\//.test(type)) {
    const all = await out.arrayBuffer()
    const [from, to] = [Number(range[1]), Math.min(range[2] ? Number(range[2]) : all.byteLength - 1, all.byteLength - 1)]
    const h = new Headers(out.headers)
    h.set('Content-Range', `bytes ${from}-${to}/${all.byteLength}`)
    return new Response(all.slice(from, to + 1), { status: 206, headers: h })
  }
  if (/^(video|audio)\//.test(type)) out.headers.set('Accept-Ranges', 'bytes')
  return out
})

// ——— tasks ———
const listOf = <T extends string>(c: C, k: string, known: readonly T[]): T[] | undefined => {
  const v = c.req.query(k)?.split(',').map((x) => x.trim()).filter(Boolean)
  const odd = v?.find((x) => !known.includes(x as T))
  if (odd) throw new Refused(400, `There is no ${k} "${odd}". There are: ${known.join(', ')}.`)
  return v as T[] | undefined
}
/** ?status=todo,in_progress&assignee=me&label=bug&priority=urgent,high&parent=none&doc=ID&agent&q=words&trashed */
function filterOf(c: C): TaskFilter {
  const q = (k: string) => c.req.query(k) || undefined
  return {
    status: listOf<TaskStatus>(c, 'status', TASK_STATUSES), priority: listOf<Priority>(c, 'priority', PRIORITIES),
    assignee: q('assignee'), label: q('label'), parent: q('parent'), doc: q('doc'), q: q('q'),
    agent: c.req.query('agent') === undefined ? undefined : c.req.query('agent') !== 'false', trashed: flag(c, 'trashed'),
  }
}
const askOf = async (c: C) => {
  const b: any = await c.req.json().catch(() => null)
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw new Refused(400, 'Send JSON like {"title":"Write the pricing page","status":"todo","assignees":["me"]}.')
  // Words, or null where that clears them. Anything else would trip over itself further in.
  const odd = ['title', 'description', 'status', 'priority', 'due', 'doc', 'parent', 'before'].find((k) => b[k] != null && typeof b[k] !== 'string')
  if (odd) throw new Refused(400, `"${odd}" is words, like "T-12" or "2027-01-31".`)
  return b as any
}
const tasks = new Hono<App>()
tasks.get('/', async (c) => c.json(await c.get('desk').tasks(filterOf(c))))
tasks.post('/', async (c) => c.json(await c.get('desk').createTask(await askOf(c)), 201))
tasks.get('/:ref', async (c) => c.json(await c.get('desk').task(c.req.param('ref'))))
tasks.patch('/:ref', async (c) => c.json(await c.get('desk').updateTask(c.req.param('ref'), await askOf(c))))
tasks.post('/:ref/move', async (c) => {
  const b = await askOf(c)
  if (typeof b.status !== 'string') throw new Refused(400, 'Send JSON like {"status":"in_progress","before":"T-12"}. Leave out "before" for the bottom of the column.')
  return c.json(await c.get('desk').moveTask(c.req.param('ref'), b.status, b.before ?? null))
})
tasks.delete('/:ref', async (c) => c.json(await c.get('desk').deleteTask(c.req.param('ref'))))

// ——— for the app ———
const api = new Hono<App>()
api.route('/tasks', tasks)
api.post('/docs', async (c) => {
  const b = await c.req.json() as any
  if (b.markdown) return c.json({ id: (await c.get('desk').create(b.markdown, b.parent)).id })
  return c.json(await (await c.get('desk').shelf()).create({ title: b.title, parent: b.parent, by: c.get('desk').who.name }))
})
api.post('/docs/:id/copy', async (c) => {
  const desk = c.get('desk')
  const from = await desk.find(c.req.param('id'))
  const { text } = await (await desk.page(from.id)).markdown() as any
  return c.json({ id: (await desk.create(text.replace(/^# (.*)$/m, '# $1 (copy)'), from.parent ?? undefined)).id })
})
api.post('/docs/:id/move', async (c) => { const b = await c.req.json() as any; return c.json(await (await c.get('desk').shelf()).move(c.req.param('id'), b.parent ?? null, b.before ?? null)) })
api.post('/docs/:id/trash', async (c) => { await (await c.get('desk').shelf()).trash(c.req.param('id'), ((await c.req.json()) as any).on); return c.json(true) })
api.delete('/docs/:id', async (c) => {
  const desk = c.get('desk')
  for (const id of await (await desk.shelf()).forget(c.req.param('id'))) await (await desk.page(id)).wipe()
  return c.json(true)
})
api.get('/docs/:id/links', async (c) => c.json(await (await c.get('desk').shelf()).backlinks(c.req.param('id'))))
const pageOf = async (c: C) => c.get('desk').page((await c.get('desk').find(c.req.param('id')!)).id)
api.get('/docs/:id/versions', async (c) => c.json(await (await pageOf(c)).versions()))
api.get('/docs/:id/versions/:n', async (c) => c.json(await (await pageOf(c)).version(Number(c.req.param('n'))) as any))
api.post('/docs/:id/versions/:n/restore', async (c) => c.json(await (await pageOf(c)).restore(Number(c.req.param('n')), c.get('desk').who)))
api.post('/docs/:id/takeback', async (c) => c.json(await (await pageOf(c)).takeBack(c.get('desk').who)))
api.get('/search', async (c) => c.json(await (await c.get('desk').shelf()).search(c.req.query('q') ?? '')))
api.get('/open', async (c) => c.json(await (await c.get('desk').shelf()).open()))
app.route('/api', api)

// ——— the app itself ———
async function html(c: C, ref?: string): Promise<Response> {
  const desk = c.get('desk')
  await remember(c)
  let title = desk.place.name
  let readable = ''
  if (ref !== undefined) {
    try {
      const info = await desk.find(ref)
      title = info.title || 'Untitled'
      if (idFromSlug(ref) !== info.id) return c.redirect(desk.at + docPath(info.id, info.title))
      readable = await desk.read(info.id)
    } catch (e) { if (!(e instanceof Refused)) throw e }
  } else readable = await desk.index()
  return shell(c, { title, readable, boot: { ...meOf(c), docs: await desk.docs() } })
}
app.get('/', (c) => (wantsText(c.req.raw) ? c.get('desk').index().then((t) => md(c, t)) : html(c)))
app.get('/open', (c) => html(c))
app.get('/trash', (c) => html(c))
app.get('/tasks', async (c) => (wantsText(c.req.raw) ? md(c, await c.get('desk').tasksText(filterOf(c))) : html(c)))
app.get('*', (c) => c.env.ASSETS.fetch(c.req.raw))

/** The app's own files. Their names change with what is in them, so they are kept for good. One that is missing is not:
 *  right after a deploy it may only not have arrived here yet. */
async function file(request: Request, env: Env) {
  const res = await env.ASSETS.fetch(request as any)
  const out = new Response(res.body as any, res as any)
  out.headers.set('Cache-Control', res.ok || res.status === 304 ? 'public, max-age=31536000, immutable' : 'no-store')
  out.headers.set('X-Content-Type-Options', 'nosniff')
  return out
}

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext) {
    const url = new URL(request.url)
    // `npm run dev` serves the app from its sources. Online there is only /assets, which never gets here.
    if (import.meta.env.DEV && /^\/(@|src\/|node_modules\/)/.test(url.pathname)) return env.ASSETS.fetch(request as any)
    if (url.pathname.startsWith('/assets/')) return file(request, env)
    const { slug, rest } = splitPath(url.pathname)
    url.pathname = rest
    const inner = new Request(url, request)
    if (slug) inner.headers.set(SLUG, slug)
    else inner.headers.delete(SLUG)
    return app.fetch(inner, env, ctx)
  },
}

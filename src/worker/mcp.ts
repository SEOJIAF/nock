/** The same as the plain addresses, as tools. Stateless: every call stands alone. */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { z } from 'zod'
import { Refused, type Desk } from './desk'
import { PRIORITIES, TASK_STATUSES, type Task } from '../shared/types'
import { CARE, FORMAT } from './guide'

const base64 = (bytes: Uint8Array) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s) }

export async function mcp(request: Request, desk: Desk): Promise<Response> {
  const server = new McpServer({ name: 'nock', version: '1.0.0' }, {
    instructions: `The documents of ${desk.place.name}. Read one, change it with small exact edits, point at things in pictures with arrows. Tasks on the board are yours to read, make and move too. People can take back anything you change with one click.\n\n${FORMAT}\n\n${CARE}`,
  })
  const text = (t: string) => ({ content: [{ type: 'text' as const, text: t }] })
  const picture = (data: Uint8Array, mimeType: string) => ({ content: [{ type: 'image' as const, data: base64(data), mimeType }] })
  const doc = z.string().describe('The document: its id, address or exact title')
  const tool = (name: string, title: string, description: string, input: Record<string, z.ZodType>, run: (a: any) => Promise<any>, readOnly = false) =>
    server.registerTool(name, { title, description, inputSchema: input as any, annotations: { readOnlyHint: readOnly, destructiveHint: false, openWorldHint: false } }, (async (a: any) => {
      try { return await run(a) } catch (e) {
        if (!(e instanceof Refused)) console.error(e)
        return { ...text(e instanceof Refused ? e.message : 'Something went wrong here. Try once more.'), isError: true }
      }
    }) as any)
  const said = (r: { changed: number; problems: string[]; path: string }, did: string) => text([`${did} ${desk.at}${r.path}`, ...r.problems.map((p) => `Mind: ${p}`)].join('\n'))

  tool('list_documents', 'List documents', 'Every document with its status, open questions and notes.', {}, async () => text(await desk.index()), true)
  tool('search', 'Search', 'Finds documents by what they say.', { query: z.string() }, async (a) => text(await desk.search(a.query)), true)
  tool('read_document', 'Read a document', 'A document as Markdown, with the notes left for you at the end.', { doc, section: z.string().optional().describe('Only the part under this heading'), outline: z.boolean().optional().describe('Only the headings') }, async (a) => text(await desk.read(a.doc, a)), true)
  tool('edit_document', 'Edit a document', 'Replaces exact text. Each "old" must be in the document once. Best for most changes: the rest of the page stays as it is, even while people type.', { doc, edits: z.array(z.object({ old: z.string(), new: z.string(), all: z.boolean().optional() })).min(1), why: z.string().optional().describe('What you did, in a few words, for the history') }, async (a) => { const r = await desk.edit(a.doc, a.edits, a.why); return said(r, 'Changed.') })
  tool('write_document', 'Write a document', 'Makes a new document from Markdown that starts with "# Title", or replaces all of an old one when "doc" is given.', { markdown: z.string(), doc: z.string().optional().describe('Leave out to make a new one'), parent: z.string().optional().describe('Put the new one inside this document'), why: z.string().optional() }, async (a) => a.doc ? said(await desk.replace(a.doc, a.markdown, a.why), 'Replaced.') : said(await desk.create(a.markdown, a.parent), 'Made.'))
  tool('look_at_picture', 'Look at a picture', 'Shows a picture from a document with a grid from 0 to 100, to read off where an arrow should point.', { doc, picture: z.string().describe('Its name, such as home in {#home}'), grid: z.boolean().optional().describe('False for the bare picture') }, async (a) => { const res = await desk.look(await desk.pictureIn(a.doc, a.picture), a.grid !== false); return picture(new Uint8Array(await res.arrayBuffer()), res.headers.get('content-type') ?? 'image/png') }, true)
  tool('draw_arrows', 'Draw arrows', 'Joins words to spots in pictures, charts or diagrams, or two spots. An end is a spot (home@62,18 · home@10,20,30,15 · sales@Mar · home) or the exact words in the text. The arrow points at "to".', {
    doc, arrows: z.array(z.object({ from: z.string(), to: z.string(), label: z.string().optional().describe('1 to 4 words'), color: z.enum(['red', 'orange', 'green', 'blue', 'violet', 'gray']).optional(), shape: z.enum(['line', 'curve', 'straight']).optional(), nth: z.number().optional().describe('Which one, when the words are there several times') })).min(1),
  }, async (a) => said(await desk.point(a.doc, a.arrows), `Drew ${a.arrows.length}. Look with see_page.`))
  tool('see_page', 'See the page', 'A photograph of the document as people see it, arrows and charts included. Takes a few seconds, so once at the end is enough.', { doc }, async (a) => picture(await desk.shot(a.doc), 'image/png'), true)
  tool('add_file', 'Add a file', `Keeps a picture or file from the web and answers with the Markdown for it. For a file on this computer run: curl -F file=@PATH "${desk.origin}/f?key=${desk.key}"`, { url: z.string() }, async (a) => { const f = await desk.fetchFile(a.url); return text(`${f.markdown}\n${f.w ? `${f.w} × ${f.h}` : `${f.size} bytes`}`) })
  tool('note', 'Leave or finish a note', 'Finishes or answers a note (give its id), or leaves a new one for the team on some words.', { doc, id: z.string().optional(), done: z.boolean().optional(), reply: z.string().optional(), quote: z.string().optional().describe('Exact words to leave a new note on'), text: z.string().optional() }, async (a) => a.id ? said(await desk.answer(a.doc, a.id, a), 'Noted.') : said(await desk.note(a.doc, { quote: a.quote, text: a.text ?? a.reply ?? '' }), 'Left a note.'))

  // ——— tasks ———
  const status = z.enum(TASK_STATUSES as [string, ...string[]])
  const priority = z.enum(PRIORITIES as [string, ...string[]])
  const fields = {
    title: z.string().optional(),
    description: z.string().optional(),
    status: status.optional(),
    priority: priority.optional(),
    assignees: z.array(z.string()).optional().describe('People by name, or "me" for whoever you work for. Replaces who was on it; [] for nobody'),
    agent: z.boolean().optional().describe('True when an agent should pick it up'),
    labels: z.array(z.string()).optional().describe('Replaces the labels'),
    due: z.string().nullable().optional().describe('A day like 2027-01-31, or null for none'),
    doc: z.string().nullable().optional().describe('A document it belongs to: id, address or exact title'),
    parent: z.string().nullable().optional().describe('Makes it a subtask of this task, like T-12'),
  }
  const saidTask = (t: Task, did: string) => text(`${did} ${t.ref} · ${t.title} · ${t.status}${t.priority !== 'none' ? ` · ${t.priority}` : ''}${t.due ? ` · due ${t.due}` : ''}\n${desk.at}/tasks`)
  tool('list_tasks', 'List tasks', 'The board, column by column, with who does what. Filter to find yours.', {
    status: z.array(status).optional(), assignee: z.string().optional().describe('A name, "me", or "none"'), label: z.string().optional(), priority: z.array(priority).optional(),
    agent: z.boolean().optional().describe('Only tasks meant for an agent'), q: z.string().optional().describe('Words in the title, or T-12'), parent: z.string().optional().describe('Subtasks of this task, or "none" for top-level ones'),
  }, async (a) => text(await desk.tasksText(a)), true)
  tool('create_task', 'Make a task', 'Adds a task to the board. It lands at the bottom of its column, "todo" unless said.', { ...fields, title: z.string() }, async (a) => saidTask(await desk.createTask(a), 'Made'))
  tool('update_task', 'Change a task', 'Changes only what you give: status, people, priority, due day, labels and the rest. Moving it to "done" finishes it.', { task: z.string().describe('Like T-12'), ...fields, before: z.string().optional().describe('With status: put it right above this task in the column') }, async (a) => {
    const { task, before, ...ask } = a
    const moved = before && ask.status ? await desk.moveTask(task, ask.status, before) : null
    if (moved) delete ask.status
    return saidTask(Object.keys(ask).length || !moved ? await desk.updateTask(task, ask) : moved, 'Changed')
  })

  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
  await server.connect(transport)
  return transport.handleRequest(request)
}

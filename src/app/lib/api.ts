import type { DocData, Member, Task, TaskAsk, TaskStatus, Version } from '@shared/types'
import type { Found, OpenItem } from '../../worker/workspace'
import type { Invite, Listed, Role, Site } from '../../worker/accounts'
import { home } from './shelf'

async function call<T>(path: string, method = 'GET', body?: unknown, base = home): Promise<T> {
  const res = await fetch(`${base}/api${path}`, { method, ...(body !== undefined && { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }) })
  if (res.status === 401) { location.reload(); throw new Error('Signed out') }
  if (!res.ok) throw new Error((await res.text()).trim() || 'That didn’t work. Try again.')
  return res.json()
}

export const api = {
  create: (d: { title?: string; parent?: string | null; markdown?: string }) => call<{ id: string }>('/docs', 'POST', d),
  copy: (id: string) => call<{ id: string }>(`/docs/${id}/copy`, 'POST', {}),
  move: (id: string, parent: string | null, before: string | null) => call<boolean>(`/docs/${id}/move`, 'POST', { parent, before }),
  trash: (id: string, on: boolean) => call(`/docs/${id}/trash`, 'POST', { on }),
  forget: (id: string) => call(`/docs/${id}`, 'DELETE'),
  links: (id: string) => call<{ id: string; title: string }[]>(`/docs/${id}/links`),
  versions: (id: string) => call<Version[]>(`/docs/${id}/versions`),
  version: (id: string, n: number) => call<DocData>(`/docs/${id}/versions/${n}`),
  restore: (id: string, n: number) => call<boolean>(`/docs/${id}/versions/${n}/restore`, 'POST', {}),
  takeBack: (id: string) => call<boolean>(`/docs/${id}/takeback`, 'POST', {}),
  search: (q: string) => call<Found[]>(`/search?q=${encodeURIComponent(q)}`),
  open: () => call<OpenItem[]>('/open'),
  // ——— tasks ———
  task: (id: string) => call<Task>(`/tasks/${id}`),
  members: () => call<Member[]>('/members'),
  trashedTasks: () => call<Task[]>('/tasks?trashed'),
  createTask: (t: TaskAsk) => call<Task>('/tasks', 'POST', t),
  updateTask: (id: string, t: TaskAsk) => call<Task>(`/tasks/${id}`, 'PATCH', t),
  moveTask: (id: string, status: TaskStatus, before: string | null) => call<Task>(`/tasks/${id}/move`, 'POST', { status, before }),
  forgetTask: (id: string) => call(`/tasks/${id}`, 'DELETE'),
  // ——— me, here ———
  myName: (name: string) => call('/me/name', 'POST', { name }),
  password: (old: string, next: string) => call('/me/password', 'POST', { old, next }),
  newKey: () => call<string>('/me/agent-key', 'POST', {}),
  leaveCompany: () => call('/me/leave', 'POST', {}).then(() => location.assign('/')),
  signOut: () => fetch('/leave', { method: 'POST' }).then(() => location.assign('/')),
  // ——— this company ———
  rename: (name: string) => call('/company/name', 'POST', { name }),
  close: (name: string) => call('/company/close', 'POST', { name }).then(() => location.assign('/')),
  // ——— the whole site ———
  site: () => call<Site>('/site/people'),
  /** Starts a company and makes an invite for each email. Answers with its address. */
  found: (name: string, emails: string[]) => call<string>('/site/company', 'POST', { name, emails }),
  /** Answers with the link to send, like the next one. */
  inviteAccount: (email: string) => call<string>('/site/invite', 'POST', { email }),
  uninviteAccount: (code: string) => call(`/site/invite/${code}`, 'DELETE'),
  passwordLink: (id: string) => call<string>(`/site/people/${id}/link`, 'POST', {}),
  removeAccount: (id: string) => call(`/site/people/${id}`, 'DELETE'),
}

/** The people of one company: the one that is open, or from the admin's panel any the admin runs. */
export const team = (slug: string) => {
  const at = `/${slug}`
  return {
    list: () => call<{ people: Listed[]; invites: Invite[] }>('/people', 'GET', undefined, at),
    /** Answers with the link to send. */
    invite: (email: string) => call<string>('/people/invite', 'POST', { email }, at),
    uninvite: (code: string) => call(`/people/invite/${code}`, 'DELETE', undefined, at),
    setRole: (id: string, role: Role) => call(`/people/${id}/role`, 'POST', { role }, at),
    remove: (id: string) => call(`/people/${id}`, 'DELETE', undefined, at),
  }
}

export interface Kept { name: string; path: string; type: string; size: number; w: number | null; h: number | null; original: string }

/** Big photographs are made smaller first: nobody needs 12 megapixels in a document. */
async function lighter(file: File): Promise<{ data: Blob; name: string }> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size < 1_500_000) return { data: file, name: file.name }
  try {
    const bmp = await createImageBitmap(file)
    const k = Math.min(1, 2800 / Math.max(bmp.width, bmp.height))
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) })
    canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
    const out = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/webp', 0.9))
    if (out && out.type === 'image/webp' && out.size < file.size) return { data: out, name: file.name.replace(/\.\w+$/, '') + '.webp' }
  } catch { /* keep the original */ }
  return { data: file, name: file.name }
}
export async function upload(file: File): Promise<Kept> {
  const { data, name } = await lighter(file)
  const form = new FormData()
  form.append('file', data, name || 'picture.png')
  const res = await fetch(`${home}/f`, { method: 'POST', body: form })
  if (!res.ok) throw new Error((await res.text()).trim() || 'The file didn’t get through. Try again.')
  return res.json()
}

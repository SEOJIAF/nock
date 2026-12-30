import { toast } from 'sonner'
import { store } from './store'

/** The windows of the app that can be opened from anywhere. */
export type Panel = null | 'search' | 'settings' | 'connect' | 'people' | 'accounts'
export const panel = store<Panel>(null)
export const drawer = store(false)
export const mac = /Mac|iP(hone|ad)/.test(navigator.platform)
export const ctrl = mac ? '⌘' : 'Ctrl+'

export const sorry = (e: unknown) => { toast.error(e instanceof Error ? e.message : 'That didn’t work. Try again.') }
export async function copy(text: string, said = 'Copied') {
  try { await navigator.clipboard.writeText(text) } catch {
    const t = Object.assign(document.createElement('textarea'), { value: text, style: 'position:fixed;opacity:0' })
    document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove()
  }
  toast.success(said)
}
export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

import { store } from './store'

export type Look = 'light' | 'dark' | 'system'
const saved = localStorage.getItem('nock:look')
export const look = store<Look>(saved === 'light' || saved === 'dark' ? saved : 'system')
const system = matchMedia('(prefers-color-scheme: dark)')
/** Goes up when colors change, for drawings that can't follow a CSS variable. */
export const tone = store(document.documentElement.classList.contains('dark') ? 'dark' : 'light')
const apply = () => {
  const dark = look.get() === 'dark' || (look.get() === 'system' && system.matches)
  document.documentElement.classList.toggle('dark', dark)
  tone.set(dark ? 'dark' : 'light')
}
look.on(() => { look.get() === 'system' ? localStorage.removeItem('nock:look') : localStorage.setItem('nock:look', look.get()); apply() })
system.addEventListener('change', apply)
/** Back to the chosen colors after something borrowed the page. */
export const asSaved = apply

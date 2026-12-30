import { getShelf, useShelf } from './shelf'

/** The name on what this person writes. It comes from their account. */
export const me = () => getShelf().me.name
export const useMe = () => useShelf().me.name

const TINTS = ['#c2410c', '#0f766e', '#1d4ed8', '#a21caf', '#4d7c0f', '#be123c', '#6d28d9', '#0369a1']
export const tint = (who: string) => TINTS[[...who].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % TINTS.length]
export const initials = (who: string) => who.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?'

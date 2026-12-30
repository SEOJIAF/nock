import { customAlphabet } from 'nanoid'

const letters = 'abcdefghijkmnpqrstuvwxyz23456789'
/** Short ids that are easy to read back: no l, o, 0 or 1. */
export const shortId = customAlphabet(letters, 5)
export const docId = customAlphabet(letters, 8)

export const slugify = (text: string, max = 48) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max).replace(/-+$/, '')

/** /d/pricing-plan-x7k2m9pq: the words can change, the last part is what counts. */
export const docPath = (id: string, title: string) => `/d/${[slugify(title), id].filter(Boolean).join('-')}`
export const idFromSlug = (slug: string) => slug.replace(/\.(md|png|json)$/, '').split('-').pop() ?? ''

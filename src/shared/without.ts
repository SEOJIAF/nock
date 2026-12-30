import { applyPatch, createPatch } from 'diff'

/** One word or gap on each line, so that a patch can tell apart two changes within one sentence. */
const spread = (t: string) => (t.match(/\s+|[^\s]+/g) ?? []).map((w) => JSON.stringify(w)).join('\n') + '\n'
const gather = (t: string) => t.trimEnd().split('\n').filter(Boolean).map((l) => JSON.parse(l) as string).join('')

/** The present text without the change that led from `before` to `after`, or null when they can't be told apart. */
export function without(now: string, after: string, before: string): string | null {
  const lines = applyPatch(now, createPatch('d', after, before), { fuzzFactor: 0 })
  if (lines !== false) return lines
  const words = applyPatch(spread(now), createPatch('d', spread(after), spread(before), undefined, undefined, { context: 3 }), { fuzzFactor: 2 })
  return words === false ? null : gather(words)
}

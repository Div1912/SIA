import { useEffect, useMemo, useState } from 'react'
import type { ForecastFile } from './data/types'
import { outcome } from './plan/session'
import { EMPTY, planIn, step, understand, type State } from './talk'
import type { Action } from './words/read'

const KEY = 'plans-v1'
const MOST = 20
export interface Saved { id: string; at: number; s: State }
interface Book { open: string; plans: Saved[] }

const blank = (): Saved => ({ id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, at: Date.now(), s: EMPTY })
const fresh = (): Book => {
  const p = blank()
  return { open: p.id, plans: [p] }
}

function restore(): Book {
  try {
    const b = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Book | null
    return b?.plans?.every((p) => p.s?.now && Array.isArray(p.s.past)) && b.plans.some((p) => p.id === b.open) ? b : fresh()
  } catch {
    return fresh()
  }
}

/** What a saved plan is called: the manager's own first words. */
export const titleOf = (s: State) => s.now.goal?.text || s.turns[0]?.you || 'New plan'

/** Everything said and decided, kept in this browser so a refresh loses nothing. */
export function useTalk(file: ForecastFile) {
  const [book, set] = useState<Book>(restore)
  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(book)) } catch { /* private window: it still works until the tab closes */ }
  }, [book])
  const s = book.plans.find((p) => p.id === book.open)!.s
  const result = useMemo(() => outcome(s.now, file), [s.now, file])
  const before = useMemo(() => (s.past.length ? planIn(outcome(s.past.at(-1)!, file)) : null), [s.past, file])
  const change = (to: (s: State) => State) => set((b) => ({ ...b, plans: b.plans.map((p) => (p.id === b.open ? { ...p, at: Date.now(), s: to(p.s) } : p)) }))

  return {
    id: book.open,
    title: titleOf(s),
    saved: book.plans.filter((p) => p.s.turns.length).sort((a, b) => b.at - a.at),
    choices: s.now,
    result,
    before,
    turns: s.turns,
    why: s.why,
    canUndo: !!before,
    send: (text: string) => change((old) => step(old, text, understand(text, old, file), file)),
    press: (label: string, actions: Action[]) => change((old) => step(old, label, actions, file)),
    closeWhy: () => change((o) => ({ ...o, why: null })),
    start: () => set((b) => {
      const p = blank()
      return { open: p.id, plans: [p, ...b.plans.filter((x) => x.s.turns.length)].slice(0, MOST) }
    }),
    openPlan: (id: string) => set((b) => ({ ...b, open: id })),
    forget: (id: string) => set((b) => {
      const plans = b.plans.filter((p) => p.id !== id)
      if (b.open !== id) return { ...b, plans }
      const p = blank()
      return { open: p.id, plans: [p, ...plans] }
    }),
  }
}
export type Talk = ReturnType<typeof useTalk>

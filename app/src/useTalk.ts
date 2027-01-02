import { useEffect, useMemo, useState } from 'react'
import type { ForecastFile } from './data/types'
import { outcome } from './plan/session'
import { questions, type Question } from './plan/question'
import { EMPTY, lost, planIn, spoken, step, understand, type State } from './talk'
import { choose, hear } from './words/model'
import type { Action } from './words/read'
import { topicName } from './words/say'

const KEY = 'plans-v2'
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

/** What a saved plan is called: the product's topic and the budget. */
export const titleOf = (s: State, file: ForecastFile) => {
  const g = s.now.goal
  const t = g?.main ? topicName(file, g.main) : 'New plan'
  return `${t.charAt(0).toUpperCase()}${t.slice(1)}${s.now.budget ? `, ${short(s.now.budget)}` : ''}`
}
const short = (n: number) => `₹${n >= 1e7 ? `${Number((n / 1e7).toFixed(2))} crore` : n >= 1e5 ? `${Number((n / 1e5).toFixed(2))} lakh` : n.toLocaleString('en-IN')}`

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

  const plan = result.kind === 'plan' ? result.plan : null

  // What the manager just said, while the language model reads it. Nothing else waits.
  const [waiting, setWaiting] = useState<{ id: string; text: string } | null>(null)
  const send = async (text: string) => {
    if (waiting?.id === book.open) return
    const actions = understand(text, s, file)
    if (!lost(actions, s, file)) return change((old) => step(old, text, actions, file))
    const id = book.open
    setWaiting({ id, text })
    const heard = await hear(text, s, file)
    setWaiting(null)
    const answer = (old: State) => {
      if (!heard || (!heard.actions.length && !heard.reply)) return step(old, text, actions, file)
      if (!heard.actions.length) return spoken(old, text, heard.reply!)
      // The model names the goal. Money is always read from the manager's own words by our code.
      return step(old, text, [...heard.actions, ...actions.filter((a) => a.do === 'set_budget')], file)
    }
    set((b) => ({ ...b, plans: b.plans.map((p) => (p.id === id ? { ...p, at: Date.now(), s: answer(p.s) } : p)) }))
  }

  // One question, once, straight after the first plan, and only if an answer would change it.
  const first = !!plan && s.firstAt === s.turns.length && !s.now.approved && !s.why
  const open = useMemo(() => (first ? questions(s.now, plan, file) : []), [first, s.now, plan, file])
  useEffect(() => {
    if (!first || s.ask !== undefined) return
    const id = book.open
    let on = true
    void choose(s, file).then((ask) => on && set((b) => ({ ...b, plans: b.plans.map((p) => (p.id === id && p.s.ask === undefined ? { ...p, s: { ...p.s, ask } } : p)) })))
    return () => { on = false }
  }, [first, s, file, book.open])
  const question: Question | null = (first && open.find((q) => q.id === s.ask)) || null

  return {
    question,
    /** True when every answer we could ask for gives the same plan. */
    nothingToAsk: first && !open.length,
    waiting: waiting?.id === book.open ? waiting.text : null,
    opened: !!s.opened,
    openEnvelope: () => change((o) => ({ ...o, opened: true })),
    id: book.open,
    saved: book.plans.filter((p) => p.s.now.goal?.topics.length && p.s.now.budget).sort((a, b) => b.at - a.at),
    choices: s.now,
    result,
    before,
    turns: s.turns,
    why: s.why,
    canUndo: !!before,
    send,
    press: (label: string, actions: Action[]) => change((old) => step(old, label, actions, file)),
    /** One price typed into its box. Null takes it back. */
    setPrice: (code: string, rupees: number | null) => change((o) => {
      const { [code]: _, ...rest } = o.now.prices
      return { ...o, now: { ...o.now, prices: rupees ? { ...rest, [code]: rupees } : rest } }
    }),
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

import { useEffect, useMemo, useState } from 'react'
import type { ForecastFile } from './data/types'
import { act, outcome, START, whyNot, type Choices, type Note, type Outcome } from './plan/session'
import { read, type Action } from './words/read'
import { list, reply, whyNotText } from './words/say'

export interface Turn { you: string; us: string }
interface State { past: Choices[]; now: Choices; turns: Turn[]; why: string | null }
const KEY = 'plan-v1'
const EMPTY: State = { past: [], now: START, turns: [], why: null }

function restore(): State {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as State | null
    return s?.now && Array.isArray(s.past) ? s : EMPTY
  } catch {
    return EMPTY
  }
}

const planIn = (o: Outcome) => (o.kind === 'plan' ? o.plan : null)

/** Everything said and decided, kept in this browser so a refresh loses nothing. */
export function useTalk(file: ForecastFile) {
  const [s, set] = useState<State>(restore)
  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(s)) } catch { /* private window: it still works until the tab closes */ }
  }, [s])
  const result = useMemo(() => outcome(s.now, file), [s.now, file])
  const before = useMemo(() => (s.past.length ? outcome(s.past.at(-1)!, file) : null), [s.past, file])

  function run(you: string, actions: Action[]) {
    set((old) => {
      const was = planIn(outcome(old.now, file))
      const turn = (us: string): Turn[] => [...old.turns, { you, us }].slice(-30)

      if (actions.some((a) => a.do === 'undo')) {
        const back = old.past.at(-1)
        if (!back) return { ...old, turns: turn(reply([{ say: 'undo_empty' }], old.now, was, was, file)) }
        return { past: old.past.slice(0, -1), now: back, why: null, turns: turn('Undone. This is the plan from before.') }
      }

      // A later message may bring only the budget, or only the goal.
      const useful = actions.filter((a) => !(a.do === 'set_goal' && !a.goal.topics.length && old.now.goal?.topics.length))
      const { next, notes } = act(old.now, useful, file)
      const after = outcome(next, file)
      const now = planIn(after)
      const question = lastAsked(notes)
      const changed = JSON.stringify({ ...next, last: null, asked: null }) !== JSON.stringify({ ...old.now, last: null, asked: null })
      const say = [reply(notes, next, was, now, file), after.kind === 'none' && !question ? missing(after, next, file) : ''].filter(Boolean).join(' ')
      const why = notes.find((n) => n.say === 'why_not') as { say: 'why_not'; code: string } | undefined
      const w = why && now ? whyNot(why.code, next, file, now) : null
      return {
        past: changed ? [...old.past, old.now].slice(-40) : old.past,
        now: next,
        why: why && now ? why.code : changed ? null : old.why,
        turns: turn([say, w ? whyNotText(w, file, next) : ''].filter(Boolean).join(' ')),
      }
    })
  }

  return {
    choices: s.now,
    result,
    before: before ? planIn(before) : null,
    turns: s.turns,
    why: s.why,
    canUndo: s.past.length > 0,
    send: (text: string) => {
      const p = planIn(result)
      run(text, read(text, {
        known: (t) => file.topics.some((x) => x.id === t),
        hasPlan: !!p,
        plan: p?.rows.map((r) => r.creator.code) ?? [],
        last: s.now.last,
        asked: s.now.asked,
      }))
    },
    press: (label: string, actions: Action[]) => run(label, actions),
    closeWhy: () => set((o) => ({ ...o, why: null })),
    restart: () => set(EMPTY),
  }
}
export type Talk = ReturnType<typeof useTalk>

const lastAsked = (n: Note[]) => n.some((x) => x.say === 'ask_quote' || x.say === 'ask_videos')

/** What is stopping a plan, in one sentence, with the way out. */
function missing(o: Extract<Outcome, { kind: 'none' }>, c: Choices, file: ForecastFile): string {
  const some = list(file.topics.filter((t) => !['fairness', 'betting'].includes(t.id)).slice(0, 7).map((t) => t.name), 'or')
  switch (o.why) {
    case 'goal': return 'What are you launching, and who is it for?'
    case 'data':
      return c.goal?.topics.length
        ? 'Too few creators in my data fit this. Try loosening what to avoid, or a wider goal.'
        : `I could not tell what you are launching, or I have no creators for it. I can plan for things like ${some}. What is the product?`
    case 'budget': return 'What is the budget? I need it to plan.'
    case 'small': return o.need ? `That budget is too small for a plan of at least 4 creators. The smallest that works is ₹${o.need.toLocaleString('en-IN')}.` : 'No plan fits these choices.'
    case 'rules': return `${o.say} Drop one of them, or raise the budget.`
  }
}

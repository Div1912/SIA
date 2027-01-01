import { useEffect, useMemo, useState } from 'react'
import type { ForecastFile } from './data/types'
import { outcome } from './plan/session'
import { EMPTY, planIn, step, understand, type State } from './talk'
import type { Action } from './words/read'

const KEY = 'plan-v3'

function restore(): State {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as State | null
    return s?.now && Array.isArray(s.past) ? s : EMPTY
  } catch {
    return EMPTY
  }
}

/** Everything said and decided, kept in this browser so a refresh loses nothing. */
export function useTalk(file: ForecastFile) {
  const [s, set] = useState<State>(restore)
  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(s)) } catch { /* private window: it still works until the tab closes */ }
  }, [s])
  const result = useMemo(() => outcome(s.now, file), [s.now, file])
  const before = useMemo(() => (s.past.length ? planIn(outcome(s.past.at(-1)!, file)) : null), [s.past, file])

  return {
    choices: s.now,
    result,
    before,
    turns: s.turns,
    why: s.why,
    canUndo: !!before,
    send: (text: string) => set((old) => step(old, text, understand(text, old, file), file)),
    press: (label: string, actions: Action[]) => set((old) => step(old, label, actions, file)),
    closeWhy: () => set((o) => ({ ...o, why: null })),
    restart: () => set(EMPTY),
  }
}
export type Talk = ReturnType<typeof useTalk>

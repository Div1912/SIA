// "Pay up to": the highest price per video at which the best plan with her is still
// at least as good as the best plan without her.
import { peak, stepFor, table, type Candidate, type Rules } from './solve'

export interface Limit {
  /** Exact, in rupees per video. */
  exact: number
  /** What the screen shows and what decides the verdict. */
  shown: number
  /** True when there is no plan without her. */
  needed: boolean
  /** True when money was plentiful and the going price set the limit instead of the plan. */
  capped?: boolean
  /** True when the limit is the most one creator may get from the budget. */
  atShare?: boolean
}

/** ₹500 under ₹20,000, ₹1,000 under ₹1 lakh, ₹5,000 above. Always down. */
export function roundDown(p: number): number {
  const s = p < 20_000 ? 500 : p < 100_000 ? 1_000 : 5_000
  return Math.floor(p / s + 1e-9) * s
}

export function limit(code: string, videos: number, cands: Candidate[], rules: Rules, value?: number): Limit {
  const her = cands.find((c) => c.code === code)
  const { budget, min, most, share } = rules
  const step = stepFor(budget)
  const cap = share * budget
  const none: Limit = { exact: 0, shown: 0, needed: false }
  if (!her || videos > her.max) return none
  const v = (value ?? her.value) * videos

  const others = cands.filter((c) => c.code !== code)
  const locked = others.filter((c) => c.locked)
  const t = table(others.filter((c) => !c.locked), budget, step, cap, most)

  // Every way to place the kept creators: money used and views brought.
  let ways: [number, number][] = [[0, 0]]
  for (const c of locked) {
    const next: [number, number][] = []
    for (const [s, x] of ways) for (let n = c.only ?? 1; n <= (c.only ?? c.max); n++) if (n * c.price <= cap + 1e-6 || c.over) next.push([s + Math.ceil((n * c.price) / step), x + n * c.value])
    ways = next
  }
  const bestFor = (left: number, seats: number) => {
    let top = -Infinity
    for (const [s, x] of ways) {
      const p = peak(t, min - seats - locked.length, most - seats - locked.length, left - s)
      if (p.k >= 0) top = Math.max(top, x + p.value)
    }
    return top
  }

  const without = bestFor(t.size, 0)
  const capSteps = Math.min(Math.floor(cap / step + 1e-9), t.size)
  const good = (w: number) => bestFor(t.size - w, 1) + v >= without - 1e-9 && bestFor(t.size - w, 1) > -Infinity
  if (!good(0)) return none
  let lo = 0
  let hi = capSteps
  const atShare = good(hi)
  if (atShare) lo = hi
  else
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (good(mid)) lo = mid
      else hi = mid
    }
  const exact = (lo * step) / videos
  return { exact, shown: roundDown(exact), needed: without === -Infinity, ...(atShare ? { atShare } : {}) }
}

export type Verdict = 'pay' | 'bargain' | 'leave'
export const LEAVE_AT = 1.5

export function verdict(perVideo: number, shown: number): Verdict {
  if (shown > 0 && perVideo <= shown) return 'pay'
  return shown > 0 && perVideo <= shown * LEAVE_AT ? 'bargain' : 'leave'
}

/** Never more than twice what others here charge for the same views, or 2.5 times her own starting price, however much money is left. */
export const CEILING = 2
export const OVER_START = 2.5

export function capAt(l: Limit, going: number, start: number): Limit {
  const top = Math.max(start, Math.min(going * CEILING, start * OVER_START))
  return l.exact <= top ? l : { ...l, exact: top, shown: roundDown(top), capped: true, atShare: false }
}

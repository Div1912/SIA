// The planner. Exact, not greedy: a table over money and number of creators.
// Same input always gives the same plan.

export interface Candidate {
  code: string
  /** Likely views of one video. */
  value: number
  /** Price of one video in rupees. */
  price: number
  /** Most videos allowed. */
  max: number
  /** Set when a quote or the manager fixed the number of videos. */
  only?: number
  /** The manager insisted. She is in, whatever the sum says. */
  locked?: boolean
  /** The manager confirmed going past the share limit for her. */
  over?: boolean
}

export interface Rules {
  budget: number
  min: number
  most: number
  /** Largest share of the budget for one creator. */
  share: number
}

export interface Pick {
  code: string
  videos: number
  cost: number
}

export type Result = { ok: true; picks: Pick[]; value: number; cost: number } | { ok: false; why: string }

export const RULES: Omit<Rules, 'budget'> = { min: 4, most: 8, share: 0.35 }

/** Money is counted in steps of ₹500, and in bigger steps for very large budgets. */
export const stepFor = (budget: number) => 500 * Math.max(1, Math.ceil(budget / 2_000_000))

export interface Table {
  step: number
  size: number
  /** best[k][b] is the most views from exactly k creators for at most b steps of money. */
  best: Float64Array[]
  /** took[i][k][b] is how many videos creator i got there. */
  took: Uint8Array[][]
  list: Candidate[]
}

const NONE = -1e15

/** Fills the table for unlocked creators. */
export function table(list: Candidate[], budget: number, step: number, cap: number, most: number): Table {
  const size = Math.max(0, Math.floor(budget / step))
  const best = Array.from({ length: most + 1 }, (_, k) => new Float64Array(size + 1).fill(k ? NONE : 0))
  const took: Uint8Array[][] = []
  for (const c of list) {
    const row = Array.from({ length: most + 1 }, () => new Uint8Array(size + 1))
    took.push(row)
    const options: [number, number, number][] = []
    for (let n = c.only ?? 1; n <= (c.only ?? c.max); n++) {
      if (n <= c.max && n * c.price <= cap) options.push([n, Math.ceil((n * c.price) / step), n * c.value])
    }
    if (!options.length) continue
    for (let k = most; k >= 1; k--) {
      const from = best[k - 1]!
      const to = best[k]!
      const mark = row[k]!
      // k runs downwards, so `from` still holds the table without this creator.
      for (const [n, w, v] of options) {
        for (let b = w; b <= size; b++) {
          const x = from[b - w]! + v
          if (x > to[b]! + 1e-9) {
            to[b] = x
            mark[b] = n
          }
        }
      }
    }
  }
  return { step, size, best, took, list }
}

/** The best number of creators between min and most for b steps of money. */
export function peak(t: Table, min: number, most: number, b = t.size): { k: number; value: number } {
  let k = -1
  let value = NONE / 2
  if (b < 0) return { k, value }
  for (let i = Math.max(0, min); i <= most; i++) {
    const v = t.best[i]?.[b] ?? NONE
    if (v > value + 1e-9) {
      k = i
      value = v
    }
  }
  return { k, value }
}

function readBack(t: Table, k: number, b: number): Pick[] {
  const picks: Pick[] = []
  for (let i = t.list.length - 1; i >= 0 && k > 0; i--) {
    const n = t.took[i]![k]![b]!
    if (!n) continue
    const c = t.list[i]!
    picks.push({ code: c.code, videos: n, cost: n * c.price })
    b -= Math.ceil((n * c.price) / t.step)
    k--
  }
  return picks.reverse()
}

export function solve(cands: Candidate[], rules: Rules): Result {
  const { budget, min, most, share } = rules
  const step = stepFor(budget)
  const cap = share * budget
  const order = [...cands].sort((a, b) => Number(!!b.only) - Number(!!a.only) || (a.code < b.code ? -1 : 1))
  const locked = order.filter((c) => c.locked)
  const free = order.filter((c) => !c.locked)
  if (locked.length > most) return { ok: false, why: `You kept ${locked.length} creators. A plan holds at most ${most}.` }

  // Kept creators: the best number of videos each, tried together.
  let top: { value: number; picks: Pick[] } | null = null
  const t = table(free, budget, step, cap, most)
  const tryLocked = (i: number, spent: number, value: number, picks: Pick[]) => {
    if (spent > t.size) return
    if (i === locked.length) {
      const p = peak(t, min - locked.length, most - locked.length, t.size - spent)
      if (p.k < 0) return
      if (!top || value + p.value > top.value + 1e-9) {
        top = { value: value + p.value, picks: [...picks, ...readBack(t, p.k, t.size - spent)] }
      }
      return
    }
    const c = locked[i]!
    for (let n = c.only ?? 1; n <= (c.only ?? c.max); n++) {
      if (n * c.price > cap + 1e-6 && !c.over) continue
      tryLocked(i + 1, spent + Math.ceil((n * c.price) / step), value + n * c.value, [...picks, { code: c.code, videos: n, cost: n * c.price }])
    }
  }
  tryLocked(0, 0, 0, [])
  const found = top as { value: number; picks: Pick[] } | null
  if (found) {
    const picks = found.picks.sort((a, b) => b.cost - a.cost || (a.code < b.code ? -1 : 1))
    return { ok: true, picks, value: found.value, cost: picks.reduce((s, p) => s + p.cost, 0) }
  }

  const cheapest = [...cands].map((c) => (c.only ?? 1) * c.price).sort((a, b) => a - b)
  if (cheapest.length < min) return { ok: false, why: `Only ${cheapest.length} creators fit, and a plan needs ${min}.` }
  const kept = locked.reduce((s, c) => s + (c.only ?? 1) * c.price, 0)
  if (kept > budget) return { ok: false, why: 'The creators you kept cost more than the budget.' }
  return { ok: false, why: 'small' }
}

/** The smallest budget, in steps of ₹5,000, that gives a plan. */
export function smallest(cands: Candidate[], rules: Rules): number | null {
  let lo = 0
  let hi = 200
  const works = (x: number) => solve(cands, { ...rules, budget: x * 5000 }).ok
  if (!works(hi)) return null
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (works(mid)) hi = mid
    else lo = mid
  }
  return hi * 5000
}

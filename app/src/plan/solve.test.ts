import { describe, expect, test } from 'vitest'
import { limit, roundDown, verdict } from './limits'
import { RULES, smallest, solve, type Candidate } from './solve'

let s = 7
const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
const make = (n: number): Candidate[] =>
  Array.from({ length: n }, (_, i) => ({
    code: `C${String(i + 1).padStart(3, '0')}`,
    value: Math.round(5000 + rnd() * 200000),
    price: 500 * Math.round(4 + rnd() * 160),
    max: rnd() < 0.2 ? 1 : 3,
  }))

function brute(c: Candidate[], budget: number, min: number, most: number, share: number, must?: [string, number]) {
  let top = -1
  const go = (i: number, k: number, cost: number, v: number, seen: boolean) => {
    if (cost > budget || k > most) return
    if (i === c.length) {
      if (k >= min && (!must || seen)) top = Math.max(top, v)
      return
    }
    const x = c[i]!
    if (must?.[0] !== x.code) go(i + 1, k, cost, v, seen)
    for (let n = 1; n <= x.max; n++) {
      if (n * x.price > share * budget || (must?.[0] === x.code && must[1] !== n)) continue
      go(i + 1, k + 1, cost + n * x.price, v + n * x.value, seen || must?.[0] === x.code)
    }
  }
  go(0, 0, 0, 0, false)
  return top
}

describe('planner', () => {
  test('matches trying everything on 50 small cases', () => {
    for (let i = 0; i < 50; i++) {
      const c = make(8)
      const rules = { budget: 500 * Math.round(200 + rnd() * 700), min: 3, most: 5, share: 0.35 }
      const r = solve(c, rules)
      const b = brute(c, rules.budget, 3, 5, 0.35)
      if (b < 0) expect(r.ok).toBe(false)
      else {
        expect(r.ok).toBe(true)
        if (r.ok) {
          expect(r.value).toBeCloseTo(b, 3)
          expect(r.cost).toBeLessThanOrEqual(rules.budget)
          expect(r.picks.reduce((a, p) => a + p.videos * c.find((x) => x.code === p.code)!.value, 0)).toBeCloseTo(b, 3)
        }
      }
    }
  })

  test('keeps the rules, and keeps kept creators', () => {
    for (let i = 0; i < 20; i++) {
      const c = make(40)
      c[3]!.locked = true
      c[9]!.only = 2
      const r = solve(c, { ...RULES, budget: 1_000_000 })
      expect(r.ok).toBe(true)
      if (!r.ok) continue
      expect(r.picks.length).toBeGreaterThanOrEqual(4)
      expect(r.picks.length).toBeLessThanOrEqual(8)
      expect(r.cost).toBeLessThanOrEqual(1_000_000)
      expect(r.picks.some((p) => p.code === c[3]!.code)).toBe(true)
      for (const p of r.picks) {
        const x = c.find((y) => y.code === p.code)!
        expect(p.videos).toBeLessThanOrEqual(x.max)
        if (!x.locked) expect(p.cost).toBeLessThanOrEqual(350_000)
        if (p.code === c[9]!.code) expect(p.videos).toBe(2)
      }
    }
  })

  test('says the smallest budget that works', () => {
    const c = make(20)
    const need = smallest(c, { ...RULES, budget: 0 })!
    expect(solve(c, { ...RULES, budget: need }).ok).toBe(true)
    expect(solve(c, { ...RULES, budget: need - 5000 }).ok).toBe(false)
  })
})

describe('limit', () => {
  test('matches trying every price on small cases', () => {
    for (let i = 0; i < 25; i++) {
      const c = make(7)
      const rules = { budget: 300_000, min: 3, most: 5, share: 0.35 }
      const her = c[2]!
      const without = brute(c.filter((x) => x !== her), rules.budget, 3, 5, 0.35)
      let top = 0
      for (let p = 500; p <= 105_000; p += 500) {
        her.price = p
        const w = brute(c, rules.budget, 3, 5, 0.35, [her.code, 1])
        if (w >= 0 && w >= without) top = p
      }
      her.price = 20_000
      expect(limit(her.code, 1, c, rules).exact).toBe(top)
    }
  })

  test('her own quote never changes her own limit, and no pick is a bargain', () => {
    for (let i = 0; i < 4; i++) {
      const c = make(40).map((x) => ({ ...x, price: roundDown(x.price) }))
      const rules = { ...RULES, budget: 1_000_000 }
      const r = solve(c, rules)
      if (!r.ok) throw new Error('no plan')
      for (const p of r.picks) {
        const l = limit(p.code, p.videos, c, rules)
        const x = c.find((y) => y.code === p.code)!
        expect(l.exact).toBeGreaterThanOrEqual(x.price)
        const quoted = c.map((y) => (y.code === p.code ? { ...y, price: y.price * 3, only: p.videos } : y))
        expect(limit(p.code, p.videos, quoted, rules).exact).toBe(l.exact)
        // One step over the limit, the plan is better without her.
        const over = c.map((y) => (y.code === p.code ? { ...y, price: l.exact + 500, only: p.videos } : y))
        const again = solve(over, rules)
        if (again.ok && (l.exact + 500) * p.videos <= 350_000) expect(again.picks.some((q) => q.code === p.code)).toBe(false)
      }
    }
  })

  test('verdict and rounding', () => {
    expect(roundDown(75_999)).toBe(75_000)
    expect(roundDown(19_900)).toBe(19_500)
    expect(roundDown(123_000)).toBe(120_000)
    expect(verdict(75_000, 75_000)).toBe('pay')
    expect(verdict(75_001, 75_000)).toBe('bargain')
    expect(verdict(112_501, 75_000)).toBe('leave')
    expect(verdict(1, 0)).toBe('leave')
  })
})

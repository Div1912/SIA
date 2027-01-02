import { expect, test } from 'vitest'
import sample from '../../../forecasts/sample.json'
import type { ForecastFile } from '../data/types'
import { read, type Context } from '../words/read'
import asked from '../test-prices.json'
import { act, difference, outcome, START as NONE, whyLimit, whyNot, type Choices, type Plan } from './session'

// A manager who has typed a price for everyone.
const START: Choices = { ...NONE, prices: asked, ready: true }
const file = sample as unknown as ForecastFile
const ctx = (c: Choices, p: Plan | null): Context => ({ known: (t) => file.topics.some((x) => x.id === t), hasPlan: !!p, plan: p?.rows.map((r) => r.creator.code) ?? [], last: c.last })
const planOf = (c: Choices, f = file): Plan => {
  const o = outcome(c, f)
  if (o.kind !== 'plan') throw new Error(`no plan: ${o.why}`)
  return o.plan
}
const say = (c: Choices, t: string) => act(c, read(t, ctx(c, c.goal ? planOf(c) : null)), file).next
const sun = say(START, 'We are launching a sunscreen for college students and we have ₹10 lakh.')

test('the goal gives a plan that keeps every rule', () => {
  const p = planOf(sun)
  expect(p.rows.length).toBeGreaterThanOrEqual(4)
  expect(p.rows.length).toBeLessThanOrEqual(8)
  expect(p.spent).toBeLessThanOrEqual(1_000_000)
  expect(p.low).toBeLessThan(p.views)
  expect(p.views).toBeLessThan(p.high)
  for (const r of p.rows) {
    expect(r.limit.shown).toBeGreaterThanOrEqual(r.price)
    expect(r.creator.topics.fairness ?? 0).toBeLessThan(0.1)
    if (r.creator.audit.state !== 'clear' && r.creator.audit.oneVideo) expect(r.videos).toBe(1)
  }
  expect(planOf(sun)).toEqual(p)
})

test('the plan changes when the model changes its mind', () => {
  const p = planOf(sun)
  const top = p.rows[0]!
  const f = structuredClone(file)
  for (const x of f.creators.find((c) => c.code === top.creator.code)!.forecasts) for (const k of ['low', 'middle', 'high', 'expected', 'expectedNoTrend'] as const) x[k] /= 2
  const q = planOf(sun, f)
  const same = q.rows.find((r) => r.creator.code === top.creator.code)
  expect(same === undefined || same.limit.exact < top.limit.exact).toBe(true)
  expect(q.rows.map((r) => [r.creator.code, r.videos])).not.toEqual(p.rows.map((r) => [r.creator.code, r.videos]))
})

test('cut to six lakh, drop the biggest, keep one: all three happen, and the dropped one stays out', () => {
  const p = planOf(sun)
  const big = p.rows[0]!.creator.code
  const keep = p.rows.at(-1)!.creator.code
  const c = say(sun, `Cut to 6 lakh, drop the biggest, keep Creator ${Number(keep.slice(1))}`)
  const q = planOf(c)
  expect(q.budget).toBe(600_000)
  expect(q.spent).toBeLessThanOrEqual(600_000)
  expect(q.rows.some((r) => r.creator.code === big)).toBe(false)
  expect(q.rows.some((r) => r.creator.code === keep)).toBe(true)
  expect(planOf(say(c, 'budget 12 lakh')).rows.some((r) => r.creator.code === big)).toBe(false)
})

test('why not: her best plan is never better than ours, and the sums agree', () => {
  const p = planOf(sun)
  let asked = 0
  for (const c of file.creators) {
    const w = whyNot(c.code, sun, file, p)!
    if (w.reason !== 'cost' || !w.hers) continue
    asked++
    expect(w.hers.planViews).toBeLessThanOrEqual(w.planViews! + 1e-6)
    const swapped = planOf(act(sun, [{ do: 'add', code: c.code }], file).next)
    expect(swapped.views).toBeCloseTo(w.hers.planViews, 3)
  }
  expect(asked).toBeGreaterThan(5)
})

test('the difference between two plans rebuilds the second from the first', () => {
  const plans = [6, 7, 8, 9, 10, 12, 15].map((l) => planOf({ ...sun, budget: l * 100_000 }))
  for (const a of plans) for (const b of plans) {
    const d = difference(a, b)
    const now = new Map(a.rows.map((r) => [r.creator.code, r.videos]))
    d.left.forEach((c) => now.delete(c))
    d.joined.forEach((c) => now.set(c, b.rows.find((r) => r.creator.code === c)!.videos))
    d.videos.forEach((v) => now.set(v.code, v.after))
    expect([...now].sort()).toEqual(b.rows.map((r) => [r.creator.code, r.videos]).sort())
    expect(d.views).toBeCloseTo(b.views - a.views, 6)
  }
})

test('no data, no budget and a small budget are said, not guessed', () => {
  expect(outcome(act(START, read('insulin pump for retired farmers, 10 lakh', ctx(START, null)), file).next, file)).toMatchObject({ kind: 'none', why: 'data' })
  expect(outcome(act(START, read('sunscreen for students', ctx(START, null)), file).next, file)).toMatchObject({ kind: 'none', why: 'budget' })
  const small = outcome({ ...sun, budget: 20_000 }, file)
  expect(small).toMatchObject({ kind: 'none', why: 'small' })
  if (small.kind === 'none') expect(outcome({ ...sun, budget: small.need! }, file).kind).toBe('plan')
})

test('an approved plan does not move', () => {
  const done = act(sun, [{ do: 'approve' }], file).next
  const r = act(done, [{ do: 'set_budget', rupees: 600_000 }], file)
  expect(r.next.budget).toBe(1_000_000)
  expect(r.notes).toEqual([{ say: 'frozen' }])
})

test('a growing topic against odd numbers is found, and the money it moved is real', () => {
  const p = planOf(sun)
  if (process.env.SHOW) console.log(p.rows.map((r) => `${r.creator.code} ${r.videos}x${r.price} up to ${r.limit.shown} ${r.forecast.topic}/${r.forecast.kind} n${r.forecast.videos} ${r.creator.audit.state}${r.creator.rising.is ? ' rising' : ''}`).join('\n'), p.spent, Math.round(p.low), Math.round(p.views), Math.round(p.high), p.fits, p.loose, p.clash && { code: p.clash.creator.code, kept: p.clash.kept, moved: p.clash.moved, to: p.clash.to })
  expect(p.clash).not.toBeNull()
  expect(p.clash!.creator.audit.state).toBe('check')
  expect(p.clash!.topic.growth).toBeGreaterThanOrEqual(0.1)
  // A flag only warns: it takes no money, and the cost of dropping them is the real difference between two plans.
  expect(p.clash!.moved).toBe(0)
  const gone = planOf({ ...sun, removed: [p.clash!.creator.code] })
  expect(p.clash!.without).toBeCloseTo(Math.max(0, p.views - gone.views), 3)
})

test('a flag that earned it holds a creator to one video', () => {
  const strict = { ...file, creators: file.creators.map((c) => ({ ...c, audit: { ...c.audit, oneVideo: c.audit.state !== 'clear' } })) }
  const r = outcome(sun, strict)
  if (r.kind !== 'plan') throw new Error('no plan')
  for (const x of r.plan.rows) if (x.creator.audit.state !== 'clear') expect(x.videos).toBe(1)
})

test('a plan is worked out quickly', () => {
  outcome(sun, file)
  const t = performance.now()
  for (let i = 0; i < 5; i++) outcome(sun, file)
  const each = (performance.now() - t) / 5
  if (process.env.SHOW) console.log('ms', each)
  expect(each).toBeLessThan(1000)
})

test('quotes: at the limit is Pay and in, one rupee over is Bargain and out, and a better quote brings her back', () => {
  const p = planOf(sun)
  for (const r of p.rows.filter((x) => !x.kept)) {
    const n = Number(r.creator.code.slice(1))
    const go = (perVideo: number) => planOf(act(sun, [{ do: 'set_quote', code: r.creator.code, total: perVideo * r.videos, videos: r.videos }], file).next)
    const at = go(r.limit.shown)
    expect(at.rows.find((x) => x.creator.code === r.creator.code)?.verdict, `creator ${n}`).toBe('pay')
    const step = Math.floor(r.limit.exact / 500) * 500 + 1000
    const over = go(step)
    expect(over.rows.some((x) => x.creator.code === r.creator.code)).toBe(false)
    expect(over.waiting[0]?.creator.code).toBe(r.creator.code)
    expect(['bargain', 'leave']).toContain(over.waiting[0]!.verdict)
  }
})

test('a quote with no number of videos is asked about only when it matters', () => {
  const p = planOf(sun)
  const many = p.rows.find((r) => r.videos > 1)!
  const price = Math.round(many.limit.shown * 1.4)
  expect(act(sun, [{ do: 'set_quote', code: many.creator.code, total: price, videos: null }], file).notes[0]?.say).toBe('ask_videos')
  expect(act(sun, [{ do: 'set_quote', code: many.creator.code, total: 1000, videos: null, each: true }], file).notes[0]?.say).toBe('quote')
})

test('the steps behind every limit end at the number on the row', () => {
  for (const budget of [400_000, 600_000, 1_000_000, 2_500_000]) {
    const ch = { ...START, goal: { topics: ['skincare', 'student'], main: 'skincare', avoid: [], assumed: [], text: '' }, budget, quotes: { C047: { total: 90_000, videos: 1 } } }
    const o = outcome(ch, file)
    if (o.kind !== 'plan') throw new Error('no plan')
    for (const r of o.plan.rows) {
      const s = whyLimit(r, ch, file)
      expect(s.trust).toBe(r.limit.shown)
      expect(s.low).toBeLessThanOrEqual(s.high)
      if (r.creator.trustFactor === 1) expect(s.trend).toBe(s.trust)
    }
  }
})

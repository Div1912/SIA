import { expect, test } from 'vitest'
import sample from '../../../forecasts/sample.json'
import type { ForecastFile } from '../data/types'
import { outcome } from '../plan/session'
import { questions } from '../plan/question'
import asked from '../test-prices.json'
import { EMPTY as NONE, lost, step, understand } from '../talk'
import { checked, facts, fill } from './model'

const file = sample as unknown as ForecastFile
const EMPTY = { ...NONE, now: { ...NONE.now, prices: asked, ready: true } }
const GOAL = 'We are launching a sunscreen for college students and we have ₹10 lakh.'
const s = step(EMPTY, GOAL, understand(GOAL, EMPTY, file), file)
const o = outcome(s.now, file)
if (o.kind !== 'plan') throw new Error('no plan')
const plan = o.plan

test('the model can only speak in our numbers', () => {
  const f = facts(plan)
  expect(fill('The plan should bring {views}, and {c039} matters most.', f)).toBe(`The plan should bring ${f.views}, and Creator 39 matters most.`)
  for (const bad of ['About 40 lakh views', 'Nearly forty people', 'Pay {made_up}', 'See http://x.y', '<b>{views}</b>', 'Creator 39 is best', '', 7, 'double the views', '४० लाख']) expect(fill(bad, f), String(bad)).toBeNull()
})

test('the model can only ask for what exists', () => {
  const h = checked({ goal: { topics: ['skincare', 'aliens'], main: 'skincare', avoid: ['fairness', 'x'] }, actions: [{ do: 'remove', code: 'C039' }, { do: 'remove', code: 'C999' }, { do: 'approve' }, { do: 'set_budget', rupees: 5 }, null, 'x'], reply: 'Done {views}', ask: 'size' }, 'x', plan, file, ['size'])
  expect(h.actions).toEqual([{ do: 'set_goal', goal: { topics: ['skincare'], main: 'skincare', avoid: ['fairness'], assumed: ['fairness'], text: 'x' } }, { do: 'remove', code: 'C039' }])
  expect(h.ask).toBe('size')
  for (const junk of [null, 5, 'hello', [], { actions: 'x', goal: 4, reply: {} }]) expect(checked(junk, 'x', plan, file, [])).toEqual({ actions: [], reply: null, ask: null })
})

test('every question we could ask changes the plan, and keeps its promise', () => {
  const q = questions(s.now, plan, file)
  expect(q.length).toBeGreaterThan(0)
  for (const x of q) {
    const after = outcome(step(s, x.change, x.then, file).now, file)
    if (after.kind !== 'plan') throw new Error(x.id)
    expect(after.plan.rows.map((r) => r.creator.code).sort()).not.toEqual(plan.rows.map((r) => r.creator.code).sort())
  }
})

test('the model is asked only when the rules are lost', () => {
  const is = (t: string, from = s) => lost(understand(t, from, file), from, file)
  expect(is('Cut the budget to ₹6,00,000')).toBe(false)
  expect(is(GOAL, EMPTY)).toBe(false)
  expect(is('my boss will hate this, what do I tell them')).toBe(true)
  expect(is('a solar cooker for farmers, 10 lakh', EMPTY)).toBe(true)
})

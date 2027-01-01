// One question at most, and only when the answer would change the plan. Every answer is solved first.
import type { ForecastFile } from '../data/types'
import { views } from '../words/money'
import type { Action } from '../words/read'
import { list, topicName } from '../words/say'
import { difference, outcome, SMALL, type Choices, type Plan } from './session'

export interface Question {
  id: 'topic' | 'size' | 'avoid' | 'few'
  ask: string
  /** The answer that keeps the plan as it is. */
  keep: string
  /** The answer that changes it. */
  change: string
  then: Action[]
  effect: string
  /** Creators who would change, and the share of views that would move. */
  weight: number
}

export function questions(ch: Choices, plan: Plan, file: ForecastFile): Question[] {
  const g = ch.goal!
  const out: Question[] = []
  const add = (q: Omit<Question, 'effect' | 'weight'>, next: Choices) => {
    const o = outcome(next, file)
    if (o.kind !== 'plan') return
    const d = difference(plan, o.plan)
    const people = Math.max(d.left.length, d.joined.length)
    if (!people) return
    const gap = Math.abs(d.views) < 1000 ? 'about the same views' : `about ${views(Math.abs(d.views))} ${d.views > 0 ? 'more' : 'fewer'} views`
    out.push({ ...q, effect: `${people === 1 ? 'One creator changes' : `${people} creators change`}, ${gap}.`, weight: people + 10 * Math.abs(d.views / plan.views) })
  }
  const others = g.topics.filter((t) => t !== g.main)
  const main = g.main ? topicName(file, g.main) : ''
  if (g.main && others.length) {
    const goal = { ...g, topics: [g.main] }
    add({ id: 'topic', ask: `Should everyone post mainly about ${main}?`, keep: `${list(others.map((t) => topicName(file, t)))} is fine too`, change: `Only ${main}`, then: [{ do: 'set_goal', goal }] }, { ...ch, goal })
  }
  if (!ch.small && !ch.big) add({ id: 'size', ask: 'Are creators under 1 lakh followers fine for this launch?', keep: 'Yes, they are fine', change: 'No, bigger only', then: [{ do: 'only_big', from: SMALL }] }, { ...ch, big: SMALL })
  if (g.assumed.length) {
    const goal = { ...g, avoid: g.avoid.filter((t) => !g.assumed.includes(t)), assumed: [] }
    add({ id: 'avoid', ask: `I left out anyone who posts about ${list(g.assumed.map((t) => topicName(file, t)), 'or')}. Is that right?`, keep: 'Yes, leave them out', change: 'No, they are fine', then: [{ do: 'set_goal', goal }] }, { ...ch, goal })
  }
  if (!ch.most && plan.rows.length > 4) add({ id: 'few', ask: `Can your team manage ${plan.rows.length} creators at once?`, keep: 'Yes, we can', change: 'Keep it to 4', then: [{ do: 'set_count', most: 4 }] }, { ...ch, most: 4 })
  return out.sort((a, b) => b.weight - a.weight)
}

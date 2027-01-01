// The language model's side of the conversation, seen from the browser. It may only name things we already know:
// actions from a fixed list, creators, topics, questions and facts. It never supplies a number.
import type { ForecastFile } from '../data/types'
import { questions } from '../plan/question'
import { topicOfGoal, type State } from '../talk'
import { outcome, type Plan } from '../plan/session'
import { say as name } from './codes'
import { readAvoid, type Goal } from './goal'
import { rupees, views } from './money'
import type { Action } from './read'
import { topicName } from './say'

export interface Heard { actions: Action[]; reply: string | null; ask: string | null }
const WAIT = 4000
let away = false
/** True once the model has failed to answer. Rules carry on alone until the page is opened again. */
export const isAway = () => away

/** Facts the model may speak about. It sees the values to reason with, and writes only their names. */
export function facts(plan: Plan): Record<string, string> {
  const f: Record<string, string> = { budget: rupees(plan.budget), spent: rupees(plan.spent), left: rupees(plan.left), views: views(plan.views), views_low: views(plan.low), views_high: views(plan.high), creators: String(plan.rows.length) }
  for (const r of plan.rows) {
    const k = r.creator.code.toLowerCase()
    Object.assign(f, { [k]: name(r.creator.code), [`${k}_limit`]: rupees(r.limit.shown), [`${k}_price`]: rupees(r.price), [`${k}_views`]: views(r.views), [`${k}_low`]: views(r.forecast.low), [`${k}_high`]: views(r.forecast.high), [`${k}_share`]: `${Math.round((100 * r.views) / plan.views)}%`, [`${k}_followers`]: views(r.creator.followers) })
  }
  return f
}

const NUMBER_WORD = /\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|dozen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|lakhs?|crores?|million|billion|half|double|twice|triple|percent)\b/i

/** Fills {names} with our numbers. Anything we cannot stand behind comes back as null. */
export function fill(text: unknown, f: Record<string, string>): string | null {
  if (typeof text !== 'string') return null
  const t = text.trim()
  const bare = t.replace(/\{[a-z0-9_]+\}/g, '')
  if (!t || t.length > 420 || /[\d०-९₹<>{}[\]\\]|https?:|www\./i.test(bare) || NUMBER_WORD.test(bare)) return null
  if ([...t.matchAll(/\{([a-z0-9_]+)\}/g)].some((m) => !(m[1]! in f))) return null
  return t.replace(/\{([a-z0-9_]+)\}/g, (_, k: string) => f[k]!).replace(/\s*[\u2013\u2014]\s*/g, ', ')
}

const SIMPLE = new Set(['remove', 'add', 'lock', 'unlock', 'why', 'why_not'])
const EXPLAIN = new Set(['famous', 'more_views', 'riskiest', 'flop', 'price', 'simple', 'sales', 'views_fell', 'left_over', 'worst', 'ready'])

/** Keeps only what is on the list and real. */
export function checked(raw: unknown, said: string, plan: Plan | null, file: ForecastFile, asks: string[]): Heard {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const known = (t: unknown): t is string => typeof t === 'string' && file.topics.some((x) => x.id === t)
  const code = (x: unknown) => {
    const m = typeof x === 'string' && /^c?0*(\d{1,6})$/i.exec(x.trim())
    const c = m ? `C${m[1]!.padStart(3, '0')}` : ''
    return file.creators.some((y) => y.code === c) ? c : null
  }
  const actions: Action[] = []
  const goal = r.goal as Record<string, unknown> | undefined
  if (goal && Array.isArray(goal.topics)) {
    const topics = [...new Set(goal.topics.filter(known))].slice(0, 3).filter((t) => !['fairness', 'betting'].includes(t))
    const said_ = readAvoid(said).filter(known)
    const avoid = [...new Set([...said_, ...(Array.isArray(goal.avoid) ? goal.avoid.filter(known) : [])])].filter((t) => !topics.includes(t))
    const g: Goal = { topics, main: known(goal.main) && topics.includes(goal.main) ? goal.main : topics[0] ?? null, avoid, assumed: avoid.filter((t) => !said_.includes(t)), text: said.trim() }
    if (topics.length) actions.push({ do: 'set_goal', goal: g })
  }
  for (const a of (Array.isArray(r.actions) ? r.actions : []).slice(0, 4) as Record<string, unknown>[]) {
    if (!plan || !a || typeof a !== 'object') continue
    const c = code(a.code)
    if (SIMPLE.has(a.do as string) && c) actions.push({ do: a.do as 'remove', code: c })
    else if (a.do === 'swap' && code(a.in)) actions.push({ do: 'swap', out: code(a.out), in: code(a.in)! })
    else if (a.do === 'explain' && EXPLAIN.has(a.what as string)) actions.push({ do: 'explain', what: a.what as 'price', code: c })
    else if (a.do === 'how_sure') actions.push({ do: 'how_sure', code: c })
    else if (a.do === 'avoid_topic' && known(a.topic)) actions.push({ do: 'avoid_topic', topic: a.topic })
    else if (a.do === 'only_small') actions.push({ do: 'only_small', on: true })
  }
  return { actions, reply: plan ? fill(r.reply, facts(plan)) : null, ask: typeof r.ask === 'string' && asks.includes(r.ask) ? r.ask : null }
}

async function call(body: object): Promise<unknown> {
  if (away) return null
  const stop = new AbortController()
  const timer = setTimeout(() => stop.abort(), WAIT)
  try {
    const res = await fetch('/api/talk', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: stop.signal })
    if (res.status === 429) return null
    if (!res.ok || !res.headers.get('content-type')?.includes('json')) throw new Error(String(res.status))
    return await res.json()
  } catch {
    away = true
    return null
  } finally {
    clearTimeout(timer)
  }
}

const planOf = (s: State, file: ForecastFile) => {
  const o = outcome(s.now, file)
  return o.kind === 'plan' ? o.plan : null
}
const topics = (file: ForecastFile) => file.topics.map((t) => ({ id: t.id, name: topicName(file, t.id) }))

/** For a message our rules could not read. */
export async function hear(said: string, s: State, file: ForecastFile): Promise<Heard | null> {
  const plan = planOf(s, file)
  const raw = await call({ job: 'hear', said: said.slice(0, 1200), topics: topics(file), ...(plan ? { facts: facts(plan), goal: topicOfGoal(s), last: s.now.last } : {}) })
  return raw ? checked(raw, said, plan, file, []) : null
}

/** After the first plan: which question is most worth asking. Only questions that change the plan are offered. */
export async function choose(s: State, file: ForecastFile): Promise<string | null> {
  const plan = planOf(s, file)
  const q = plan ? questions(s.now, plan, file) : []
  if (!plan || q.length < 2) return q[0]?.id ?? null
  const raw = await call({ job: 'choose', said: s.now.goal!.text.slice(0, 1200), questions: q.map(({ id, ask, effect }) => ({ id, ask, effect })) })
  return (raw ? checked(raw, '', plan, file, q.map((x) => x.id)).ask : null) ?? q[0]!.id
}

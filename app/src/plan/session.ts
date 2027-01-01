// What the manager has decided so far, and the plan that follows from it.
// Pure functions: the same decisions always give the same plan.
import type { Creator, Forecast, ForecastFile, Topic } from '../data/types'
import type { Goal } from '../words/goal'
import type { Action, Asked } from '../words/read'
import { limit, verdict, type Limit, type Verdict } from './limits'
import { RULES, smallest, solve, type Candidate, type Rules } from './solve'

export interface Quote { total: number; videos: number }
export interface Choices {
  goal: Goal | null
  budget: number | null
  quotes: Record<string, Quote>
  removed: string[]
  locked: string[]
  added: string[]
  approved: boolean
  /** The creator last spoken about. */
  last: string | null
  /** A short question we asked and have not had answered. */
  asked: Asked | null
}
export const START: Choices = { goal: null, budget: null, quotes: {}, removed: [], locked: [], added: [], approved: false, last: null, asked: null }

export interface Row {
  creator: Creator
  forecast: Forecast
  videos: number
  price: number
  cost: number
  quoted: boolean
  kept: boolean
  limit: Limit
  verdict: Verdict | null
  /** Likely views for all her videos, after the plan's cut for caution. */
  views: number
  /** Views the plan loses because the manager kept her. */
  keptCost: number
}
/** A quoted creator who is out at that price. The row stays, so a better quote can bring her back. */
export interface Waiting { creator: Creator; quote: Quote; limit: Limit; verdict: Verdict }
export interface Clash {
  creator: Creator
  topic: Topic
  kept: boolean
  /** Money and creators that moved because of the Auditor's rule. Empty when nothing did. */
  moved: number
  to: string[]
}
export interface Plan {
  rows: Row[]
  budget: number
  spent: number
  left: number
  views: number
  low: number
  high: number
  fits: number
  loose: boolean
  clash: Clash | null
  waiting: Waiting[]
}
export type Outcome = { kind: 'plan'; plan: Plan } | { kind: 'none'; why: 'goal' | 'budget' | 'data' | 'small' | 'rules'; need?: number | null; say?: string }

const GROWING = 0.1
const topicOf = (f: ForecastFile, id: string) => f.topics.find((t) => t.id === id)!

/** The forecast the plan uses for her: the strongest on the goal's topics. Near ties go to the growing topic. */
export function forecastFor(c: Creator, goal: Goal, file: ForecastFile): Forecast | null {
  const list = c.forecasts.filter((f) => goal.topics.includes(f.topic))
  if (!list.length) return null
  const value = (f: Forecast) => viewsOf(f, c, file)
  const top = Math.max(...list.map(value))
  return list
    .filter((f) => value(f) >= top * 0.9)
    .sort((a, b) => topicOf(file, b.topic).growth - topicOf(file, a.topic).growth || b.videos - a.videos || value(b) - value(a))[0]!
}
const viewsOf = (f: Forecast, c: Creator, file: ForecastFile) => (topicOf(file, f.topic).proven ? f.expected : f.expectedNoTrend) * c.trustFactor

/** Who suits the goal: half of her recent videos on its topics, or a third when few do. */
export function fitting(goal: Goal, file: ForecastFile, always: string[] = []): { list: Creator[]; loose: boolean } {
  const share = (c: Creator) => goal.topics.reduce((s, t) => s + (c.topics[t] ?? 0), 0)
  const onMain = (c: Creator) => !goal.main || (c.topics[goal.main] ?? 0) > 0
  const clean = file.creators.filter((c) => !goal.avoid.some((t) => (c.topics[t] ?? 0) >= 0.1) && forecastFor(c, goal, file))
  const at = (min: number) => clean.filter((c) => (share(c) >= min && onMain(c)) || always.includes(c.code))
  const tight = at(0.5)
  return tight.length >= 12 ? { list: tight, loose: false } : { list: at(1 / 3), loose: true }
}

interface Board { list: Creator[]; cands: Candidate[]; rules: Rules; loose: boolean }

function board(ch: Choices, file: ForecastFile, free?: string): Board {
  const { list, loose } = fitting(ch.goal!, file, [...ch.added, ...ch.locked, ...Object.keys(ch.quotes)])
  const cands = list.filter((c) => !ch.removed.includes(c.code)).map((c): Candidate => {
    const q = ch.quotes[c.code]
    return {
      code: c.code,
      value: viewsOf(forecastFor(c, ch.goal!, file)!, c, file),
      price: q ? q.total / q.videos : c.startPrice,
      max: c.audit.state === 'clear' || c.code === free ? 3 : 1,
      ...(q ? { only: q.videos } : {}),
      ...(ch.locked.includes(c.code) ? { locked: true } : {}),
    }
  })
  return { list, cands, rules: { ...RULES, budget: ch.budget! }, loose }
}

/** Low and high for the whole plan, from 2,000 draws with a fixed seed. */
export function spread(rows: { forecast: Forecast; videos: number; trust: number }[], haircut: number): [number, number] {
  let s = 2027
  const u = () => ((s = (s * 48271) % 2147483647) / 2147483647)
  const totals = new Float64Array(2000)
  for (let d = 0; d < totals.length; d++) {
    for (const r of rows) for (let v = 0; v < r.videos; v++) {
      const z = Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u())
      const { low, middle, high } = r.forecast
      const side = z < 0 ? Math.log(middle / Math.max(1, low)) : Math.log(high / Math.max(1, middle))
      totals[d]! += middle * Math.exp((z * side) / 1.2816) * r.trust * haircut
    }
  }
  totals.sort()
  return [totals[200]!, totals[1800]!]
}

export function outcome(ch: Choices, file: ForecastFile): Outcome {
  if (!ch.goal) return { kind: 'none', why: 'goal' }
  if (!ch.goal.topics.length) return { kind: 'none', why: 'data' }
  if (!ch.budget) return { kind: 'none', why: 'budget' }
  const b = board(ch, file)
  if (b.cands.length < RULES.min) return { kind: 'none', why: 'data' }
  const r = solve(b.cands, b.rules)
  if (!r.ok) return r.why === 'small' ? { kind: 'none', why: 'small', need: smallest(b.cands, b.rules) } : { kind: 'none', why: 'rules', say: r.why }

  const lockCost = (code: string) => {
    const open = solve(b.cands.map((c) => (c.code === code ? { ...c, locked: false } : c)), b.rules)
    return open.ok ? Math.max(0, (open.value - r.value) * file.haircut) : 0
  }
  const rows = r.picks.map((p): Row => {
    const creator = b.list.find((c) => c.code === p.code)!
    const q = ch.quotes[p.code]
    const l = limit(p.code, p.videos, b.cands, b.rules)
    const price = p.cost / p.videos
    // Before any quote, rounding down may not put the limit under her own starting price.
    const shown = !q && l.exact >= price ? Math.max(l.shown, price) : l.shown
    return {
      creator, forecast: forecastFor(creator, ch.goal!, file)!, videos: p.videos, price, cost: p.cost,
      quoted: !!q, kept: ch.locked.includes(p.code), limit: { ...l, shown }, verdict: q ? verdict(price, shown) : null,
      views: b.cands.find((c) => c.code === p.code)!.value * p.videos * file.haircut,
      keptCost: ch.locked.includes(p.code) ? lockCost(p.code) : 0,
    }
  })
  const [low, high] = spread(rows.map((x) => ({ forecast: x.forecast, videos: x.videos, trust: x.creator.trustFactor })), file.haircut)
  const waiting = Object.entries(ch.quotes).filter(([code]) => !ch.removed.includes(code) && !rows.some((x) => x.creator.code === code)).map(([code, quote]): Waiting => {
    const l = limit(code, quote.videos, b.cands, b.rules)
    // She is out, so the screen never says Pay beside her.
    const v = verdict(quote.total / quote.videos, l.shown)
    return { creator: file.creators.find((c) => c.code === code)!, quote, limit: l, verdict: v === 'pay' ? 'bargain' : v }
  })
  return {
    kind: 'plan',
    plan: { rows, budget: ch.budget, spent: r.cost, left: ch.budget - r.cost, views: r.value * file.haircut, low, high, fits: b.cands.length, loose: b.loose, clash: clashes(ch, file, b, rows), waiting },
  }
}

/** A growing topic against numbers the Auditor wants checked, and what settling it did to the money. */
function clashes(ch: Choices, file: ForecastFile, b: Board, rows: Row[]): Clash | null {
  const found: Clash[] = []
  const now = new Map(rows.map((r) => [r.creator.code, r.cost]))
  for (const c of b.list) {
    if (c.audit.state !== 'check' || ch.removed.includes(c.code)) continue
    const topic = topicOf(file, forecastFor(c, ch.goal!, file)!.topic)
    if (topic.growth < GROWING) continue
    const open = solve(board(ch, file, c.code).cands, b.rules)
    if (!open.ok) continue
    const was = new Map(open.picks.map((p) => [p.code, p.cost]))
    const moved = Math.max(0, (was.get(c.code) ?? 0) - (now.get(c.code) ?? 0))
    const to = rows.filter((r) => r.creator.code !== c.code && r.cost > (was.get(r.creator.code) ?? 0)).map((r) => r.creator.code)
    if (moved || now.has(c.code)) found.push({ creator: c, topic, kept: now.has(c.code), moved, to })
  }
  return found.sort((x, y) => y.moved - x.moved)[0] ?? null
}

// ---- Why not, swaps and changes

export interface WhyNot {
  creator: Creator
  reason: 'in' | 'topic' | 'avoid' | 'fit' | 'cost' | 'removed'
  /** Share of her recent videos on the goal's topics. */
  share?: number
  /** The best plan that has her, beside the plan on screen. */
  hers?: { videos: number; cost: number; price: number; views: number; planViews: number; limit: Limit; out: string[]; forecast: Forecast }
  planViews?: number
  outRows?: Row[]
}

export function whyNot(code: string, ch: Choices, file: ForecastFile, plan: Plan): WhyNot | null {
  const creator = file.creators.find((c) => c.code === code)
  if (!creator) return null
  if (plan.rows.some((r) => r.creator.code === code)) return { creator, reason: 'in' }
  if (ch.goal!.avoid.some((t) => (creator.topics[t] ?? 0) >= 0.1)) return { creator, reason: 'avoid' }
  const forecast = forecastFor(creator, ch.goal!, file)
  if (!forecast) return { creator, reason: 'topic' }
  const wanted: Choices = { ...ch, removed: ch.removed.filter((c) => c !== code), locked: [...new Set([...ch.locked, code])] }
  const b = board(wanted, file)
  const r = solve(b.cands, b.rules)
  if (!r.ok) return { creator, reason: 'cost' }
  const mine = r.picks.find((p) => p.code === code)!
  const open = b.cands.map((c) => (c.code === code ? { ...c, locked: false } : c))
  const inHers = new Set(r.picks.map((p) => p.code))
  const outRows = plan.rows.filter((x) => !inHers.has(x.creator.code))
  const considered = fitting(ch.goal!, file, Object.keys(ch.quotes)).list.some((c) => c.code === code)
  return {
    creator,
    reason: ch.removed.includes(code) ? 'removed' : considered ? 'cost' : 'fit',
    share: ch.goal!.topics.reduce((s, t) => s + (creator.topics[t] ?? 0), 0),
    hers: {
      videos: mine.videos, cost: mine.cost, price: mine.cost / mine.videos, forecast,
      views: b.cands.find((c) => c.code === code)!.value * mine.videos * file.haircut,
      planViews: r.value * file.haircut, limit: limit(code, mine.videos, open, b.rules), out: outRows.map((x) => x.creator.code),
    },
    planViews: plan.views,
    outRows,
  }
}

export interface Change {
  left: string[]
  joined: string[]
  stayed: string[]
  videos: { code: string; before: number; after: number }[]
  prices: { code: string; before: number; after: number }[]
  views: number
  spent: [number, number]
  budget: [number, number]
}

/** What moved between two plans. Ported from Ujjwal's `_compute_diff`, with prices added. */
export function difference(a: Plan, b: Plan): Change {
  const A = new Map(a.rows.map((r) => [r.creator.code, r]))
  const B = new Map(b.rows.map((r) => [r.creator.code, r]))
  const both = [...A.keys()].filter((k) => B.has(k))
  return {
    left: [...A.keys()].filter((k) => !B.has(k)),
    joined: [...B.keys()].filter((k) => !A.has(k)),
    stayed: both,
    videos: both.filter((k) => A.get(k)!.videos !== B.get(k)!.videos).map((k) => ({ code: k, before: A.get(k)!.videos, after: B.get(k)!.videos })),
    prices: both.filter((k) => A.get(k)!.price !== B.get(k)!.price).map((k) => ({ code: k, before: A.get(k)!.price, after: B.get(k)!.price })),
    views: b.views - a.views,
    spent: [a.spent, b.spent],
    budget: [a.budget, b.budget],
  }
}

export type Note =
  | { say: 'goal' | 'budget' | 'undo_empty' | 'frozen' | 'rest' | 'approved' }
  | { say: 'removed' | 'locked' | 'unlocked' | 'added' | 'unknown_creator' | 'not_this_goal' | 'already_in'; code: string }
  | { say: 'avoid'; topic: string }
  | { say: 'swap'; out: string; in: string }
  | { say: 'quote'; code: string; total: number; videos: number }
  | { say: 'quote_videos'; code: string; total: number; allowed: number }
  | { say: 'ask_quote'; code: string; number: number }
  | { say: 'ask_videos'; code: string; total: number; plan: number }
  | { say: 'cannot'; why: string }
  | { say: 'why_not' | 'why' | 'check'; code: string }
  | { say: 'sure'; code: string | null }

/** Runs actions in order. Every one is reported, done or not. */
export function act(ch: Choices, actions: Action[], file: ForecastFile): { next: Choices; notes: Note[] } {
  let c: Choices = { ...ch, asked: null }
  const notes: Note[] = []
  const known = (code: string) => file.creators.find((x) => x.code === code)
  const without = (list: string[], code: string) => list.filter((x) => x !== code)
  const fits = (code: string) => !!c.goal && !!forecastFor(known(code)!, c.goal, file) && !c.goal.avoid.some((t) => (known(code)!.topics[t] ?? 0) >= 0.1)

  function quote(code: string, total: number, said: number | null): Choices {
    const creator = known(code)!
    if (!fits(code) || !c.budget) {
      notes.push({ say: 'not_this_goal', code })
      return c
    }
    const allowed = creator.audit.state === 'clear' ? 3 : 1
    if (said !== null && (said < 1 || said > allowed)) {
      notes.push({ say: 'quote_videos', code, total, allowed })
      return c
    }
    if (total <= 0) {
      notes.push({ say: 'cannot', why: 'zero' })
      return c
    }
    const set = (videos: number): Choices => ({ ...c, removed: without(c.removed, code), quotes: { ...c.quotes, [code]: { total, videos } } })
    let videos = said ?? 1
    if (said === null) {
      const o = outcome(c, file)
      const inPlan = o.kind === 'plan' ? o.plan.rows.find((r) => r.creator.code === code)?.videos ?? 1 : 1
      const at = (n: number) => {
        const b = board(set(n), file)
        return verdict(total / n, limit(code, n, b.cands, b.rules).shown)
      }
      if (inPlan > 1 && at(1) !== at(inPlan)) {
        notes.push({ say: 'ask_videos', code, total, plan: inPlan })
        return { ...c, asked: { about: 'videos', code, total, plan: inPlan } }
      }
      videos = 1
    }
    notes.push({ say: 'quote', code, total, videos })
    return set(videos)
  }

  for (const a of actions) {
    const changes = !['why', 'why_not', 'how_sure', 'check_numbers', 'approve', 'undo', 'cannot', 'ask'].includes(a.do)
    if (c.approved && changes) {
      notes.push({ say: 'frozen' })
      continue
    }
    if ('code' in a && a.code && !known(a.code)) {
      notes.push({ say: 'unknown_creator', code: a.code })
      continue
    }
    if ('code' in a && a.code) c = { ...c, last: a.code }
    switch (a.do) {
      case 'set_goal':
        c = { ...START, budget: c.budget, goal: a.goal }
        notes.push({ say: 'goal' })
        break
      case 'set_budget':
      case 'change_budget': {
        const now = a.do === 'set_budget' ? a.rupees : a.percent ? (c.budget ?? 0) * (1 + a.percent / 100) : (c.budget ?? 0) + a.by
        if (now <= 0) notes.push({ say: 'cannot', why: 'budget' })
        else {
          c = { ...c, budget: Math.round(now / 100) * 100 }
          notes.push({ say: 'budget' })
        }
        break
      }
      case 'remove':
        c = { ...c, removed: [...new Set([...c.removed, a.code])], locked: without(c.locked, a.code), added: without(c.added, a.code) }
        notes.push({ say: 'removed', code: a.code })
        break
      case 'lock':
      case 'add':
        if (!fits(a.code)) {
          notes.push({ say: 'not_this_goal', code: a.code })
          break
        }
        c = { ...c, removed: without(c.removed, a.code), locked: [...new Set([...c.locked, a.code])] }
        notes.push({ say: a.do === 'lock' ? 'locked' : 'added', code: a.code })
        break
      case 'unlock':
        c = { ...c, locked: without(c.locked, a.code) }
        notes.push({ say: 'unlocked', code: a.code })
        break
      case 'swap':
        if (!known(a.in) || !fits(a.in)) notes.push({ say: known(a.in) ? 'not_this_goal' : 'unknown_creator', code: a.in })
        else {
          c = { ...c, removed: a.out ? [...new Set([...without(c.removed, a.in), a.out])] : without(c.removed, a.in), locked: [...new Set([...without(c.locked, a.out ?? ''), a.in])], last: a.in }
          notes.push(a.out ? { say: 'swap', out: a.out, in: a.in } : { say: 'added', code: a.in })
        }
        break
      case 'avoid_topic':
        if (c.goal) c = { ...c, goal: { ...c.goal, topics: c.goal.topics.filter((t) => t !== a.topic), avoid: [...new Set([...c.goal.avoid, a.topic])] } }
        notes.push({ say: 'avoid', topic: a.topic })
        break
      case 'why_not':
      case 'why':
        notes.push({ say: a.do, code: a.code })
        break
      case 'check_numbers':
        notes.push(a.code ? { say: 'check', code: a.code } : { say: 'cannot', why: 'who' })
        break
      case 'how_sure':
        notes.push({ say: 'sure', code: a.code })
        break
      case 'rest_to_you':
        notes.push({ say: 'rest' })
        break
      case 'approve':
        c = { ...c, approved: true }
        notes.push({ say: 'approved' })
        break
      case 'cannot':
        notes.push({ say: 'cannot', why: a.why })
        break
      case 'ask':
        c = { ...c, asked: { about: 'lakh', code: a.code, number: a.number } }
        notes.push({ say: 'ask_quote', code: a.code, number: a.number })
        break
      case 'set_quote':
        c = quote(a.code, a.total, a.videos)
        break
      case 'undo':
        notes.push({ say: 'undo_empty' })
        break
    }
  }
  return { next: c, notes }
}

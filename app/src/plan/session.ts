// What the manager has decided so far, and the plan that follows from it.
// Pure functions: the same decisions always give the same plan.
import type { Creator, Forecast, ForecastFile, Topic } from '../data/types'
import { join, type Goal } from '../words/goal'
import type { Action, Asked, Explain } from '../words/read'
import { capAt, limit, verdict, type Limit, type Verdict } from './limits'
import { RULES, smallest, solve, type Candidate, type Rules } from './solve'

export interface Quote {
  total: number
  videos: number
  /** She was out by the manager's word until this quote, so earlier answers did not count on her. */
  back?: boolean
}
export interface Choices {
  goal: Goal | null
  budget: number | null
  /** What each creator asks for one video, typed by the manager. We never fill one in. */
  prices: Record<string, number>
  /** The manager has asked for a plan from the prices typed so far. */
  ready: boolean
  quotes: Record<string, Quote>
  removed: string[]
  /** Creators the manager insists on, with the videos they had then. 0 means we choose. */
  locked: Record<string, number>
  /** Kept creators the manager allowed past the share limit. */
  over: string[]
  /** Only creators under this many followers, when the manager asked for small ones. */
  small: number | null
  /** Only creators with at least this many followers. */
  big: number | null
  /** The most creators the manager wants. */
  most: number | null
  approved: boolean
  /** The creator last spoken about. */
  last: string | null
  /** A short question we asked and have not had answered. */
  asked: Asked | null
}
export const START: Choices = { goal: null, budget: null, prices: {}, ready: false, quotes: {}, removed: [], locked: {}, over: [], small: null, big: null, most: null, approved: false, last: null, asked: null }

export interface Row {
  creator: Creator
  forecast: Forecast
  videos: number
  price: number
  cost: number
  quoted: boolean
  kept: boolean
  limit: Limit
  verdict: Verdict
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
  /** Videos she would have without the Auditor's rule, and the rupees that took off her. */
  videos: [number, number]
  moved: number
  /** Who truly gained from it, and how much. */
  to: { code: string; rupees: number }[]
  /** Views the plan loses if the manager drops her. Null when there is no plan without her. */
  without: number | null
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
export type Outcome = { kind: 'plan'; plan: Plan } | { kind: 'none'; why: 'goal' | 'budget' | 'prices' | 'data' | 'small' | 'rules'; need?: number | null; say?: string; found?: number }

const GROWING = 0.1
/** One video only, when the auditor found something and that kind of flag has earned it. In our test none has, so a flag only warns. */
export const oneOnly = (c: Creator) => c.audit.state !== 'clear' && c.audit.oneVideo === true

/** What counts as a small creator when the manager asks for one. */
export const SMALL = 100_000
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

const priced = (ch: Choices, code: string) => (ch.prices[code] ?? 0) > 0

/** How many people we ask about first. */
export const ASK = 10

/** Who to ask for a price: the best forecasts for their size, from big, middle and small creators in turn, so that no price has to be guessed. */
export function shortlist(ch: Choices, file: ForecastFile, n = ASK): Creator[] {
  const fits = fitting(ch.goal!, file).list.filter((c) => !ch.removed.includes(c.code)).sort((a, b) => b.usualViews - a.usualViews || (a.code < b.code ? -1 : 1))
  const lift = (c: Creator) => viewsOf(forecastFor(c, ch.goal!, file)!, c, file) / Math.max(1, c.usualViews)
  const third = Math.ceil(fits.length / 3) || 1
  const piles = [0, 1, 2].map((i) => fits.slice(i * third, (i + 1) * third).sort((a, b) => lift(b) - lift(a)))
  const out: Creator[] = []
  for (let i = 0; out.length < Math.min(n, fits.length); i++) for (const p of piles) if (p[i] && out.length < n) out.push(p[i]!)
  // Someone with a price already stays on the list.
  return [...out, ...fits.filter((c) => priced(ch, c.code) && !out.includes(c))].sort((a, b) => b.usualViews - a.usualViews)
}

interface Board {
  list: Creator[]
  cands: Candidate[]
  rules: Rules
  loose: boolean
  /** The limit for any creator and number of videos on this board. */
  limitOf: (code: string, videos: number, value?: number) => Limit
  /** Quotes that are too high, so she is out. */
  tooHigh: Map<string, Limit>
}

function board(ch: Choices, file: ForecastFile, free?: string): Board {
  const { list: all, loose } = fitting(ch.goal!, file, [...Object.keys(ch.locked), ...Object.keys(ch.quotes)])
  const list = all.filter((c) => priced(ch, c.code) && (((!ch.small || c.followers < ch.small) && (!ch.big || c.followers >= ch.big)) || c.code in ch.locked || c.code in ch.quotes))
  const rules: Rules = { ...RULES, budget: ch.budget!, most: ch.most ?? RULES.most }
  const valueOf = new Map(list.map((c) => [c.code, viewsOf(forecastFor(c, ch.goal!, file)!, c, file)]))
  const base = new Set(fitting(ch.goal!, file, Object.keys(ch.locked)).list.map((c) => c.code))
  const rates = all.filter((c) => base.has(c.code) && priced(ch, c.code)).map((c) => ch.prices[c.code]! / Math.max(1, viewsOf(forecastFor(c, ch.goal!, file)!, c, file))).sort((a, b) => a - b)
  const rate = rates[rates.length >> 1] ?? 0
  const start = new Map(list.map((c) => [c.code, ch.prices[c.code]!]))

  const plain = list.filter((c) => !ch.removed.includes(c.code)).map((c): Candidate => {
    const q = ch.quotes[c.code]
    const keep = ch.locked[c.code]
    const max = !oneOnly(c) || c.code === free ? 3 : 1
    return {
      code: c.code,
      value: valueOf.get(c.code)!,
      price: q ? q.total / q.videos : ch.prices[c.code]!,
      max: keep ? Math.min(keep, max) : max,
      ...(q ? { only: q.videos } : keep && keep <= max ? { only: keep } : {}),
      ...(keep !== undefined ? { locked: true } : {}),
      ...(ch.over.includes(c.code) ? { over: true } : {}),
    }
  })
  const limitOn = (cands: Candidate[], code: string, videos: number, value = valueOf.get(code) ?? 0): Limit => {
    const from = start.get(code) ?? 0
    const l = capAt(limit(code, videos, cands.map((c) => (c.code === code ? { ...c, max: 3, locked: false } : c)), rules, value), rate * value, from)
    // Rounding down may not put the limit under a starting price that fits.
    return l.exact >= from - 1e-6 && l.shown < from ? { ...l, shown: from } : l
  }

  // A quote is settled by the number on screen: at or under it she is in, over it she is out.
  // Quotes settle in the order they came, so a price never changes its own limit or an earlier answer.
  const tooHigh = new Map<string, Limit>()
  const agreed = new Map<string, Limit>()
  const boardAt = new Map<string, Candidate[]>()
  const turn = Object.keys(ch.quotes)
  const later = (code: string, now: number) => turn.indexOf(code) > now && (!base.has(code) || !!ch.quotes[code]!.back)
  const settled = (now = turn.length) =>
    plain.filter((c) => !tooHigh.has(c.code) && !later(c.code, now)).map((c) => (agreed.has(c.code) ? { ...c, locked: true } : ch.quotes[c.code] && !c.locked ? { ...c, price: start.get(c.code)!, only: undefined } : c))
  for (const [now, code] of turn.entries()) {
    const c = plain.find((x) => x.code === code)
    if (!c || c.locked) continue
    const then = settled(now)
    const l = limitOn(then, code, c.only!)
    if (c.price > l.shown || c.only! > c.max) tooHigh.set(code, l)
    else {
      agreed.set(code, l)
      boardAt.set(code, then)
    }
  }
  let cands = settled()
  // Kept videos give way before the whole plan does, for example after a budget cut.
  if (!solve(cands, rules).ok) {
    const looser = cands.map((c) => (ch.locked[c.code] && !ch.quotes[c.code] ? { ...c, only: undefined } : c))
    cands = looser
  }
  return { list, cands, rules, loose, tooHigh, limitOf: (code, videos, value) => (value === undefined ? agreed.get(code) : undefined) ?? limitOn(boardAt.get(code) ?? cands, code, videos, value) }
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
  const fits = fitting(ch.goal, file).list.filter((c) => !ch.removed.includes(c.code) && (!ch.small || c.followers < ch.small) && (!ch.big || c.followers >= ch.big)).length
  if (fits >= RULES.min && (!ch.ready || b.list.filter((c) => !ch.removed.includes(c.code)).length < RULES.min)) return { kind: 'none', why: 'prices' }
  if (b.cands.length < RULES.min) return { kind: 'none', why: 'data', found: b.cands.length }
  const r = solve(b.cands, b.rules)
  if (!r.ok) return r.why === 'small' ? { kind: 'none', why: 'small', need: smallest(b.cands, b.rules) } : { kind: 'none', why: 'rules', say: r.why }

  const lockCost = (code: string) => {
    const { [code]: _, ...rest } = ch.locked
    const open = board({ ...ch, locked: rest }, file)
    const s = solve(open.cands, open.rules)
    return s.ok ? Math.max(0, (s.value - r.value) * file.haircut) : 0
  }
  const rows = r.picks.map((p): Row => {
    const creator = b.list.find((c) => c.code === p.code)!
    const q = ch.quotes[p.code]
    const kept = p.code in ch.locked
    const l = b.limitOf(p.code, p.videos)
    const price = p.cost / p.videos
    return {
      creator, forecast: forecastFor(creator, ch.goal!, file)!, videos: p.videos, price, cost: p.cost,
      quoted: !!q, kept, limit: l, verdict: verdict(price, l.shown),
      views: b.cands.find((c) => c.code === p.code)!.value * p.videos * file.haircut,
      keptCost: kept ? lockCost(p.code) : 0,
    }
  })
  const [low, high] = spread(rows.map((x) => ({ forecast: x.forecast, videos: x.videos, trust: x.creator.trustFactor })), file.haircut)
  const waiting = [...b.tooHigh].map(([code, l]): Waiting => {
    const quote = ch.quotes[code]!
    return { creator: file.creators.find((c) => c.code === code)!, quote, limit: l, verdict: verdict(quote.total / quote.videos, l.shown) }
  })
  return {
    kind: 'plan',
    plan: { rows, budget: ch.budget, spent: r.cost, left: ch.budget - r.cost, views: r.value * file.haircut, low, high, fits: b.cands.length, loose: b.loose, clash: clashes(ch, file, b, rows), waiting },
  }
}

/** Everyone with a price who is not in the plan: the most I would pay for one video from them, and the answer to what they asked. */
export function outside(ch: Choices, file: ForecastFile, plan: Plan): { creator: Creator; price: number; limit: Limit; verdict: Verdict }[] {
  const b = board(ch, file)
  return b.list
    .filter((c) => !ch.removed.includes(c.code) && !plan.rows.some((r) => r.creator.code === c.code))
    .map((creator) => {
      const q = ch.quotes[creator.code]
      const price = q ? q.total / q.videos : ch.prices[creator.code]!
      const limit = b.tooHigh.get(creator.code) ?? b.limitOf(creator.code, 1)
      return { creator, price, limit, verdict: verdict(price, limit.shown) }
    })
    .sort((x, y) => y.limit.shown / y.price - x.limit.shown / x.price)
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
    const was = new Map(open.picks.map((p) => [p.code, p]))
    const moved = Math.max(0, (was.get(c.code)?.cost ?? 0) - (now.get(c.code) ?? 0))
    const to = rows
      .map((r) => ({ code: r.creator.code, rupees: r.cost - (was.get(r.creator.code)?.cost ?? 0) }))
      .filter((x) => x.code !== c.code && x.rupees > 0)
      .sort((x, y) => y.rupees - x.rupees)
    const gone = solve(board({ ...ch, removed: [...ch.removed, c.code] }, file).cands, b.rules)
    const views = rows.reduce((s, r) => s + r.views, 0)
    if (moved || now.has(c.code)) found.push({ creator: c, topic, kept: now.has(c.code), videos: [was.get(c.code)?.videos ?? 0, rows.find((r) => r.creator.code === c.code)?.videos ?? 0], moved, to, without: gone.ok && now.has(c.code) ? Math.max(0, views - gone.value * file.haircut) : null })
  }
  return found.sort((x, y) => y.moved - x.moved)[0] ?? null
}

// ---- Why this limit

export interface Steps {
  /** The limit after each agent has had its say. The last one is the number on the row. */
  usual: number
  forecast: number
  trend: number
  trust: number
  /** The same limit if their videos do as badly, or as well, as the range says. */
  low: number
  high: number
}

/** Where a limit comes from: her usual views, our forecast, the topic, the Auditor. Each step is a limit of its own, so they add up. */
export function whyLimit(row: Row, ch: Choices, file: ForecastFile): Steps {
  const b = board(ch, file)
  const c = row.creator
  const f = row.forecast
  const at = (v: number) => b.limitOf(c.code, row.videos, v).shown
  const seen = topicOf(file, f.topic).proven ? f.expected : f.expectedNoTrend
  // A usual video is a typical one. The same lift from typical to expected is used for both, so only the forecast differs.
  const mean = f.expectedNoTrend / Math.max(1, f.middle)
  return { usual: at(c.usualViews * mean), forecast: at(f.expectedNoTrend), trend: at(seen), trust: row.limit.shown, low: at(f.low * c.trustFactor), high: at(f.high * c.trustFactor) }
}

/** The most followed people who fit, one video each, for the same money. What many teams would do. */
export function mostFollowed(ch: Choices, file: ForecastFile): { creator: Creator; forecast: Forecast; cost: number }[] {
  const out: { creator: Creator; forecast: Forecast; cost: number }[] = []
  let left = ch.budget ?? 0
  for (const c of [...fitting(ch.goal!, file).list].sort((a, b) => b.followers - a.followers)) {
    const price = ch.prices[c.code] ?? 0
    if (!price || out.length === RULES.most || price > left || price > RULES.share * ch.budget!) continue
    out.push({ creator: c, forecast: forecastFor(c, ch.goal!, file)!, cost: price })
    left -= price
  }
  return out
}

// ---- Why not, swaps and changes

export interface WhyNot {
  creator: Creator
  reason: 'in' | 'topic' | 'avoid' | 'fit' | 'cost' | 'removed' | 'budget' | 'big' | 'unpriced'
  price?: number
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
  if (!priced(ch, code)) return { creator, reason: 'unpriced' }
  const wanted: Choices = { ...ch, small: null, big: null, removed: ch.removed.filter((c) => c !== code), locked: { ...ch.locked, [code]: 0 } }
  const b = board(wanted, file)
  const r = solve(b.cands, b.rules)
  const share = ch.goal!.topics.reduce((s, t) => s + (creator.topics[t] ?? 0), 0)
  if (!r.ok) return { creator, reason: 'budget', share, price: (ch.quotes[code] ? ch.quotes[code]!.total / ch.quotes[code]!.videos : ch.prices[code]!) }
  const mine = r.picks.find((p) => p.code === code)!
  const inHers = new Set(r.picks.map((p) => p.code))
  const outRows = plan.rows.filter((x) => !inHers.has(x.creator.code))
  const considered = fitting(ch.goal!, file, Object.keys(ch.quotes)).list.some((c) => c.code === code)
  return {
    creator,
    reason: ch.removed.includes(code) ? 'removed' : !considered ? 'fit' : (ch.small && creator.followers >= ch.small) || (ch.big && creator.followers < ch.big) ? 'big' : 'cost',
    share,
    hers: {
      videos: mine.videos, cost: mine.cost, price: mine.cost / mine.videos, forecast,
      views: b.cands.find((c) => c.code === code)!.value * mine.videos * file.haircut,
      planViews: r.value * file.haircut, limit: b.limitOf(code, mine.videos), out: outRows.map((x) => x.creator.code),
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
  | { say: 'goal' | 'budget' | 'no' | 'budget_same' | 'small_on' | 'small_off' | 'no_small' | 'undo_empty' | 'frozen' | 'rest' | 'approved' }
  | { say: 'prices'; codes: string[]; unsure: string[] }
  | { say: 'need_price'; code: string }
  | { say: 'locked'; code: string; videos: number }
  | { say: 'removed' | 'unlocked' | 'added' | 'unknown_creator' | 'not_this_goal' | 'already_in'; code: string }
  | { say: 'avoid'; topic: string }
  | { say: 'gst'; rupees: number }
  | { say: 'count'; most: number }
  | { say: 'only_big'; from: number | null }
  | { say: 'ask_share'; code: string; share: number; videos: number }
  | { say: 'explain'; what: Explain; code: string | null }
  | { say: 'swap'; out: string; in: string }
  | { say: 'quote'; code: string; total: number; videos: number }
  | { say: 'quote_videos'; code: string; allowed: number }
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

  function quote(code: string, asked: number, saidNow: number | null, each = false): Choices {
    // A new price for the same work keeps the number of videos.
    const said = saidNow ?? c.quotes[code]?.videos ?? null
    const creator = known(code)!
    if (!fits(code) || !c.budget) {
      notes.push({ say: 'not_this_goal', code })
      return c
    }
    const allowed = oneOnly(creator) ? 1 : 3
    if (said !== null && (said < 1 || said > allowed)) {
      notes.push({ say: 'quote_videos', code, allowed })
      return c
    }
    const inPlan = videosNow(code)
    const total = each ? asked * (said ?? Math.max(1, Math.min(inPlan, allowed))) : asked
    if (total <= 0) {
      notes.push({ say: 'cannot', why: 'zero' })
      return c
    }
    if (said === null && !each && inPlan > 1) {
      notes.push({ say: 'ask_videos', code, total, plan: inPlan })
      return { ...c, asked: { about: 'videos', code, total, plan: inPlan } }
    }
    const videos = said ?? (each ? Math.max(1, Math.min(inPlan, allowed)) : 1)
    const back = c.removed.includes(code) || !!c.quotes[code]?.back
    const set = (n: number): Choices => ({ ...c, prices: priced(c, code) ? c.prices : { ...c.prices, [code]: Math.round(total / n) }, removed: without(c.removed, code), quotes: { ...dropQuote(code), [code]: { total, videos: n, ...(back ? { back } : {}) } } })
    notes.push({ say: 'quote', code, total, videos })
    return set(videos)
  }

  const unlock = (code: string) => Object.fromEntries(Object.entries(c.locked).filter(([k]) => k !== code))
  const dropQuote = (code: string) => Object.fromEntries(Object.entries(c.quotes).filter(([k]) => k !== code))
  const outcomeRows = () => {
    const o = outcome(c, file)
    return o.kind === 'plan' ? o.plan.rows.length : 0
  }
  const outcomeHas = (code: string) => videosNow(code) > 0
  /** One in, one out. Nobody leaves until the manager has said yes. */
  function swapIn(code: string, out: string | null) {
    const before = c
    if (out) c = { ...c, removed: [...new Set([...c.removed, out])], locked: unlock(out) }
    put(code, 0, 'added', out)
    if (c.asked?.about === 'yes' && out) c = { ...before, last: code, asked: { about: 'yes', then: [...c.asked.then, { do: 'remove', code: out }] } }
  }
  const videosNow = (code: string) => {
    const o = outcome(c, file)
    return o.kind === 'plan' ? (o.plan.rows.find((r) => r.creator.code === code)?.videos ?? 0) : 0
  }
  /** Puts a creator in because the manager said so, asking first when that is over the share limit. */
  function put(code: string, videos: number, say: 'locked' | 'added', out?: string | null) {
    if (!priced(c, code)) {
      notes.push({ say: 'need_price', code })
      c = { ...c, last: code }
      return
    }
    const q = c.quotes[code]
    const least = q ? q.total : c.prices[code]! * Math.max(1, videos)
    const next: Choices = { ...c, removed: without(c.removed, code), locked: { ...c.locked, [code]: videos }, last: code }
    if (c.budget && least > RULES.share * c.budget && !c.over.includes(code)) {
      c = { ...c, asked: { about: 'yes', then: [{ do: 'allow_share', code, videos }] }, last: code }
      notes.push({ say: 'ask_share', code, share: Math.round((100 * least) / c.budget!), videos })
      return
    }
    c = next
    notes.push(out ? { say: 'swap', out, in: code } : say === 'locked' ? { say, code, videos } : { say, code })
  }

  for (const a of actions) {
    const changes = !['why', 'why_not', 'how_sure', 'check_numbers', 'approve', 'undo', 'cannot', 'ask', 'explain', 'no'].includes(a.do)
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
        // The product first and the people next, before any plan, is one goal.
        c = { ...START, budget: c.budget, prices: c.prices, ready: c.ready, goal: c.goal?.topics.length && !c.budget && !/\b(?:not|actually|instead)\b/i.test(a.goal.text) ? join(c.goal, a.goal) : a.goal }
        notes.push({ say: 'goal' })
        break
      case 'set_budget':
      case 'change_budget': {
        if (a.do === 'set_budget' && a.rupees === c.budget) {
          notes.push({ say: 'budget_same' })
          break
        }
        const now = a.do === 'set_budget' ? a.rupees : a.percent ? (c.budget ?? 0) * (1 + a.percent / 100) : (c.budget ?? 0) + a.by
        if (now <= 0) {
          notes.push({ say: 'cannot', why: 'budget' })
          c = { ...c, asked: { about: 'budget' } }
        }
        else {
          const gst = a.do === 'set_budget' && a.gst
          c = { ...c, budget: gst ? Math.floor(now / 1.18 / 500) * 500 : Math.round(now / 100) * 100 }
          notes.push({ say: 'budget' })
          if (gst) notes.push({ say: 'gst', rupees: now })
        }
        break
      }
      case 'set_prices': {
        const ok = Object.entries(a.prices).filter(([k, p]) => known(k) && p > 0)
        c = { ...c, prices: { ...c.prices, ...Object.fromEntries(ok) }, quotes: Object.fromEntries(Object.entries(c.quotes).filter(([k]) => !ok.some(([x]) => x === k))) }
        notes.push({ say: 'prices', codes: ok.map(([k]) => k), unsure: [...a.unsure, ...Object.keys(a.prices).filter((k) => !known(k))] })
        break
      }
      case 'make_plan':
      case 'open_prices':
        c = { ...c, ready: a.do === 'make_plan' }
        if (a.do === 'make_plan') notes.push({ say: 'goal' })
        break
      case 'remove':
        c = { ...c, removed: [...new Set([...c.removed, a.code])], locked: unlock(a.code), prices: a.forget ? Object.fromEntries(Object.entries(c.prices).filter(([k]) => k !== a.code)) : c.prices, quotes: dropQuote(a.code), over: without(c.over, a.code) }
        notes.push({ say: 'removed', code: a.code })
        break
      case 'lock':
      case 'add':
        if (!fits(a.code)) {
          notes.push({ say: 'not_this_goal', code: a.code })
          break
        }
        if (a.do === 'lock' && a.videos !== undefined) {
          const allowed = oneOnly(known(a.code)!) ? 1 : 3
          if (a.videos < 1 || a.videos > allowed) {
            notes.push({ say: 'quote_videos', code: a.code, allowed })
            break
          }
          c = { ...c, quotes: c.quotes[a.code]?.videos === a.videos ? c.quotes : dropQuote(a.code) }
        }
        if (a.do === 'add' && outcomeHas(a.code)) {
          notes.push({ say: 'already_in', code: a.code })
          break
        }
        put(a.code, a.do === 'lock' ? (a.videos ?? videosNow(a.code)) : 0, a.do === 'lock' ? 'locked' : 'added')
        break
      case 'unlock':
        c = { ...c, locked: unlock(a.code) }
        notes.push({ say: 'unlocked', code: a.code })
        break
      case 'swap':
        if (!known(a.in) || !fits(a.in)) notes.push({ say: known(a.in) ? 'not_this_goal' : 'unknown_creator', code: a.in })
        else {
          swapIn(a.in, a.out)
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
      case 'allow_share':
        c = { ...c, over: [...new Set([...c.over, a.code])] }
        put(a.code, a.videos ?? 0, 'added')
        break
      case 'set_count': {
        const most = a.most ?? (outcomeRows() || RULES.most) - 1
        c = { ...c, most: Math.min(RULES.most, Math.max(RULES.min, most)) }
        notes.push({ say: 'count', most })
        break
      }
      case 'only_big':
        c = { ...c, big: a.from, small: null }
        notes.push({ say: 'only_big', from: a.from })
        break
      case 'only_small':
        c = { ...c, small: a.on ? SMALL : null, big: null }
        notes.push({ say: a.on ? 'small_on' : 'small_off' })
        break
      case 'add_small': {
        const o = outcome(c, file)
        if (o.kind !== 'plan') break
        const inside = o.plan.rows.map((r) => r.creator.code)
        const best = fitting(c.goal!, file).list
          .filter((x) => x.followers < SMALL && !inside.includes(x.code) && !c.removed.includes(x.code) && x.code !== a.out)
          .map((x) => ({ code: x.code, views: whyNot(x.code, c, file, o.plan)?.hers?.planViews ?? 0 }))
          .sort((x, y) => y.views - x.views)[0]
        if (!best?.views) notes.push({ say: 'no_small' })
        else {
          swapIn(best.code, a.out)
        }
        break
      }
      case 'explain':
        notes.push({ say: 'explain', what: a.what, code: a.code })
        break
      case 'approve':
        c = { ...c, approved: true }
        notes.push({ say: 'approved' })
        break
      case 'cannot':
        notes.push({ say: 'cannot', why: a.why })
        if (a.why === 'who') c = { ...c, asked: { about: 'who', then: 'why_not' } }
        if (a.why === 'budget') c = { ...c, asked: { about: 'budget' } }
        break
      case 'ask':
        c = { ...c, asked: { about: 'lakh', code: a.code, number: a.number } }
        notes.push({ say: 'ask_quote', code: a.code, number: a.number })
        break
      case 'set_quote':
        c = quote(a.code, a.total, a.videos, a.each)
        break
      case 'no':
        notes.push({ say: 'no' })
        break
      case 'undo':
        notes.push({ say: 'undo_empty' })
        break
    }
  }
  return { next: c, notes }
}

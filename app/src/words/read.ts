// The rules reader: plain words in, a fixed list of actions out.
// It also stands in whenever the language model is away.
import { codes } from './codes'
import { readAvoid, readGoal, type Goal } from './goal'
import { amounts, unclear } from './money'

export type Action =
  | { do: 'set_goal'; goal: Goal }
  | { do: 'set_budget'; rupees: number }
  | { do: 'change_budget'; by: number; percent?: number }
  | { do: 'set_quote'; code: string; total: number; videos: number | null }
  | { do: 'add' | 'remove' | 'lock' | 'unlock' | 'why_not' | 'why'; code: string }
  | { do: 'swap'; out: string | null; in: string }
  | { do: 'avoid_topic'; topic: string }
  | { do: 'how_sure' | 'check_numbers'; code: string | null }
  | { do: 'undo' | 'approve' | 'rest_to_you' }
  | { do: 'ask'; about: 'quote'; code: string; number: number }
  | { do: 'cannot'; why: 'ad_rights' | 'who' | 'unknown' | 'budget' }

/** What we last asked, so a one word answer makes sense. */
export type Asked = { about: 'videos'; code: string; total: number; plan: number } | { about: 'lakh'; code: string; number: number }

export interface Context {
  asked?: Asked | null
  known: (topic: string) => boolean
  hasPlan: boolean
  /** Codes in the plan, highest spend first. */
  plan: string[]
  /** The creator last spoken about. */
  last: string | null
}

const BUDGET = /\bbudget\b|\bbajat\b|\bspend(?:ing)?\b|\btotal\b/i
const WHY_NOT = /\bwhy\s+not\b|\bwhy\s+(?:is|isn'?t|was|wasn'?t|did\s*n.t)\b.*\b(?:not|out|missing|n't)\b|\bkyu?n?\s+nah?i\b|\bwhat about\b/i
const WHY = /\bwhy\b|\bkyu?n?\b/i
const REMOVE = /\b(?:drop|remove|take out|leave out|hata\s*o?|hatao|nikal\w*|without)\b/i
const LOCK = /\b(?:keep|lock|must have|insist|rakho|rakhna|pakka)\b/i
const ADD = /\b(?:add|include|put in|daal\w*|bring back|want)\b/i
const QUOTE = /\b(?:says?|saying|said|asks?|asking|quot\w+|wants?|final|last|bola|bol (?:raha|rahi)|maang\w*|charg\w+|includes?|for)\b/i
const SURE = /\bhow sure\b|\bsure (?:are|about)\b|\bconfident\b|\bpakka hai\b|\bkitna sure\b/i
const ODD = /\b(?:is (?:she|he|this|it)|are they)\b.*\b(?:fake|real|genuine)\b|\bnumbers? (?:look|seem)|\bfake\b/i

function videosIn(t: string): number | null {
  const m = t.match(/\b(\d|one|two|three|ek|do|teen)\s*(?:videos?|reels?|posts?)\b/i)
  if (!m) return null
  const w: Record<string, number> = { one: 1, ek: 1, two: 2, do: 2, three: 3, teen: 3 }
  return w[m[1]!.toLowerCase()] ?? Number(m[1])
}

/** Splits "Cut to 6 lakh, drop the biggest, keep her" but never inside ₹6,00,000. */
const parts = (t: string) =>
  t.split(/(?<!\d),|,(?!\d)|[;\n?!]|\.(?!\d)|\b(?:and then|and also|then|phir|aur (?=drop|hata|keep|cut|remove|add)|and (?=drop|keep|cut|remove|add|why|lock|take))\b/i).map((s) => s.trim()).filter(Boolean)

export function read(text: string, ctx: Context): Action[] {
  const t = text.trim().replace(/\b(this|that) creator\s*[?,:]?\s*(?=creator\s*\d|c\d)/i, '')
  if (!t) return []
  if (!ctx.hasPlan) return first(t, ctx)

  const answer = ctx.asked && answered(t, ctx.asked)
  if (answer) return answer

  // A whole new goal in the middle of a plan.
  const fresh = readGoal(t, ctx.known)
  if (/\b(?:launch\w*|promot\w*|new (?:goal|campaign|brief)|instead we)\b/i.test(t) && fresh.topics.length) return first(t, ctx)

  const out: Action[] = []
  let last = ctx.last
  let pending = ''
  for (const p of parts(t)) {
    const got = one(pending ? `${pending} ${p}` : p, { ...ctx, last })
    if (got.length) {
      // "drop the biggest, keep her": her is whoever we spoke about before, not the one just dropped.
      for (const a of got) if ('code' in a && a.code && a.do !== 'remove') last = a.code
      out.push(...got)
      pending = ''
    } else pending = /\bcreators?\b|\bC\d/i.test(p) ? p : ''
  }
  // Ad rights are heard but never priced.
  if (/\b(?:ad rights|usage rights|boosting|whitelist\w*)\b/i.test(t)) out.push({ do: 'cannot', why: 'ad_rights' })
  return out.length ? out : [{ do: 'cannot', why: 'unknown' }]
}

function answered(t: string, q: Asked): Action[] | null {
  if (t.length > 40 || codes(t).length || BUDGET.test(t)) return null
  if (q.about === 'lakh') {
    if (/^\s*(?:yes|yeah|yep|haan?|ha|ji|right|correct|lakhs?|l)\b/i.test(t)) return [{ do: 'set_quote', code: q.code, total: Math.round(q.number * 1e5), videos: null }]
    const a = amounts(t)[0]
    return a ? [{ do: 'set_quote', code: q.code, total: a.rupees, videos: videosIn(t) }] : null
  }
  if (amounts(t).length) return null
  const n = /\b(?:all|both|dono|sab)\b/i.test(t) ? q.plan : videosIn(t) ?? { one: 1, ek: 1, two: 2, do: 2, three: 3, teen: 3, single: 1 }[t.toLowerCase().match(/\b(one|ek|two|do|three|teen|single)\b/)?.[1] ?? ''] ?? Number(t.match(/^\W*([123])\W*$/)?.[1] ?? 0)
  return n ? [{ do: 'set_quote', code: q.code, total: q.total, videos: n }] : null
}

function first(t: string, ctx: Context): Action[] {
  const out: Action[] = []
  const goal = readGoal(t, ctx.known)
  if (goal.topics.length || !ctx.hasPlan) out.push({ do: 'set_goal', goal })
  const a = amounts(t)
  const near = a.find((x) => BUDGET.test(t.slice(Math.max(0, x.start - 18), x.end + 14))) ?? a[a.length - 1]
  if (near) out.push({ do: 'set_budget', rupees: near.rupees })
  return out
}

function who(t: string, ctx: Context): string[] {
  const named = codes(t)
  if (named.length) return named
  if (/\b(?:biggest|most expensive|costliest|highest|top one|sabse (?:mehn?ga|bada))\b/i.test(t)) return ctx.plan.slice(0, 1)
  if (/\b(?:cheapest|smallest|sabse sasta)\b/i.test(t)) return ctx.plan.slice(-1)
  if (/\b(?:her|him|she|he|them|this one|that one|this creator|that creator|usko|use|isko|uska)\b/i.test(t) && ctx.last) return [ctx.last]
  return []
}

function one(t: string, ctx: Context): Action[] {
  const money = amounts(t)
  const people = who(t, ctx)

  if (/\b(?:undo|go back|wapas|revert)\b/i.test(t)) return [{ do: 'undo' }]
  if (SURE.test(t)) return [{ do: 'how_sure', code: people[0] ?? null }]
  if (ODD.test(t)) return [{ do: 'check_numbers', code: people[0] ?? ctx.last }]

  const swap = t.match(/\b(?:swap|replace|instead of)\b/i)
  if (swap && people.length >= 2) {
    const turned = /\binstead of\b/i.test(t)
    return [{ do: 'swap', out: people[turned ? 1 : 0]!, in: people[turned ? 0 : 1]! }]
  }

  if (WHY_NOT.test(t)) return people.length ? people.map((code) => ({ do: 'why_not', code })) : [{ do: 'cannot', why: 'who' }]
  if (WHY.test(t) && people.length) return people.map((code) => ({ do: 'why', code }))

  // Budget, before prices: "cut the budget to ₹6,00,000", "budget 6 lakh ho gaya", "cut to 6 lakh", "cut it by 20%".
  const cut = /\b(?:cut|reduce|lower|less|kam)\b/i.test(t)
  const raise = /\b(?:raise|increase|add|more|extra|badha\w*)\b/i.test(t)
  const pc = t.match(/(\d{1,2}(?:\.\d+)?)\s*(?:%|percent)/i)
  if (pc && (cut || raise) && !people.length) return [{ do: 'change_budget', by: 0, percent: (cut ? -1 : 1) * Number(pc[1]) }]
  if (money.length && !people.length && (cut || raise) && /\bby\b/i.test(t)) return [{ do: 'change_budget', by: (cut ? -1 : 1) * money[0]!.rupees }]
  if (money.length && !codes(t).length && (BUDGET.test(t) || cut || raise || /\b(?:only|now|sirf|bas|ab)\b/i.test(t))) return [{ do: 'set_budget', rupees: money[0]!.rupees }]
  if (BUDGET.test(t) && !money.length && !people.length && (cut || raise)) return [{ do: 'cannot', why: 'budget' }]

  if (REMOVE.test(t) && people.length) return people.map((code) => ({ do: 'remove', code }))

  if (people.length && money.length) {
    return [{ do: 'set_quote', code: people[0]!, total: money[0]!.rupees, videos: videosIn(t) }]
  }
  if (money.length && ctx.last && (QUOTE.test(t) || videosIn(t))) return [{ do: 'set_quote', code: ctx.last, total: money[0]!.rupees, videos: videosIn(t) }]
  const odd = unclear(t)
  const target = people[0] ?? ctx.last
  if (odd !== null && target && QUOTE.test(t)) return [{ do: 'ask', about: 'quote', code: target, number: odd }]

  if (/\b(?:un ?lock|let go)\b/i.test(t) && people.length) return people.map((code) => ({ do: 'unlock', code }))
  if (LOCK.test(t)) {
    const n = t.match(/\bthese (\d|four|all)\b/i)
    const all = n ? ctx.plan.slice(0, n[1] === 'four' ? 4 : n[1] === 'all' ? 8 : Number(n[1])) : people
    if (all.length) return all.map((code) => ({ do: 'lock', code }))
  }
  if (/\bbaaki\b|\byou decide\b|\bthe rest\b/i.test(t)) return [{ do: 'rest_to_you' }]
  const avoid = readAvoid(t)
  if (avoid.length) return avoid.filter(ctx.known).map((topic) => ({ do: 'avoid_topic', topic }))
  if (ADD.test(t) && people.length) return people.map((code) => ({ do: 'add', code }))
  if (/\b(?:approve|looks good|go ahead|final kar\w*|done|theek hai)\b/i.test(t)) return [{ do: 'approve' }]
  return []
}

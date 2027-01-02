// The rules reader: plain words in, a fixed list of actions out.
// It also stands in whenever the language model is away.
import { codes } from './codes'
import { readAvoid, readGoal, type Goal } from './goal'
import { amounts, unclear } from './money'

/** Questions and pushback we answer from the plan's own numbers. */
export type Explain = 'famous' | 'more_views' | 'riskiest' | 'flop' | 'price' | 'simple' | 'sales' | 'views_fell' | 'left_over' | 'ready' | 'worst'

export type Action =
  | { do: 'set_goal'; goal: Goal }
  | { do: 'set_budget'; rupees: number; gst?: boolean }
  | { do: 'change_budget'; by: number; percent?: number }
  | { do: 'set_prices'; prices: Record<string, number>; unsure: string[] }
  | { do: 'make_plan' | 'open_prices' }
  | { do: 'set_quote'; code: string; total: number; videos: number | null; each?: boolean }
  | { do: 'lock'; code: string; videos?: number }
  | { do: 'add' | 'unlock' | 'why_not' | 'why'; code: string }
  | { do: 'remove'; code: string; forget?: boolean }
  | { do: 'allow_share'; code: string; videos?: number }
  | { do: 'set_count'; most: number | null }
  | { do: 'only_big'; from: number | null }
  | { do: 'swap'; out: string | null; in: string }
  | { do: 'only_small'; on: boolean }
  | { do: 'add_small'; out: string | null }
  | { do: 'avoid_topic'; topic: string }
  | { do: 'how_sure' | 'check_numbers'; code: string | null }
  | { do: 'explain'; what: Explain; code: string | null }
  | { do: 'undo' | 'approve' | 'rest_to_you' | 'no' }
  | { do: 'ask'; about: 'quote'; code: string; number: number }
  | { do: 'cannot'; why: 'ad_rights' | 'who' | 'unknown' | 'budget' }

/** What we last asked, so a one word answer makes sense. */
export type Asked =
  /** next: other quotes from the same message that wait for the same question. */
  | { about: 'videos'; code: string; total: number; plan: number; next?: { code: string; total: number; plan: number }[] }
  | { about: 'lakh'; code: string; number: number }
  | { about: 'who'; then: 'why_not' | 'why' }
  | { about: 'budget' }
  | { about: 'yes'; then: Action[] }

export interface Context {
  asked?: Asked | null
  known: (topic: string) => boolean
  hasPlan: boolean
  /** The goal and the budget are known and we are asking for prices. */
  pricing?: boolean
  /** Codes in the plan, highest spend first. */
  plan: string[]
  /** The creator last spoken about. */
  last: string | null
  /** Creators the manager took out, latest last. */
  removed?: string[]
  /** True when the forecast file has this creator. */
  exists?: (code: string) => boolean
}

const BUDGET = /\bbudget\b|\bbajat\b|\bspend(?:ing)?\b|\btotal\b/i
const SHOULD_BE = /\b(?:make it|take it|set it|keep it at|back to|kar ?do|karo|kar|kardo|now|only|sirf|bas|ab|actually|have)\b/i
const WHY_NOT = /\bwhy\s+not\b|\bwhy\s+(?:is|isn'?t|was|wasn'?t|did\s*n.t)\b.*\b(?:not|out|missing|n't)\b|\bkyu?n?\s+nah?i\b|\bwhat about\b/i
const WHY = /\bwhy\b|\bkyu?n?\b/i
const REMOVE = /\b(?:drop|remove|take out|leave out|kick|get rid of|leave (?:him|her|them|it)\b|touch|hata\w*|nikaa?l\w*|without)\b/i
const LOCK = /\b(?:keep|lock|must have|insist|rakho|rakhna|rakh|pakka|stays?)\b/i
const ADD = /\b(?:add|include|put in|put|use|take|daal\w*|bring|wapas|want|lao|le lo)\b/i
const QUOTE = /\b(?:says?|saying|said|asks?|asking|asked|quot\w+|wants?|final|last|bola|bol(?:a|i|e)?|bol (?:raha|rahi|rahe)|maang\w*|charg\w+|includes?|agreed?|settled?|offer\w*|deal|will do)\b/i
const SWAP = /\b(?:swap|replace|change|badlo|badal\w*|instead of|jagah)\b/i
const NOT = /\b(?:don'?t|do not|dont|never|mat|nahi|not|no need to|nah|can'?t|cannot|won'?t|(?:should|would|could)n'?t)\b/i
const FEWER = /\b(?:fewer|less|kam) (?:people|creators|log|names)\b|\bmake it smaller\b|\b(?:only|just|sirf|max\w*|at most)\s+(\d|three|four|five|six|seven|eight)\s+(?:people|creators|names|log)\b/i
const SURE = /\bhow sure\b|\bsure (?:are|about)\b|\bconfident\b|\bpakka hai\b|\bkitna sure\b|\bguarantee\b/i
const ODD = /\b(?:is (?:she|he|this|it)|are they)\b.*\b(?:fake|real|genuine)\b|\bnumbers? (?:look|seem)|\bfake\b|\bgenuine\b/i
const CUT = /\b(?:cut|reduce|lower|less|kam|ghata\w*)\b/i
const RAISE = /\b(?:raise|increase|more|extra|badha\w*)\b/i
const SMALL = /\b(?:small(?:er)?|chh?ot[aei]|micro|nano)\b/i
const FAMOUS = /\b(?:famous|celebrit\w+|celebs?|popular|well ?known|big (?:name|face|star|creator)|bad[ae] (?:naam|creator|chehra)|bigger|biggest (?:creator|name|star)|more followers)\b/i
const APPROVE = /\b(?:approved?|looks (?:good|great|fine)|go ahead|final(?:i[sz]e|ise)?(?: it| this| kar\w*| hai)?$|lock (?:it|this|the plan)|book (?:it|them)|done|theek hai|confirm(?:ed)?|perfect|ship it|go with (?:it|this))\b/i
const PRICE = /\bmeh\w{0,2}ng\w*|\bmahang\w*|\bexpensive\b|\bcostly\b|\btoo much\b|\bfor less\b|\bcheaper\b|\bsasta\b|\bsaste\b|\bnegotiat\w*|\bbargain\b|\bdiscount\b|\bhow much (?:should|do|to)\b|\bhow much\b|\bwhat (?:should|do) (?:i|we) (?:offer|pay)\b/i
const WITH_GST = /\b(?:incl\w*|with)\b.{0,8}\bgst\b|\bgst\b.{0,8}\b(?:incl\w*|ke saath)\b/i
const EACH = /\beach\b|\b(?:per|a|an|har)\s+(?:video|reel|post|haul|review|vlog|explainer|tutorial)\b|\bapiece\b|\/\s*video/i

function videosIn(t: string): number | null {
  const m = t.match(/\b(\d+|one|two|three|ek|do|teen)\s*(?:videos?|reels?|posts?|hauls?|reviews?|vlogs?|explainers?|tutorials?)\b/i)
  if (!m) return null
  const w: Record<string, number> = { one: 1, ek: 1, two: 2, do: 2, three: 3, teen: 3 }
  return w[m[1]!.toLowerCase()] ?? Number(m[1])
}

/** A piece that can stand as its own request. */
const acts = (t: string) =>
  [BUDGET, WHY, REMOVE, LOCK, ADD, QUOTE, SURE, ODD, CUT, RAISE, SMALL, FAMOUS, APPROVE, PRICE, SWAP, FEWER, /\bflops?\b|\brisk|\bsafer?\b|\bhal(?:f|ve)\b|^\s*not\s/i].some((r) => r.test(t)) || readAvoid(t).length > 0 || amounts(t).length > 0

/** "drop 47 and 45": a bare number that is a creator reads as one. Counts, prices and dates do not. */
function nameThem(t: string, ctx: Context): string {
  const near = new Set([...ctx.plan, ...(ctx.removed ?? []), ...(ctx.last ? [ctx.last] : [])])
  const code = (n: string) => `C${n.padStart(3, '0')}`
  let listed = false
  return t.replace(/(₹\s*|\brs\.?\s*|[\d.,-])?\b(\d{1,3})\b(?!\s*(?:%|percent|k\b|l\b|cr|lakh|lac|lkh|thousand|hazaa?r|videos?|reels?|posts?|hauls?|reviews?|vlogs?|explainers?|tutorials?|days?|din|creators?|people|log|names|more|small|big|followers?|months?|weeks?))(?![.,]\d)/gi, (all, before, n, at: number) => {
    const left = t.slice(0, at)
    const right = t.slice(at + all.length)
    if (before || !(ctx.exists?.(code(n)) ?? near.has(code(n)))) return (listed = false), all
    if (/\b(?:creators?|c)\s*(?:no\.?|number|_|-|#)?\s*0*$/i.test(left) || /#\s*$/.test(left)) return (listed = true), all
    const follows = listed && /\d\s*(?:,|and|aur|&|or)\s*$/i.test(left)
    const verb = /\b(?:drop|remove|keep|lock|add|use|swap|replace|hatao|hata|rakho|not|touch|pick(?:ed)?|choose|chose|include|put|take|bring|is|for|with|aur|and|actually|can|if|ok|but|bola|of)\s*$/i.test(left)
    const speaks = /^\s*(?:ne|ko|ka|ki|ke|wants?|says?|said|now|asks?|asking|asked|agreed?|quot\w+|will|and \d+ (?:both|want)|wapas|back|hata\w*|for|flops?|fails?)\b/i.test(right) || (/\bcan\s*$/i.test(left) && /^\s*(?:do|come|go)\b/i.test(right))
    const swapTo = SWAP.test(left) && /\b(?:for|with|to|se|of)\s*$/i.test(left)
    const ok = follows || speaks || swapTo || (near.has(code(n)) && (verb || left.trim() === '')) || (verb && !/\b(?:for|with|is|and|aur|ok|can|but|of)\s*$/i.test(left)) || (/\b(?:settled|agreed)\b/i.test(left) && /\bwith\s*$/i.test(left))
    listed = ok
    return ok ? `Creator ${n}` : all
  })
}

const named = (t: string) => codes(t).length > 0
const onlyNames = (t: string) => named(t) && !/[a-z]{3,}/i.test(t.replace(/\bcreators?\b|\band\b|\baur\b|\bboth\b|\bplease\b|\bpls\b|\balso\b/gi, ''))

/** Splits "Cut to 6 lakh, drop the biggest, keep her" but never inside ₹6,00,000, "47, 45 and 44" or "2 videos, 90k each". */
function parts(t: string): string[] {
  const out: string[] = []
  const joined = t.replace(/\b(crores?|cr|lakhs?|lacs?|l)\s+(?:and|aur)\s+(?=[\d.]+\s*(?:lakhs?|lacs?|k\b|thousand|hazaa?r))/gi, '$1 ')
  for (const clause of joined.split(/(?<!\d),|,(?!\d)|[;\n?!:]|\.(?!\d)|(?<!\bwhy\s+)(?=\bnot\s+creators?\s*\d)|\b(?:and then|and also|then|phir|but|lekin|magar)\b/i)) {
    for (const [i, piece] of clause.split(/\b(?:and|aur)\b(?!\s*(?:a\s+)?half\b|\s+(?:badha|zyada|add|daal))/i).entries()) {
      const p = piece.trim()
      if (!p) continue
      const before = out.at(-1)
      const detail = before !== undefined && named(before) && !named(p) && !/\bbudget\b/i.test(p) && !REMOVE.test(before) && !REMOVE.test(p) && !LOCK.test(p) && !SHOULD_BE.test(p) && !(amounts(before).length && amounts(p).length) && (!!videosIn(p) || (amounts(p).length > 0 && EACH.test(p)))
      if (before !== undefined && (onlyNames(p) || detail || onlyNames(before) || (i > 0 && (!acts(p) || !acts(before))))) out[out.length - 1] = `${before} and ${p}`
      else out.push(p)
    }
  }
  return out
}

export function read(text: string, ctx: Context): Action[] {
  const said = text.trim().replace(/\b(this|that) creator\s*[?,:]?\s*(?=creator\s*\d|c\d)/i, '')
  if (!said) return []
  if (!ctx.hasPlan) return (ctx.pricing && pricing(said, ctx)) || first(said, ctx)

  // Said of everyone at once, or of the office: not our budget.
  if (amounts(said).length && !named(said) && /\b(?:pay|give|offer)\s+(?:everyone|everybody|all|them all|sab)\b|\bteam\b.*\bcost/i.test(said)) return [{ do: 'cannot', why: 'unknown' }]
  const answer = ctx.asked && answered(said, ctx.asked)
  if (answer) return answer
  const asking = /\?/.test(said) || /\bkya\b/i.test(said)
  const t = nameThem(said, ctx)
    // Only the new number counts: "from 10 lakh to 12 lakh", "1.2 lakh, not 1.5 lakh".
    .replace(/\bfrom\s+₹?\s*[\d.,]+\s*(?:lakhs?|lacs?|l|k|crores?|cr|thousand)?\s+(?=to\s+₹?\s*\d)/gi, '')
    .replace(/(\d\s*(?:lakhs?|lacs?|l|k)?)\s*,?\s*not\s+₹?\s*[\d.,]+\s*(?:lakhs?|lacs?|l|k|thousand)?\b/gi, '$1')
  // Rules we do not have, and sentences that say who stays, not who goes. Better to ask than to do the opposite.
  if (/\b(?:all|every\s?one|everybody|sab)\b.*\b(?:but|except)\b/i.test(t)) return [{ do: 'cannot', why: 'unknown' }]
  if (amounts(t).length && !named(t) && /\b(?:per|each|every|har)\s+(?:creator|person)\b|\balready\s+spent\b/i.test(t)) return [{ do: 'cannot', why: 'unknown' }]
  // A question about a step is not the step.
  if (/^\s*(?:so\s+|ok\s+)?(?:should|shall|must)\s+(?:i|we)\b/i.test(t) && !amounts(t).length) {
    return codes(t).length ? codes(t).map((code) => ({ do: ctx.plan.includes(code) ? 'why' : 'why_not', code })) : [{ do: 'explain', what: 'riskiest', code: null }]
  }

  // A whole new goal, or a correction to it, in the middle of a plan.
  const fresh = readGoal(t, ctx.known)
  const product = fresh.topics.some((x) => x !== 'student')
  if (fresh.topics.length && !named(t) && (/\b(?:launch\w*|promot\w*|new (?:goal|campaign|brief)|instead we)\b/i.test(t) || (product && /\b(?:it is|it's|its|this is|product|goal|campaign|brief)\b.*|\bnot\s+\w+\s*$/i.test(t) && !LOCK.test(t) && !REMOVE.test(t)))) return first(t, ctx)
  if (NO.test(t) && t.length < 12 && !acts(t)) return [{ do: 'no' }]

  const out: Action[] = []
  let last = ctx.last
  let gone: string | null = null
  let about = false
  let pending = ''
  for (const p of parts(t)) {
    // "drop 47, no wait keep him": him is the one just dropped.
    if (/\b(?:no wait|wait|ruko|sorry)\b/i.test(p) && gone) last = gone
    // What we offered is not what they asked.
    if (/\b(?:i|we|maine|humne)\s+(?:\w+\s+)?(?:offer\w*|said|told|bola)\b|^\s*told\b/i.test(p) && !/\b(?:agreed?|settled?)\b/i.test(p)) {
      if (codes(p)[0]) last = codes(p)[0]!
      about = true
      continue
    }
    const prev = out.at(-1)
    if (/^not\s+creators?\s*\d/i.test(p) && !amounts(p).length && prev) {
      for (const code of codes(p)) out.push({ do: prev.do === 'remove' ? 'lock' : 'remove', code })
      continue
    }
    const got = one(pending ? `${pending} ${p}` : p, { ...ctx, last }, about || named(p))
    if (got.length) {
      for (const a of got) {
        // "drop the biggest, keep her": her is whoever we spoke about before, not the one just dropped.
        if (a.do === 'remove') gone = a.code
        else if ('code' in a && a.code) last = a.code
      }
      if (named(p)) about = true
      for (const a of got) {
        // A later word on the same person wins, and the same question is answered once.
        const i = out.findIndex((x) => (a.do === 'lock' && x.do === 'remove' && x.code === a.code) || (a.do === 'set_quote' && x.do === 'set_quote' && x.code === a.code) || JSON.stringify(x) === JSON.stringify(a))
        if (i >= 0) out.splice(i, 1)
        out.push(a)
      }
      pending = ''
    } else pending = /\bcreators?\b|\bC\d/i.test(p) ? p : ''
  }
  // Ad rights are heard but never priced.
  if (/\b(?:ad rights|usage rights|boosting|whitelist\w*)\b/i.test(t)) out.push({ do: 'cannot', why: 'ad_rights' })
  // "Looks good but drop 14" is not an approval. "Cut to 6 lakh and approve" approves last.
  // Nor is a question, or "theek hai" after a price.
  const priced = out.some((a) => a.do === 'set_quote' || a.do === 'ask')
  const ok = priced || asking ? [] : out.filter((a) => a.do === 'approve')
  const leaves = out.some((a) => a.do === 'remove')
  const rest = out.filter((a) => a.do !== 'approve' && !(leaves && a.do === 'explain' && a.what === 'price'))
  if (!rest.length && asking && out.length) return [{ do: 'explain', what: 'ready', code: null }]
  const all = rest.length ? [...rest, ...(ok.length && !/\b(?:but|lekin|magar)\b/i.test(t) ? ok.slice(0, 1) : [])] : ok.slice(0, 1)
  return all.length ? all : [{ do: 'cannot', why: 'unknown' }]
}

const YES = /^\s*(?:yes|yeah|yep|yup|haa?n?|ha|ji|ok(?:ay)?|sure|right|correct|do it|kar ?do|go ahead|please)\b/i
const NO = /^\s*(?:no|nope|nah?i?|mat|leave it|rehne do|skip)\b/i

function answered(t: string, q: Asked): Action[] | null {
  const people = codes(t.replace(/^\s*#?(\d{1,3})\s*$/, 'Creator $1'))
  if (q.about === 'who') return people.length && t.length < 40 && !acts(t) ? people.map((code) => ({ do: q.then, code })) : null
  if (q.about === 'budget') {
    if (t.length > 45 && !BUDGET.test(t)) return null
    const a = amounts(t)[0]?.rupees ?? (t.length < 20 && unclear(t) !== null ? unclear(t)! * 1e5 : null)
    return a && !codes(t).length ? [{ do: 'set_budget', rupees: a }] : null
  }
  if (t.length > 40 || codes(t).length || BUDGET.test(t)) return null
  if (q.about === 'yes') return YES.test(t) ? q.then : NO.test(t) && t.length < 16 ? [{ do: 'no' }] : null
  if (q.about === 'lakh') {
    if (YES.test(t) || /^\s*(?:lakhs?|l)\b/i.test(t)) return [{ do: 'set_quote', code: q.code, total: Math.round(q.number * 1e5), videos: null }]
    const a = amounts(t)[0]
    return a ? [{ do: 'set_quote', code: q.code, total: a.rupees, videos: videosIn(t), ...(EACH.test(t) ? { each: true } : {}) }] : null
  }
  if (amounts(t).length) return null
  if (EACH.test(t)) return [{ do: 'set_quote', code: q.code, total: q.total, videos: q.plan, each: true }]
  const n = /\b(?:all|both|dono|sab|total)\b/i.test(t) ? q.plan : videosIn(t) ?? { one: 1, ek: 1, two: 2, do: 2, three: 3, teen: 3, single: 1 }[t.toLowerCase().match(/\b(one|ek|two|do|three|teen|single)\b/)?.[1] ?? ''] ?? Number(t.match(/^\W*([123])\W*$/)?.[1] ?? 0)
  return n ? [{ do: 'set_quote', code: q.code, total: q.total, videos: n }] : null
}

/** Prices for several people at once: "39 1.2L, 47 90k" or one on each line. A number that could be lakh or rupees is asked about, never guessed. */
export function pricesIn(text: string, exists: (code: string) => boolean): { prices: Record<string, number>; unsure: string[] } {
  const prices: Record<string, number> = {}
  const unsure: string[] = []
  const re = /(?:\bcreators?|\bc|#)?\s*#?0*(\d{1,3})(?![\d.])\s*(?:[:=,|\-\u2013\u2014]|\t|\b(?:is|at|for|asks?|asked|wants?|says?|said|ne|final|quoted)\b)?\s*((?:₹|\brs\.?)?\s*\d+(?:,\d{2,3})*(?:\.\d+)?(?:[ \t]*(?:lakhs?|lacs?|l|k|thousand|crores?|cr)\b)?)(?![\d.])(?![ \t]*(?:videos?|people|creators?|followers?|%))/gi
  for (const m of text.matchAll(re)) {
    const code = `C${m[1]!.padStart(3, '0')}`
    // Inside another number, like the 20 of 1,20,000.
    if (!exists(code) || (/^\d/.test(m[0]) && /[\d.,]$/.test(text.slice(0, m.index)))) continue
    const p = priceOf(m[2]!)
    if (p) prices[code] = p
    else unsure.push(code)
  }
  return { prices, unsure: unsure.filter((c) => !(c in prices)) }
}
/** One typed price. Null when it is empty or could mean two things. */
export function priceOf(text: string): number | null {
  const t = text.trim()
  const n = amounts(t)[0]?.rupees ?? (/^\d{3,}$/.test(t) ? Number(t) : 0)
  return n >= 500 && n <= 50_000_000 ? n : null
}

function pricing(t: string, ctx: Context): Action[] | null {
  const got = pricesIn(t, (c) => !!ctx.exists?.(c))
  const go = /\b(?:make|show|build|give me|banao)\b.*\bplan\b|\bplan\s+(?:now|banao|karo)\b|^\s*(?:done|go|ready|that'?s all|bas|skip the rest|ho gaya)\b/i.test(t)
  const out: Action[] = Object.keys(got.prices).length || got.unsure.length ? [{ do: 'set_prices', ...got }] : []
  if (!out.length && REMOVE.test(t) && !NOT.test(t) && codes(nameThem(t, ctx)).length) return codes(nameThem(t, ctx)).map((code) => ({ do: 'remove', code }))
  if (go) out.push({ do: 'make_plan' })
  return out.length ? out : null
}

function first(t: string, ctx: Context): Action[] {
  const out: Action[] = []
  const goal = readGoal(t, ctx.known)
  if (goal.topics.length || !ctx.hasPlan) out.push({ do: 'set_goal', goal })
  const a = amounts(t)
  const near = a.find((x) => BUDGET.test(t.slice(Math.max(0, x.start - 18), x.end + 14))) ?? a[a.length - 1]
  if (near) out.push({ do: 'set_budget', rupees: near.rupees, ...(WITH_GST.test(t) ? { gst: true } : {}) })
  else if (BUDGET.test(t) || ctx.asked?.about === 'budget') {
    const n = unclear(t)
    if (n && !/\b(?:year|age|saal)/i.test(t)) out.push({ do: 'set_budget', rupees: n * 1e5 })
  }
  return out
}

function who(t: string, ctx: Context): string[] {
  if (named(t)) return codes(t)
  if (/\b(?:biggest|most expensive|costliest|priciest|highest|top one|sabse (?:meh\w{0,2}nga|bada))\b/i.test(t)) return ctx.plan.slice(0, 1)
  if (/\b(?:cheapest|smallest|sabse (?:sasta|chh?ota))\b/i.test(t)) return ctx.plan.slice(-1)
  if (/\b(?:her|him|she|he|them|they|this one|that one|this creator|that creator|usko|use|isko|uska|iska|iski|uski|ye|wo)\b/i.test(t) && ctx.last) return [ctx.last]
  return []
}

/** about: this message already named a creator, so loose money is theirs and never the budget. */
function one(t: string, ctx: Context, about: boolean): Action[] {
  const money = amounts(t)
  const people = who(t, ctx)
  const person = people[0] ?? ctx.last
  const on = (what: Explain, code: string | null = null): Action[] => [{ do: 'explain', what, code }]
  const each = (d: 'lock' | 'remove' | 'why' | 'why_not' | 'unlock' | 'add'): Action[] => people.map((code) => ({ do: d, code }))
  const not = NOT.test(t)
  const cut = CUT.test(t)
  const raise = RAISE.test(t)
  const videos = videosIn(t)
  const per = EACH.test(t) ? { each: true } : {}
  const quote = (code: string, i = 0): Action => ({ do: 'set_quote', code, total: (money[i] ?? money[0]!).rupees, videos, ...per })

  if (not && /\b(?:undo|go back|revert)\b/i.test(t)) return [{ do: 'no' }]
  if (/^\s*no\s+creator\s*\d/i.test(t)) return each('remove')
  // "Bring them back" means a person. "Go back" means the plan.
  if (/\bbring\b.*\bback\b|\bwapas\s+(?:la\w*|le|daal\w*|add)\b|\bput\b.*\bback\b/i.test(t)) {
    const back = codes(t)[0] ?? ctx.removed?.at(-1)
    return back ? [{ do: 'add', code: back }] : [{ do: 'undo' }]
  }
  if (/\b(?:undo|go back|revert|wapas|pehle wala|previous plan)\b/i.test(t) && !money.length) return [{ do: 'undo' }]
  if (named(t) && /\bon (?:holiday|leave|a break)\b|\b(?:not available|unavailable|backed out|dropped out|too busy|find someone else|koi aur)\b|\bnahi kar (?:payega|payegi|sakt\w+)\b/i.test(t)) return each('remove')
  if (SURE.test(t)) return [{ do: 'how_sure', code: people[0] ?? null }]
  if (ODD.test(t)) return [{ do: 'check_numbers', code: person }]
  if (WHY_NOT.test(t) || /\bwhy\b.*n['’]?t\b.*\b(?:pick|choose|take|use|in|have)\b/i.test(t)) return people.length ? each('why_not') : [{ do: 'cannot', why: 'who' }]

  // Followers, before money: "no one below 1 lakh followers".
  const size = t.match(/\b(?:below|under|less than|above|over|more than|at least)\s*(\d+(?:\.\d+)?)\s*(lakh|lac|l|k|thousand)?\b.*\bfollowers?\b/i)
  if (size) {
    const n = Number(size[1]) * ({ lakh: 1e5, lac: 1e5, l: 1e5, k: 1e3, thousand: 1e3 }[size[2]?.toLowerCase() ?? ''] ?? 1)
    const below = /\b(?:below|under|less than)\b/i.test(t)
    return below === /\b(?:no|nobody|not|don'?t|without)\b/i.test(t) ? [{ do: 'only_big', from: n }] : [{ do: 'only_small', on: true }]
  }

  // The opposite of what the verb says.
  if (not) {
    if (REMOVE.test(t) && person) return (people.length ? people : [person]).map((code) => ({ do: 'lock', code }))
    if (/\b(?:more than|above|beyond|over|zyada)\b/i.test(t) && money.length && !people.length) return [{ do: 'set_budget', rupees: money[0]!.rupees }]
    if (SWAP.test(t) || APPROVE.test(t) || /\bapprov\w*/i.test(t) || ((cut || raise || BUDGET.test(t)) && !people.length && !readAvoid(t).length)) return [{ do: 'no' }]
    if (named(t) && !money.length && (/^\s*not\b/i.test(t) || /\b(?:keep|lock|want|need|like|pasand|rakho|rakhna|add|use|include|chahiye|lena)\b/i.test(t))) return each('remove')
  }

  if (SWAP.test(t)) {
    const turned = /\binstead of\b/i.test(t)
    if (people.length >= 2) return [{ do: 'swap', out: people[turned ? 1 : 0]!, in: people[turned ? 0 : 1]! }]
    if (SMALL.test(t) && person) return [{ do: 'add_small', out: person }]
    if (people.length && !money.length) return [{ do: 'remove', code: people[0]! }]
  }

  if (/\b(?:left ?over|unspent|bacha)\b|\bhow much\b.*\b(?:left|remaining)\b|\bwhy\b.*\bleft\b/i.test(t) && !money.length) return on('left_over')
  const few = t.match(FEWER)
  if (few) return [{ do: 'set_count', most: few[1] ? ({ three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8 }[few[1].toLowerCase()] ?? Number(few[1])) : null }]
  if (/\bviews?\b/i.test(t) && /\b(?:fall|fell|drop(?:ped)?|went down|gir\w*|lost|lose)\b/i.test(t)) return on('views_fell')
  if (/\b(?:not worth|worst value|least value|waste of money|paisa waste)\b/i.test(t) && !named(t)) return on('worst')
  if (/\b(?:sasta|saste|cheaper|less expensive)\s+(?:\w+\s+)?plan\b/i.test(t) && !money.length) return [{ do: 'cannot', why: 'budget' }]
  const pc = t.match(/(\d{1,2}(?:\.\d+)?)\s*(?:%|percent)/i)
  if ((PRICE.test(t) && !money.length && !(REMOVE.test(t) && /\b(?:most expensive|costliest|priciest)\b/i.test(t))) || (pc && named(t))) return on('price', person)
  if (WHY.test(t) && people.length) return each('why')
  if (/\bflops?\b|\bfails?\b|\bdoes ?n.?t work\b|\bnahi chal\w*/i.test(t)) return on('flop', person)
  if (/\brisk\w*|\bsafe(?:st|r)?\b/i.test(t)) return on('riskiest')
  if (/\b(?:sales?|buy|buyers|orders?|roi|revenue|kharid\w*|convert|conversions?)\b/i.test(t) && !money.length) return on('sales')
  if (/\b(?:samajh|samjha\w*|simple|simply|explain|summary|summar\w+|short (?:mein|me)|in short|tell my boss)\b/i.test(t)) return on('simple')

  // A price that was agreed is a fact: take it and keep them.
  const deal = /\b(?:agreed?|settled?|deal)\b/i.test(t) && !not
  if (people.length && money.length) return people.flatMap((code, i) => [quote(code, i), ...(deal ? [{ do: 'lock', code } as Action] : [])])
  if (money.length && ctx.last && !/\bbudget\b/i.test(t) && (about || videos || deal || EACH.test(t) || (!cut && !raise && !SHOULD_BE.test(t)))) return [quote(ctx.last), ...(deal ? [{ do: 'lock', code: ctx.last } as Action] : [])]
  if (money.length && /\b(?:no|not) more than\b|\bat most\b/i.test(t)) return [{ do: 'set_budget', rupees: money[0]!.rupees }]
  const odd = unclear(t)
  if (odd !== null && !videos && named(t) && QUOTE.test(t)) return [{ do: 'ask', about: 'quote', code: people[0]!, number: odd }]
  if (odd !== null && !videos && ctx.last && !/\bbudget\b/i.test(t) && (about || /\b(?:he|she|they|final|last|says?|asks?|asking|quot\w+|bola)\b/i.test(t)) && QUOTE.test(t)) return [{ do: 'ask', about: 'quote', code: ctx.last, number: odd }]

  // "Budget 2 lakh badha do" adds to it. "Budget 6 lakh tak ghata do" sets it.
  if (money.length === 1 && (cut || raise) && /^\s*(?:rupaye|rs\.?)?\s*(?:aur|se)?\s*(?:badha|ghata|kam\s+(?:kar|ho))/i.test(t.slice(money[0]!.end))) return [{ do: 'change_budget', by: (cut ? -1 : 1) * money[0]!.rupees }]
  // The budget: "cut the budget to ₹6,00,000", "make it 20 lakh", "cut it by 20%".
  const sign = cut ? -1 : 1
  if (pc && (cut || raise)) return [{ do: 'change_budget', by: 0, percent: sign * Number(pc[1]) }]
  if (/\bhalve\b|\bhalf\b|\baadha\b/i.test(t) && BUDGET.test(t) && !money.length) return [{ do: 'change_budget', by: 0, percent: -50 }]
  if (money.length && ((cut || raise) && /\bby\b/i.test(t) || /\b(?:more|extra|aur)\b/i.test(t))) return [{ do: 'change_budget', by: sign * money[0]!.rupees }]
  if (money.length) return [{ do: 'set_budget', rupees: money[0]!.rupees, ...(WITH_GST.test(t) ? { gst: true } : {}) }]
  if (!named(t) && (BUDGET.test(t) || /\b(?:back to|make it|stay at|cut to|cut it to)\b/i.test(t))) {
    if (odd && !videos) return [{ do: 'set_budget', rupees: odd * 1e5 }]
    if (BUDGET.test(t)) return [{ do: 'cannot', why: 'budget' }]
  }
  if (/\b(?:views?|reach)\b/i.test(t) && (raise || cut || /\b(?:low|zyada|better|higher)\b/i.test(t))) return on('more_views')

  if (REMOVE.test(t) && (people.length || (t.length < 20 && ctx.last && !/\b(?:all|every|sab)\b/i.test(t)))) return people.length ? each('remove') : [{ do: 'remove', code: ctx.last! }]

  if (SMALL.test(t) && !named(t)) return /\b(?:only|all|sirf|bas|just)\b/i.test(t) ? [{ do: 'only_small', on: !not }] : not ? [{ do: 'only_small', on: false }] : [{ do: 'add_small', out: null }]
  if (FAMOUS.test(t) && !named(t)) return on('famous')

  const avoid = readAvoid(t)
  if (avoid.length) return avoid.filter(ctx.known).map((topic) => ({ do: 'avoid_topic', topic }))
  if (!named(t) && APPROVE.test(t)) return [{ do: 'approve' }]
  if (/\b(?:take it|take them|ok take)\b/i.test(t) && !/\b(?:should|shall|can|kya)\b/i.test(t) && ctx.last) return [{ do: 'lock', code: ctx.last }]
  if (/\b(?:un ?lock|let go)\b/i.test(t) && people.length) return each('unlock')
  if (people.length && videos) return people.map((code) => ({ do: 'lock', code, videos }))
  if (LOCK.test(t)) {
    const n = t.match(/\bthese (\d|four|all)\b/i)
    if (n) return ctx.plan.slice(0, n[1] === 'four' ? 4 : n[1] === 'all' ? 8 : Number(n[1])).map((code) => ({ do: 'lock', code }))
    if (people.length) return each('lock')
  }
  if (/\bbaaki\b|\byou decide\b|\bthe rest\b/i.test(t)) return [{ do: 'rest_to_you' }]
  if (ADD.test(t) && people.length) return each('add')
  // Only a name: tell them about that person.
  if (named(t) && t.length < 24) return people.map((code) => ({ do: ctx.plan.includes(code) ? 'why' : 'why_not', code }))
  return []
}

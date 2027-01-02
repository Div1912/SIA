// One message in, one reply and maybe a new plan out. Pure, so whole conversations can be tested.
import type { ForecastFile } from './data/types'
import { verdict } from './plan/limits'
import { RULES } from './plan/solve'
import { act, outcome, shortlist, START, whyNot, type Choices, type Outcome, type Plan } from './plan/session'
import { explain } from './words/explain'
import { rupees, views } from './words/money'
import { read, type Action } from './words/read'
import { list, noRoom, reply, topicName, whyNotText } from './words/say'
import { say as name } from './words/codes'

export interface Turn { you: string; us: string }
export interface State { past: Choices[]; now: Choices; turns: Turn[]; why: string | null
  /** The turn that brought the first plan. */
  firstAt?: number
  /** The one question chosen for it. */
  ask?: string | null
  /** The envelope has been opened. Any change shuts it. */
  opened?: boolean
}
export const EMPTY: State = { past: [], now: START, turns: [], why: null }

/** Eight creators cannot use more than this. Past this a typing slip is likelier than a real budget. */
const MOST = 50_000_000

export const planIn = (o: Outcome | null) => (o?.kind === 'plan' ? o.plan : null)

export const topicOfGoal = (s: State) => (s.now.goal ? { said: s.now.goal.text, topics: s.now.goal.topics } : null)

export function understand(text: string, s: State, file: ForecastFile): Action[] {
  const p = planIn(outcome(s.now, file))
  return read(text, {
    known: (t) => file.topics.some((x) => x.id === t),
    hasPlan: !!p,
    pricing: !p && !!s.now.goal?.topics.length && !!s.now.budget,
    plan: p ? [...p.rows].sort((a, b) => b.cost - a.cost).map((r) => r.creator.code) : [],
    last: s.now.last,
    removed: s.now.removed,
    asked: s.now.asked,
    exists: (code) => file.creators.some((c) => c.code === code),
  })
}

export function step(old: State, you: string, actions: Action[], file: ForecastFile): State {
  const was = planIn(outcome(old.now, file))
  const turn = (us: string): Turn[] => [...old.turns, { you, us }].slice(-30)

  if (actions.some((a) => a.do === 'undo')) {
    const back = old.past.at(-1)
    if (!back || (was && !planIn(outcome(back, file)))) {
      return { ...old, turns: turn(was ? 'This is the first plan, so there is nothing to go back to. Tell me what feels wrong, or start a New plan from the menu.' : 'There is nothing to undo.') }
    }
    return { past: old.past.slice(0, -1), now: { ...back, asked: null }, why: null, turns: turn('Undone. This is the plan from before.') }
  }

  // A later message may bring only the budget, or only the goal.
  const huge = actions.some((a) => (a.do === 'set_budget' && a.rupees > MOST) || (a.do === 'change_budget' && (old.now.budget ?? 0) * (1 + (a.percent ?? 0) / 100) + a.by > MOST))
  const big = `I can plan up to ${rupees(MOST)} at a time. How much of it is for this launch?`
  if (huge && was) return { ...old, now: { ...old.now, asked: { about: 'budget' } }, turns: turn(`${big} I left the plan as it was.`) }
  const useful = actions.filter((a) => !(a.do === 'set_goal' && !a.goal.topics.length && old.now.goal?.topics.length) && !(huge && a.do === 'set_budget'))
    // Money moves in steps of ₹500, so "₹5" is heard as the smallest step and answered as too small.
    .map((a) => (a.do === 'set_budget' && a.rupees > 0 ? { ...a, rupees: Math.max(500, a.rupees) } : a))
  let { next, notes } = act(old.now, useful, file)
  // Two prices in one message: ask about one, and keep the others for after it.
  const open2 = notes.flatMap((n) => (n.say === 'ask_videos' ? [{ code: n.code, total: n.total, plan: n.plan }] : []))
  const held = old.now.asked?.about === 'videos' && !open2.length && useful.every((a) => a.do === 'set_quote') ? old.now.asked.next ?? [] : []
  const queue = [...open2, ...held]
  if (queue.length && (!next.asked || next.asked.about === 'videos')) {
    notes = [...notes.filter((n) => n.say !== 'ask_videos'), { say: 'ask_videos', ...queue[0]! }]
    next = { ...next, asked: { about: 'videos', ...queue[0]!, ...(queue.length > 1 ? { next: queue.slice(1) } : {}) } }
  }
  const after = outcome(next, file)
  const now = planIn(after)
  const plain = (c: Choices) => JSON.stringify({ ...c, last: null, asked: null })
  const changed = plain(next) !== plain(old.now)

  // A change that leaves no plan is not made. The manager keeps what they had and hears why.
  if (was && after.kind === 'none' && !useful.some((a) => a.do === 'set_goal' || a.do === 'open_prices')) {
    return { ...old, now: { ...old.now, asked: null, last: next.last }, turns: turn(`${blocked(next, was, file) ?? missing(after, next, file, true)} I left the plan as it was.`) }
  }

  if (after.kind === 'none' && after.why === 'budget') next = { ...next, asked: { about: 'budget' } }

  const out = [reply(notes, next, was, now, file)]
  const asks = notes.some((n) => ['ask_quote', 'ask_videos', 'ask_share'].includes(n.say))
  if (huge) out.push(big)
  else if (after.kind === 'none' && !asks) out.push(missing(after, next, file))
  const earlier = old.past.length ? planIn(outcome(old.past.at(-1)!, file)) : null
  for (const n of notes) {
    if (n.say !== 'explain' || !now) continue
    const a = explain(n.what, n.code, next, now, changed ? was : earlier, file)
    out.push(a.text)
    if (a.yes && !asks) next = { ...next, asked: { about: 'yes', then: a.yes } }
  }

  const whys = notes.flatMap((n) => (n.say === 'why_not' && 'code' in n && n.code ? [n.code] : []))
  const open = now ? whys.at(-1) ?? null : null
  if (open) {
    for (const code of whys.slice(0, -1)) {
      const w = whyNot(code, next, file, now!)
      if (w?.hers && w.planViews) out.push(`${name(code)} would cost ${rupees(w.hers.cost)}, with about ${Math.round((100 * w.hers.planViews) / w.planViews)}% of this plan's views.`)
    }
    const w = whyNot(open, next, file, now!)
    out.push(w ? whyNotText(w, file, next) : '')
  }
  return {
    past: changed ? [...old.past, old.now].slice(-40) : old.past,
    now: next,
    why: open ?? (changed ? null : old.why),
    turns: turn(out.filter(Boolean).join(' ')),
    firstAt: !was && now ? old.turns.length + 1 : old.firstAt,
  }
}

/** The language model's own words, already checked and filled with our numbers. */
export const spoken = (old: State, you: string, us: string): State => ({ ...old, turns: [...old.turns, { you, us }].slice(-30) })

/** True when the rules could not read a message, so it is worth asking the language model. */
export function lost(actions: Action[], s: State, file: ForecastFile): boolean {
  if (planIn(outcome(s.now, file))) return actions.every((a) => a.do === 'cannot' && a.why === 'unknown')
  const goal = actions.find((a) => a.do === 'set_goal')
  return !s.now.goal?.topics.length && !!goal && goal.do === 'set_goal' && !goal.goal.topics.length
}

/** When one creator is what stands in the way, say so and name the number. */
function blocked(c: Choices, was: Plan, file: ForecastFile): string | null {
  const code = Object.keys(c.quotes).at(-1)
  const q = code ? c.quotes[code]! : null
  const row = was.rows.find((r) => r.creator.code === code)
  if (q && row && was.budget === c.budget) {
    const price = q.total / q.videos
    const v = verdict(price, row.limit.shown)
    if (v !== 'pay') return `${v === 'bargain' ? 'Bargain' : 'Leave it'}. ${name(code!)} is good only up to ${rupees(row.limit.shown)}${q.videos > 1 ? ' a video' : ''}. At ${rupees(price)} there is no plan of 4 creators in this budget.`
  }
  const big = Object.keys(c.locked).map((k) => file.creators.find((x) => x.code === k)!).find((x) => (c.prices[x.code] ?? 0) > RULES.share * c.budget! && !c.over.includes(x.code))
  return big ? `You kept ${name(big.code)}. ${noRoom(big, c.prices[big.code]!, c.budget!)}. Drop them first, or choose a bigger budget.` : null
}

/** What is stopping a plan, in one sentence, with the way out. */
function missing(o: Extract<Outcome, { kind: 'none' }>, c: Choices, file: ForecastFile, kept = false): string {
  const some = list(file.topics.filter((t) => !['fairness', 'betting'].includes(t.id)).slice(0, 7).map((t) => t.name), 'or')
  switch (o.why) {
    case 'goal': return 'What are you launching, and who is it for?'
    case 'data':
      if (kept) return `Only ${o.found ?? 0} ${o.found === 1 ? 'creator' : 'creators'} would be left, and a plan needs at least 4.`
      return c.goal?.topics.length
        ? `I have only ${o.found ?? 0} ${o.found === 1 ? 'creator' : 'creators'} who post mostly about ${list(c.goal.topics.map((t) => topicName(file, t)), 'or')}, and a plan needs at least 4. I would rather say so than guess. Is there a wider goal, or something to stop avoiding?`
        : `I have no creators for that yet. I can plan for things like ${some}. Try one of these, or name another product.`
    case 'prices': {
      const ask = shortlist(c, file)
      const have = ask.filter((x) => c.prices[x.code]).length
      if (kept) return `Only ${have} ${have === 1 ? 'person' : 'people'} with a price would be left, and a plan needs at least 4.`
      if (!have) return `${ask.length} people fit best. Type what each one asks for one video. I never guess a price.`
      return have < 4 ? `${4 - have} more ${4 - have === 1 ? 'price' : 'prices'} and I can make a plan.` : have < ask.length ? `Press Make the plan when you are ready. ${ask.length - have} ${ask.length - have === 1 ? 'person has' : 'people have'} no price yet and would stay out.` : 'Every price is in. Press Make the plan.'
    }
    case 'budget': {
      const at = (budget: number) => planIn(outcome({ ...c, budget }, file))
      const [a, b] = [at(400_000), at(1_000_000)]
      return `What is the budget?${a && b ? ` For a feel, ₹4,00,000 gets about ${views(a.views)} views and ₹10,00,000 about ${views(b.views)}.` : ''}`
    }
    case 'small': return o.need ? `That budget is too small for a plan of at least 4 creators. The smallest that works is ${rupees(o.need)}.` : 'No plan fits these choices. Undo the last one, or raise the budget.'
    case 'rules': return `${o.say} Drop one of them, or raise the budget.`
  }
}

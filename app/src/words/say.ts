// Sentences. Templates with numbers from the plan. Nothing here makes up a number.
import type { Creator, Forecast, ForecastFile } from '../data/types'
import { RULES } from '../plan/solve'
import { difference, oneOnly, type Choices, type Clash, type Note, type Plan, type Row, type WhyNot } from '../plan/session'
import { say as name } from './codes'
import { rupees, views } from './money'

export const list = (a: string[], and = 'and') => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} ${and} ${a.at(-1)}`)
const PLURAL: Record<string, string> = { tutorial: 'tutorials', review: 'reviews', haul: 'hauls', vlog: 'vlogs', explainer: 'explainers' }
export const kinds = (k: string, n = 2) => (k === 'any' ? (n === 1 ? 'video' : 'videos') : n === 1 ? k : PLURAL[k] ?? `${k} videos`)
export const topicName = (file: ForecastFile, id: string) => file.topics.find((t) => t.id === id)?.name ?? id
const times = (x: number) => String(Number(x.toFixed(1)))

/** What the forecast rests on, in the manager's words. */
export function basis(f: Forecast): string {
  if (f.videos < 8) return `A guess from ${f.videos} ${kinds(f.kind)}.`
  if (f.kind !== 'any' && f.liftOnUsual >= 1.05) return `Their ${kinds(f.kind)} get ${times(f.liftOnUsual)} times their usual views. Based on ${f.videos} of them.`
  if (f.kind !== 'any' && f.liftOnUsual <= 0.95) return `Their ${kinds(f.kind)} get fewer views than usual, but still fit best. Based on ${f.videos} of them.`
  return `Steady views across ${f.videos} earlier ${kinds(f.kind)}.`
}

export function reason(r: Row, file: ForecastFile): string {
  const c = r.creator
  const out: string[] = []
  const f = r.forecast
  if (f.videos < 8 && f.kind !== 'any' && f.liftOnUsual >= 1.05) out.push(`Their ${kinds(f.kind)} do better than their usual videos, but I have only ${f.videos} to go on.`)
  else out.push(basis(f))
  if (c.rising.is && c.rising.proven) out.push(`Rising: ${times(c.rising.ratio)} times the views of six months ago.`)
  const t = file.topics.find((x) => x.id === f.topic)!
  if (t.growth >= 0.1) out.push(t.proven ? `${cap(t.name)} is growing.` : `${cap(t.name)} looks to be growing.`)
  if (oneOnly(c)) out.push(`One video only, because ${c.audit.note}.`)
  else if (c.audit.state === 'check') out.push(`Ask before you pay: ${c.audit.note}.`)
  return out.join(' ')
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export function headline(p: Plan): string {
  return `Back ${p.rows.length} creators for ${rupees(p.spent)}. Expect about ${views(p.views)} views.`
}

export function assumed(ch: Choices, file: ForecastFile): string[] {
  const g = ch.goal!
  const main = g.main ? topicName(file, g.main) : ''
  const rest = g.topics.filter((t) => t !== g.main).map((t) => topicName(file, t))
  const out = [`I looked for people who post mostly about ${main}${rest.length ? `, with ${list(rest)} counted too` : ''}.`]
  if (g.avoid.length) out.push(`I left out anyone who posts about ${list(g.avoid.map((t) => topicName(file, t)), 'or')}.${g.assumed.length ? ' You did not ask for that, so tell me if it is wrong.' : ''}`)
  return out
}

/** Why someone has no place in this budget: our own 35% rule, or simply the money. */
export function noRoom(c: Creator, price: number, budget: number): string {
  const share = Math.round((100 * price) / budget)
  return price > RULES.share * budget ? `One video from ${name(c.code)} costs ${rupees(price)}. That is ${share}% of the budget, and I stop at 35% so one weak video cannot sink the launch` : `${name(c.code)} asks ${rupees(price)} a video, and that leaves too little for three others`
}

/** Creators who fit and are not in the plan, most followed first. */
export function leftOut(ch: Choices, p: Plan, fits: Creator[]): Creator[] {
  return fits.filter((c) => !p.rows.some((r) => r.creator.code === c.code) && !ch.removed.includes(c.code)).sort((a, b) => b.followers - a.followers)
}

export function gaveUp(w: WhyNot | null, budget: number): string {
  if (!w) return 'Nobody. Everyone you typed a price for is in.'
  if (!w.hers) return `${name(w.creator.code)}, with ${views(w.creator.followers)} followers. ${noRoom(w.creator, w.price ?? 0, budget)}.`
  const lost = (w.planViews ?? 0) - w.hers.planViews
  return `${name(w.creator.code)}, the most followed person left out, with ${views(w.creator.followers)} followers. Adding them costs ${rupees(w.hers.cost)} and ${lost >= 500 ? `the plan loses about ${views(lost)} views` : 'changes the views very little'}.`
}

export function couldBeWrong(p: Plan): string {
  const top = [...p.rows].sort((a, b) => b.views - a.views)[0]!
  const share = Math.round((100 * top.views) / p.rows.reduce((s, r) => s + r.views, 0))
  const fall = top.views * (1 - top.forecast.low / Math.max(1, top.forecast.expected))
  return `${name(top.creator.code)} brings ${share}% of the views. If ${top.videos === 1 ? 'that video lands' : `${top.videos === 2 ? 'both' : `all ${top.videos}`} videos land`} at the low end, expect about ${views(p.views - fall)} instead.`
}

/** Who said what, and how it was settled. Three short lines. */
export function clash(c: Clash): { who: string; said: string }[] {
  const n = name(c.creator.code)
  const [was, now] = c.videos
  const count = (v: number) => (v === 1 ? 'one video' : `${v} videos`)
  const settled = !c.moved
    ? `${n} ${c.kept ? `stays at ${count(now)}` : 'stays out'}, because a warning alone moves no money. Ask to see those numbers before you pay.${c.without === null ? '' : ` If the answer worries you, drop them. That costs the plan ${c.without < 500 ? 'almost no' : `about ${views(c.without)}`} views.`}`
    : `${c.kept ? `${n} goes from ${count(was)} to ${count(now)}` : `${n} is out`}. That took ${rupees(c.moved)} off them${c.to.length ? `, and ${list(c.to.slice(0, 2).map((x) => `${name(x.code)} gained ${rupees(x.rupees)}`))}` : ''}. Check those videos before you pay.`
  return [
    { who: 'Trend Scout', said: `${cap(c.topic.name)} ${c.topic.proven ? 'is growing' : 'looks to be growing'}, so back ${n} more.` },
    { who: 'Campaign Auditor', said: `Careful. ${cap(c.creator.audit.note)}.` },
    { who: 'Planner', said: settled },
  ]
}

export function whyNotText(w: WhyNot, file: ForecastFile, ch: Choices): string {
  const n = name(w.creator.code)
  const share = `${Math.round((w.share ?? 0) * 100)}%`
  if (w.reason === 'in') return `${n} is already in the plan.`
  if (w.reason === 'avoid') return `${n} posts about ${list(ch.goal!.avoid.filter((t) => (w.creator.topics[t] ?? 0) >= 0.1).map((t) => topicName(file, t)))}, which I am avoiding for this launch.`
  if (w.reason === 'topic') return `${n} does not post about ${list(ch.goal!.topics.map((t) => topicName(file, t)), 'or')}. I have nothing to base a forecast on.`
  if (w.reason === 'unpriced') return `I have no price for ${n}, so they are not in the plan. I never guess one. Type what they ask for one video.`
  if (!w.hers) return `${noRoom(w.creator, w.price ?? 0, ch.budget!)}.${(w.price ?? 0) > RULES.share * ch.budget! ? ` You can still say "add ${n}".` : ''}`
  const lost = (w.planViews ?? 0) - w.hers.planViews
  if (w.reason === 'removed') return `You took ${n} out. Bringing them back ${Math.abs(lost) < 500 ? 'changes the views very little' : lost > 0 ? `loses about ${views(lost)} views` : `adds about ${views(-lost)} views`}.`
  if (w.reason === 'big') return `You asked for ${ch.small ? 'small' : 'bigger'} creators only, and ${n} has ${views(w.creator.followers)} followers. ${lost < 0 ? `They would add about ${views(-lost)} views.` : `They would not help: the plan loses about ${views(lost)} views.`}`
  if (w.reason === 'fit') return `Only ${share} of ${n}'s recent videos suit this launch. ${lost > 0 ? `Adding them also loses about ${views(lost)} views.` : 'On views alone they would do well, so it is your call.'}`
  return `${n} would bring about ${views(w.hers.views)} views for ${rupees(w.hers.cost)}. My forecasts find more for that money elsewhere: with ${n} in, the whole plan ${lost >= 500 ? `loses about ${views(lost)} views` : 'gets about the same views'}.`
}

export function check(c: Creator): string {
  if (c.audit.state === 'check') return `There is one thing to check on ${name(c.code)}: ${c.audit.note}. It can have a simple reason, so ask before you pay.`
  if (c.audit.state === 'thin') return `I cannot tell yet for ${name(c.code)}, because ${c.audit.note}.`
  return `I found nothing odd in the numbers for ${name(c.code)}. I can only see views and likes, not who is watching.`
}

/** One short reply to everything the manager just said. */
export function reply(notes: Note[], ch: Choices, before: Plan | null, now: Plan | null, file: ForecastFile): string {
  const out: string[] = []
  const add = (s: string) => void (out.includes(s) || out.push(s))
  for (const n of notes) {
    switch (n.say) {
      case 'goal': if (now) add('Here is a first plan. Change anything in your own words.'); break
      case 'budget': if (now) add(before ? `Budget is now ${rupees(ch.budget!)}.` : 'Here is a first plan. Change anything in your own words.'); break
      case 'prices': {
        const some = (a: string[]) => (a.length > 3 ? `${a.length} people` : list(a.map(name)))
        if (n.codes.length) add(`Got the price for ${some(n.codes)}.`)
        if (n.unsure.length) add(`I could not read the price for ${some(n.unsure)}. Write it like 1.2L or 1,20,000.`)
        break
      }
      case 'need_price': add(`I have no price for ${name(n.code)}, and I never guess one. What do they ask for one video?`); break
      case 'budget_same': if (now) add(`The budget is already ${rupees(ch.budget!)}.`); break
      case 'small_on': add('Only creators under 1 lakh followers now.'); break
      case 'small_off': add('Creators of any size are allowed again.'); break
      case 'gst': add(`${rupees(n.rupees)} with 18% GST leaves ${rupees(ch.budget!)} for the creators.`); break
      case 'count': add(n.most < RULES.min ? 'I do not go under 4 creators, so one weak video cannot sink the launch. At most 4 now.' : `At most ${ch.most} creators now.`); break
      case 'only_big': add(n.from ? `Only creators with at least ${views(n.from)} followers now.` : 'Creators of any size are allowed again.'); break
      case 'no_small': add('No other small creator with a price fits this launch and budget. Type a price for one to try them.'); break
      case 'no': add(ch.last || before ? 'Nothing changed. To take back the last change, say undo.' : 'Nothing changed.'); break
      case 'ask_share': add(`${n.videos > 1 ? `${n.videos} videos from ${name(n.code)}` : `${name(n.code)} alone`} would take ${n.share}% of the budget. I stop at 35%, so one weak video cannot sink the launch. Put them in anyway?`); break
      case 'explain': break // Answered from the plan's numbers, in explain.ts.
      case 'removed': add(`${name(n.code)} is out, and stays out.`); break
      case 'locked': add(`${name(n.code)} stays${n.videos ? `, with ${n.videos === 1 ? 'one video' : `${n.videos} videos`}` : ''}.`); break
      case 'added': add(`${name(n.code)} is in.`); break
      case 'unlocked': add(`${name(n.code)} is no longer fixed.`); break
      case 'swap': add(`${name(n.in)} is in for ${name(n.out)}.`); break
      case 'avoid': add(`Leaving out anyone who posts about ${topicName(file, n.topic)}.`); break
      case 'unknown_creator': add(`I have no history for ${name(n.code)}, so I cannot judge them.`); break
      case 'not_this_goal': add(`${name(n.code)} does not suit this launch, so I have no forecast for them here.`); break
      case 'already_in': add(`${name(n.code)} is already in.`); break
      case 'why': {
        const r = now?.rows.find((x) => x.creator.code === n.code)
        add(r ? `${name(n.code)}: ${reason(r, file)} Good up to ${rupees(r.limit.shown)} a video.` : `${name(n.code)} is not in the plan.`)
        break
      }
      case 'why_not': break // The panel answers this.
      case 'check': add(check(file.creators.find((c) => c.code === n.code)!)); break
      case 'sure': {
        const r = now?.rows.find((x) => x.creator.code === n.code)
        if (r) add(`For ${name(r.creator.code)}, one video likely gets ${views(r.forecast.low)} to ${views(r.forecast.high)} views. ${basis(r.forecast)}`)
        else if (now) add(`The plan likely lands between ${views(now.low)} and ${views(now.high)} views. About 8 times in 10 it should fall inside that.`)
        break
      }
      case 'quote': {
        const r = now?.rows.find((x) => x.creator.code === n.code)
        const w = now?.waiting.find((x) => x.creator.code === n.code)
        const each = n.videos > 1 ? ` a video` : ''
        if (r?.kept && r.verdict !== 'pay') add(`${name(n.code)} is over my limit of ${rupees(r.limit.shown)}${each}, but you kept them, so they stay.`)
        else if (r) add(`Pay it. ${name(n.code)} is good up to ${rupees(r.limit.shown)}${each} in this plan.`)
        else if (w) {
          const top = rupees(w.limit.shown)
          const why = w.limit.capped ? 'That is far above the going price for their views.' : 'At their price my forecasts find more elsewhere.'
          add(!w.limit.shown ? `No price fits ${name(n.code)} in this plan.` : w.verdict === 'bargain' ? `Bargain. ${name(n.code)} is good only up to ${top}${each}, so counter with that. ${why} They are out until they agree. To take them anyway, say keep ${name(n.code)}.` : `Leave it. ${name(n.code)} is good only up to ${top}${each}. ${why}`)
        }
        break
      }
      case 'quote_videos': add(`I would book ${name(n.code)} for ${n.allowed === 1 ? 'one video only' : `up to ${n.allowed} videos`}${n.allowed === 1 ? ', because their numbers need a check first' : ''}.`); break
      case 'ask_quote': add(`Is ${n.number} for ${name(n.code)} in lakh?`); break
      case 'ask_videos': add(`${name(n.code)}: is ${rupees(n.total)} for one video or all ${n.plan}? It changes my answer.`); break
      case 'rest': add('I will choose the rest.'); break
      case 'approved': add('Approved. The plan is fixed now.'); break
      case 'frozen': add('This plan is approved, so I left it as it is. Say undo to open it again.'); break
      case 'undo_empty': add('There is nothing to undo.'); break
      case 'cannot':
        add({
          ad_rights: 'I cannot price ad rights. My numbers cover the video only.',
          who: 'Which creator? Say their number, like Creator 12.',
          budget: 'What should the new budget be?',
          zero: 'A price of ₹0 cannot be right. What did they ask for?',
        }[n.why] ?? `I did not get that one, so I changed nothing. Try "${now ? `drop ${name(now.rows[0]!.creator.code)}` : 'a budget like 8 lakh'}", "show me someone famous" or "what is the riskiest part".`)
        break
    }
  }
  if (before && now) {
    const d = difference(before, now)
    if (d.left.length + d.joined.length + d.videos.length && Math.abs(d.views) >= 1000) add(d.views < 0 ? `The plan now has about ${views(-d.views)} fewer views.` : `The plan now has about ${views(d.views)} more views.`)
  }
  return out.join(' ')
}

// Sentences. Templates with numbers from the plan. Nothing here makes up a number.
import type { Creator, Forecast, ForecastFile } from '../data/types'
import { difference, type Choices, type Clash, type Note, type Plan, type Row, type WhyNot } from '../plan/session'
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
  if (f.kind !== 'any' && f.liftOnUsual >= 1.05) return `Their ${kinds(f.kind)} get ${times(f.liftOnUsual)} times their usual views. ${f.videos} of them behind this.`
  if (f.kind !== 'any' && f.liftOnUsual <= 0.95) return `Their ${kinds(f.kind)} get fewer views than usual, but still fit best. ${f.videos} behind this.`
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
  if (c.audit.state !== 'clear') out.push(`One video only, because ${c.audit.note}.`)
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

/** Creators who fit and are not in the plan, most followed first. */
export function leftOut(ch: Choices, p: Plan, fits: Creator[]): Creator[] {
  return fits.filter((c) => !p.rows.some((r) => r.creator.code === c.code) && !ch.removed.includes(c.code)).sort((a, b) => b.followers - a.followers)
}

export function gaveUp(w: WhyNot | null): string {
  if (!w?.hers) return 'Nobody with more followers fits this goal.'
  const lost = (w.planViews ?? 0) - w.hers.planViews
  return `${name(w.creator.code)}, the most followed person left out, with ${views(w.creator.followers)} followers. Adding them costs ${rupees(w.hers.cost)} and the plan loses about ${views(lost)} views.`
}

export function couldBeWrong(p: Plan): string {
  const top = [...p.rows].sort((a, b) => b.views - a.views)[0]!
  const share = Math.round((100 * top.views) / p.rows.reduce((s, r) => s + r.views, 0))
  const fall = top.views * (1 - top.forecast.low / Math.max(1, top.forecast.expected))
  return `${name(top.creator.code)} brings ${share}% of the views. If ${top.videos === 1 ? 'that video lands' : `${top.videos === 2 ? 'both' : `all ${top.videos}`} videos land`} at the low end, expect about ${views(p.views - fall)} instead.`
}

export function clash(c: Clash): string {
  const grows = c.topic.proven ? 'is growing' : 'looks to be growing'
  const start = `${cap(c.topic.name)} ${grows}, which favours ${name(c.creator.code)}. But ${c.creator.audit.note}.`
  const then = c.kept ? 'I kept them to one video' : 'I left them out'
  const money = c.moved ? ` and moved ${rupees(c.moved)}${c.to.length ? ` to ${list(c.to.slice(0, 2).map(name))}` : ' elsewhere'}` : '. It changed nothing else in the plan'
  return `${start} ${then}${money}. Check those videos before you pay.`
}

export function whyNotText(w: WhyNot, file: ForecastFile, ch: Choices): string {
  const n = name(w.creator.code)
  const share = `${Math.round((w.share ?? 0) * 100)}%`
  if (w.reason === 'in') return `${n} is already in the plan.`
  if (w.reason === 'avoid') return `${n} posts about ${list(ch.goal!.avoid.filter((t) => (w.creator.topics[t] ?? 0) >= 0.1).map((t) => topicName(file, t)))}, which I am avoiding for this launch.`
  if (w.reason === 'topic') return `${n} does not post about ${list(ch.goal!.topics.map((t) => topicName(file, t)), 'or')}. I have nothing to base a forecast on.`
  if (!w.hers) return `I cannot fit ${n} in this budget with the others you kept.`
  const lost = (w.planViews ?? 0) - w.hers.planViews
  if (w.reason === 'removed') return `You took ${n} out. Bringing them back ${lost >= 0 ? `loses about ${views(lost)}` : `adds about ${views(-lost)}`} views.`
  if (w.reason === 'fit') return `Only ${share} of ${n}'s recent videos suit this launch. ${lost > 0 ? `Adding them also loses about ${views(lost)} views.` : 'On views alone they would do well, so it is your call.'}`
  return `${n} would bring about ${views(w.hers.views)} views for ${rupees(w.hers.cost)}. The same money does more elsewhere: with ${n} in, the whole plan loses about ${views(lost)} views.`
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
      case 'budget': if (now && before) add(`Budget is now ${rupees(ch.budget!)}.`); break
      case 'removed': add(`${name(n.code)} is out, and stays out.`); break
      case 'locked': add(`${name(n.code)} stays.`); break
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
        else if (w) add(w.limit.shown ? `${w.verdict === 'bargain' ? 'Bargain' : 'Leave it'}. ${name(n.code)} is worth having only up to ${rupees(w.limit.shown)}${each}. At this price the money does more elsewhere.` : `No price fits ${name(n.code)} in this plan.`)
        break
      }
      case 'quote_videos': add(`I would book ${name(n.code)} for ${n.allowed === 1 ? 'one video only' : `up to ${n.allowed} videos`}. What do they ask for ${n.allowed === 1 ? 'one' : 'that'}?`); break
      case 'ask_quote': add(`Is ${n.number} for ${name(n.code)} in lakh?`); break
      case 'ask_videos': add(`Is ${rupees(n.total)} for one video or all ${n.plan}? It changes my answer.`); break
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
        }[n.why] ?? 'I did not get that. You can change the budget, ask why not someone, swap, keep or drop a creator, or type a quote.')
        break
    }
  }
  if (before && now) {
    const d = difference(before, now)
    if (d.left.length + d.joined.length + d.videos.length && Math.abs(d.views) >= 1000) add(d.views < 0 ? `That costs about ${views(-d.views)} views.` : `That adds about ${views(d.views)} views.`)
  }
  return out.join(' ')
}

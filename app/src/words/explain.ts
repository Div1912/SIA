// Answers to pushback, each from the plan's own numbers, and what a plain "yes" would then do.
import type { ForecastFile } from '../data/types'
import { difference, fitting, outcome, whyNot, type Choices, type Plan } from '../plan/session'
import { say as name } from './codes'
import { rupees, views } from './money'
import type { Action, Explain } from './read'
import { kinds, leftOut, list, noRoom } from './say'

export interface Answer { text: string; yes?: Action[] }

const perThousand = (cost: number, v: number) => rupees((cost / Math.max(1, v)) * 1000)

export function explain(what: Explain, code: string | null, ch: Choices, plan: Plan, earlier: Plan | null, file: ForecastFile): Answer {
  const row = plan.rows.find((r) => r.creator.code === code)
  const top = [...plan.rows].sort((a, b) => b.views - a.views)[0]!
  const replan = (next: Partial<Choices>) => {
    const o = outcome({ ...ch, ...next }, file)
    return o.kind === 'plan' ? o.plan : null
  }
  switch (what) {
    case 'famous': {
      const big = leftOut(ch, plan, fitting(ch.goal!, file).list)[0]
      const most = [...plan.rows].sort((a, b) => b.creator.followers - a.creator.followers)[0]!.creator
      if (!big || big.followers <= most.followers) return { text: `${name(most.code)} is the most followed person who fits, with ${views(most.followers)} followers, and is already in.` }
      const w = whyNot(big.code, ch, file, plan)
      if (w?.reason === 'unpriced') return { text: `The most famous person who fits is ${name(big.code)}, with ${views(big.followers)} followers. I have no price for them, and I never guess one. Type it like "${name(big.code)} wants 2L".` }
      if (!w?.hers) return { text: `The most famous person who fits is ${name(big.code)}, with ${views(big.followers)} followers. ${noRoom(big, w?.price ?? 0, plan.budget)}. Put them in anyway?`, yes: [{ do: 'allow_share', code: big.code }] }
      const lost = plan.views - w.hers.planViews
      return {
        text: `The most famous person who fits is ${name(big.code)}, with ${views(big.followers)} followers. They cost ${rupees(w.hers.cost)}${w.hers.out.length ? `, ${list(w.hers.out.slice(0, 2).map(name))} would leave` : ''}, and the plan ${lost >= 500 ? `loses about ${views(lost)} views` : 'gets about the same views'}. Put them in?`,
        yes: [{ do: 'add', code: big.code }],
      }
    }
    case 'more_views': {
      const budget = Math.round((plan.budget * 1.2) / 1000) * 1000
      const more = replan({ budget })
      const gain = more ? more.views - plan.views : 0
      if (gain < 1000) return { text: `About ${views(plan.views)} views is the most I can find, and more money adds almost nothing. A wider goal would help more.` }
      return { text: `This is the most I can find for ${rupees(plan.budget)}. With ${rupees(budget)}, expect about ${views(gain)} more views. Raise the budget?`, yes: [{ do: 'set_budget', rupees: budget }] }
    }
    case 'views_fell': {
      if (!earlier) return { text: 'This is still the first plan, so nothing has fallen yet.' }
      const d = difference(earlier, plan)
      if (d.views > -1000) return { text: `They did not fall. The last plan had about ${views(earlier.views)} views and this one has about ${views(plan.views)}.` }
      const why = [
        d.budget[1] < d.budget[0] ? `the budget went from ${rupees(d.budget[0])} to ${rupees(d.budget[1])}` : '',
        d.left.length ? `${list(d.left.map(name))} left` : '',
        d.videos.filter((v) => v.after < v.before).length ? `${list(d.videos.filter((v) => v.after < v.before).map((v) => name(v.code)))} makes fewer videos` : '',
      ].filter(Boolean)
      return { text: `Down about ${views(-d.views)} views, because ${list(why) || 'the choices changed'}. Say undo to go back.` }
    }
    case 'ready': return { text: `It is ready when you are. The one to watch is ${explain('riskiest', null, ch, plan, earlier, file).text.replace(/ To play safer.*$/, '')} Say "approve" to fix the plan.` }
    case 'worst': {
      const r = [...plan.rows].sort((a, b) => b.cost / b.views - a.cost / a.views)[0]!
      return { text: `${name(r.creator.code)} gives the least for the money: ${perThousand(r.cost, r.views)} for every 1,000 likely views, against ${perThousand(plan.spent, plan.views)} for the whole plan. They still earn their place here. To see the plan without them, say "drop ${name(r.creator.code)}".` }
    }
    case 'riskiest': {
      const risk = (r: Plan['rows'][number]) => (r.views * (1 - r.forecast.low / Math.max(1, r.forecast.expected))) / plan.views
      const r = [...plan.rows].sort((a, b) => risk(b) - risk(a))[0]!
      const flagged = plan.rows.filter((x) => x.creator.audit.state !== 'clear').map((x) => name(x.creator.code))
      const n = name(r.creator.code)
      return { text: `${n}. Each video could get anywhere from ${views(r.forecast.low)} to ${views(r.forecast.high)} views, and they bring ${Math.round((100 * r.views) / plan.views)}% of the plan.${flagged.length ? ` Also check ${list(flagged)} before you pay.` : ''} To play safer, say "${r.videos > 1 ? `1 video from ${n}` : `drop ${n}`}".` }
    }
    case 'flop': {
      const r = row ?? top
      return { text: `If ${name(r.creator.code)} gets no views at all, expect about ${views(plan.views - r.views)} instead of ${views(plan.views)}. That is ${Math.round((100 * r.views) / plan.views)}% less, and ${rupees(r.cost)} gone.` }
    }
    case 'price': {
      const r = row ?? [...plan.rows].sort((a, b) => b.cost - a.cost)[0]!
      const n = name(r.creator.code)
      const without = replan({ removed: [...ch.removed, r.creator.code], locked: Object.fromEntries(Object.entries(ch.locked).filter(([k]) => k !== r.creator.code)), quotes: Object.fromEntries(Object.entries(ch.quotes).filter(([k]) => k !== r.creator.code)) })
      const lost = without ? plan.views - without.views : 0
      const buys = `${n} costs ${perThousand(r.cost, r.views)} for every 1,000 likely views. The whole plan costs ${perThousand(plan.spent, plan.views)}.`
      const go = r.price < r.limit.shown || r.quoted ? `They asked ${rupees(r.price)}. Offer less if you like, and never go above ${rupees(r.limit.shown)}.` : r.limit.shown <= r.price ? `${rupees(r.price)} a video is already the most I would pay.` : `Open at ${rupees(r.price)} a video and never go above ${rupees(r.limit.shown)}.`
      return { text: `${buys}${lost >= 1000 ? ` Without them you lose about ${views(lost)} views.` : ''} ${go}` }
    }
    case 'simple': {
      const videos = plan.rows.reduce((s, r) => s + r.videos, 0)
      return { text: `Pay ${plan.rows.length} creators ${rupees(plan.spent)} for ${videos} videos. Expect about ${views(plan.views)} views, and about 8 times in 10 between ${views(plan.low)} and ${views(plan.high)}. ${name(top.creator.code)} matters most. When a creator names a price, type it here and I will say pay, bargain or leave.` }
    }
    case 'sales':
      return { text: `I can forecast views, not sales. My data has no orders in it, so any number would be made up. To find out, give each of the ${plan.rows.length} creators their own coupon code.` }
    case 'left_over':
      return { text: plan.left < 500 ? 'Nothing is left. The full budget is used.' : `${rupees(plan.left)} is left because nobody else here adds views. I plan at most ${ch.most ?? 8} creators, 3 ${kinds('any', 3)} each, and nobody over 35% of the budget.` }
  }
}

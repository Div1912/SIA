import { useMemo } from 'react'
import type { ForecastFile } from '../data/types'
import { oneOnly, whyLimit, type Choices, type Row } from '../plan/session'
import { rupees, views } from '../words/money'
import { kinds, topicName } from '../words/say'

/** How "Pay up to" was built, one agent at a time. The steps add up to the number on the row. */
export function WhyLimit({ r, file, choices }: { r: Row; file: ForecastFile; choices: Choices }) {
  const s = useMemo(() => whyLimit(r, choices, file), [r, choices, file])
  const f = r.forecast
  const topic = file.topics.find((t) => t.id === f.topic)!
  const lift = Number(f.liftOnUsual.toFixed(1))
  const steps = [
    { who: 'Their usual views', why: `${views(r.creator.usualViews)} on a normal video`, from: 0, to: s.usual },
    { who: 'Influencer Intel', why: f.kind === 'any' || lift === 1 ? 'their next videos look like their usual ones' : `their ${kinds(f.kind)} get ${lift} times that${f.videos < 8 ? `, from only ${f.videos}` : ''}`, from: s.usual, to: s.forecast },
    { who: 'Trend Scout', why: topic.proven ? `${topicName(file, topic.id)} is ${topic.growth >= 0 ? 'growing' : 'slowing'}` : `${topicName(file, topic.id)} ${topic.growth >= 0.1 ? 'looks to be growing' : 'is steady'}, but not proven to move views`, from: s.forecast, to: s.trend },
    { who: 'Campaign Auditor', why: r.creator.audit.state === 'clear' ? 'nothing odd in their numbers' : `${oneOnly(r.creator) ? 'one video only, ' : ''}${r.creator.audit.note}${s.trust === s.trend && !oneOnly(r.creator) ? ', but that did not lower views in our test' : ''}`, from: s.trend, to: s.trust },
  ]
  // The step on which the 35% rule cut the limit short.
  const cut = r.limit.atShare ? steps.findLastIndex((x) => x.to > x.from) : -1
  const top = Math.max(1, ...steps.map((x) => x.to))
  return (
    <section aria-label="Why this limit" className="arrive mt-3 rounded-2xl bg-blue/[0.05] p-4 sm:p-5">
      <ol className="space-y-3.5">
        {steps.map((x, i) => {
          const d = x.to - x.from
          return (
            <li key={x.who} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-5 gap-y-1.5 sm:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_92px]">
              <p className="text-[14px] leading-snug"><b className="font-semibold">{x.who}</b><span className="block text-[13px] text-soft">{x.why}{i === cut && i > 0 ? ', held back by the 35% rule' : ''}</span></p>
              <span className="relative h-2 rounded-full bg-ink/[0.07] max-sm:order-3 max-sm:col-span-2" aria-hidden>
                <i className={`absolute h-2 rounded-full transition-all duration-500 ${i === 0 ? 'bg-ink/35' : d >= 0 ? 'bg-blue' : 'bg-warn'}`} style={{ left: `${(100 * Math.min(x.from, x.to)) / top}%`, width: d ? `max(4px, ${(100 * Math.abs(d)) / top}%)` : 0 }} />
              </span>
              <span className={`text-right text-[14.5px] font-medium tabular-nums ${d < 0 ? 'text-warn' : d > 0 && i ? 'text-blue' : ''}`}>{i === 0 ? rupees(d) : d === 0 ? 'no change' : `${d > 0 ? '+' : 'minus '}${rupees(Math.abs(d))}`}</span>
            </li>
          )
        })}
      </ol>
      <p className="mt-4 flex items-baseline justify-between border-t border-line pt-3 font-semibold"><span>Pay up to</span><span className="text-[18px] text-blue">{s.trust ? rupees(s.trust) : 'no price'}</span></p>
      <p className="mt-1.5 text-[13px] leading-relaxed text-soft">
        {r.limit.atShare ? 'I stop here because one creator never gets more than 35% of your budget. ' : r.limit.capped ? 'I stop here even with money left, because nobody else this size costs more. ' : 'Above this, my forecasts find more views for the same money with someone else. '}
        If their videos do badly this would be {s.low ? rupees(s.low) : 'nothing'}{s.high > s.trust ? `, and if they do well ${rupees(s.high)}` : ', and even if they do well I would not go higher'}.
      </p>
    </section>
  )
}

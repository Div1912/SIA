import { useEffect, useMemo, useRef, useState } from 'react'
import { source } from '../data/load'
import type { Creator, ForecastFile } from '../data/types'
import { difference, outside, whyNot, type Plan as PlanOf, type Row } from '../plan/session'
import { Disagreement } from '../shell/Agents'
import { OneQuestion } from '../shell/Dock'
import { Track } from '../ui/Track'
import type { Talk } from '../useTalk'
import { say as name } from '../words/codes'
import { rupees, views } from '../words/money'
import { assumed, couldBeWrong, gaveUp, headline, kinds, list, reason } from '../words/say'
import { Envelope } from './Envelope'
import { WhyLimit } from './WhyLimit'
import { WhyNotPanel } from './WhyNot'

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

export function Plan({ talk, file, plan, out }: { talk: Talk; file: ForecastFile; plan: PlanOf; out: Creator[] }) {
  const { choices, turns, why, before } = talk
  const famous = useMemo(() => {
    const big = out.find((c) => choices.prices[c.code])
    return big ? whyNot(big.code, choices, file, plan) : null
  }, [out, choices, file, plan])
  const asked = useMemo(() => (why ? whyNot(why, choices, file, plan) : null), [why, choices, file, plan])
  const others = useMemo(() => outside(choices, file, plan), [choices, file, plan])
  const open = out.filter((c) => !choices.prices[c.code])
  const change = before ? difference(before, plan) : null
  const moved = !!change && change.left.length + change.joined.length + change.videos.length > 0 && !choices.approved
  const [all, setAll] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (why) panel.current?.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' })
  }, [why, turns.length])
  // A quote is answered on the creator's own card, so bring it into view.
  const answer = turns.at(-1)?.us ?? ''
  useEffect(() => {
    if (!/^(Pay it|Bargain|Leave it)\. /.test(answer) || !choices.last) return
    const card = document.getElementById(`c-${choices.last}`) ?? document.getElementById('waiting')
    card?.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' })
  }, [answer, choices.last, turns.length])
  // Approving and opening both happen in the envelope, so go there.
  useEffect(() => {
    if (!choices.approved || !turns.length) return
    const go = setTimeout(() => document.getElementById('envelope')?.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' }), 60)
    return () => clearTimeout(go)
  }, [choices.approved, talk.opened])
  // A pressed button that disappears must not drop the keyboard at the top of the page.
  useEffect(() => {
    if (turns.length && document.activeElement === document.body) title.current?.focus({ preventScroll: true })
  }, [turns.length])

  return (
    <main className="mx-auto max-w-[900px] px-4 pb-12 pt-5 sm:px-6 sm:pt-7">
      <p className="mb-3 flex items-center gap-2 text-[13px] text-soft"><i className={`size-2 shrink-0 rounded-full ${file.mode === 'sample' ? 'bg-warn' : 'bg-blue'}`} aria-hidden />{source(file)}</p>
      <h1 ref={title} tabIndex={-1} className={`display ${choices.approved ? 'text-[28px] sm:text-[34px]' : 'text-[34px] sm:text-[52px]'}`}>
        {headline(plan).split(/(?<=\.) /).map((s, i) => <span key={s} className={`roll !block text-balance ${i ? 'quiet' : ''}`} style={{ animationDelay: `${i * 90}ms` }}>{s}</span>)}
      </h1>
      <p className="mt-2.5 max-w-[64ch] text-[15.5px] text-soft">
        Likely between {views(plan.low)} and {views(plan.high)} views. {plan.left >= 500 ? `${rupees(plan.left)} of ${rupees(plan.budget)} left${plan.left > plan.budget * 0.1 ? ', because nobody else here adds enough views' : ''}.` : 'The full budget is used.'}
      </p>
      {choices.approved && <div id="envelope" className="scroll-mt-4"><Envelope talk={talk} file={file} plan={plan} /></div>}

      {moved && (
        <section aria-label="What changed" className="card arrive mt-6 px-4 py-3.5 sm:px-5" key={turns.length}>
          <h2 className="sr-only">What changed</h2>
          <dl className="flex flex-wrap gap-x-9 gap-y-1.5 [&_dt]:mr-1.5 [&_dt]:inline [&_dt]:text-soft [&_dd]:inline">
            {change.left.length > 0 && <div><dt>Out</dt><dd>{list(change.left.map(name))}</dd></div>}
            {change.joined.length > 0 && <div><dt>In</dt><dd>{list(change.joined.map(name))}</dd></div>}
            {change.videos.length > 0 && <div><dt>Videos</dt><dd>{list(change.videos.map((v) => `${name(v.code)} ${v.before} to ${v.after}`))}</dd></div>}
            <div><dt>Views</dt><dd>{Math.abs(change.views) < 1000 ? 'about the same' : `about ${views(Math.abs(change.views))} ${change.views > 0 ? 'more' : 'fewer'}`}</dd></div>
          </dl>
        </section>
      )}

      <div ref={panel} className="scroll-mt-4">{asked && <WhyNotPanel w={asked} talk={talk} file={file} />}</div>
      <Disagreement plan={plan} />

      <section id="creators" aria-label="Who to back" className="mt-3 scroll-mt-4">
        <p className="mb-2.5 text-[13.5px] text-soft">Every price here is one you typed. GST and the right to run a video as an ad are extra.</p>
        <ul className="space-y-3">{plan.rows.map((r, i) => <Line key={r.creator.code} i={i} r={r} file={file} talk={talk} />)}</ul>
      </section>
      <OneQuestion talk={talk} className="mt-3 sm:hidden" />
      {others.length > 0 && (
        <section id="waiting" aria-label="Not at this price" className="card mt-4 scroll-mt-4 p-4 sm:p-5">
          <h2 className="font-semibold">Not at the price they ask</h2>
          <ul className="mt-2 divide-y divide-line">
            {others.map((w) => (
              <li key={w.creator.code} id={`c-${w.creator.code}`} className="grid grid-cols-[1fr_auto] items-center gap-x-5 gap-y-1 py-2.5 text-[14.5px] sm:grid-cols-[minmax(0,1fr)_120px_minmax(0,1.6fr)_auto]">
                <b className="font-semibold">{name(w.creator.code)}</b>
                <span className="text-soft max-sm:text-right">asked {rupees(w.price)}</span>
                <p className="max-sm:col-span-2"><Verdict v={w.verdict === 'pay' ? 'bargain' : w.verdict} /> <span className="ml-1">{!w.limit.shown ? 'No price earns them a place here.' : w.limit.shown >= w.price ? 'No gain at this price. Ask for less.' : <>Worth up to <b className="font-semibold text-blue">{rupees(w.limit.shown)}</b> here.</>}</span></p>
                {!choices.approved && <button type="button" className="btn-ghost min-h-9! px-2.5! py-1! text-[14px] max-sm:col-span-2 max-sm:justify-self-start" onClick={() => talk.press(`Why not ${name(w.creator.code)}?`, [{ do: 'why_not', code: w.creator.code }])}>Why not<span className="sr-only"> {name(w.creator.code)}</span></button>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mt-6 grid gap-3 md:grid-cols-3">
        <Part title="What I assumed">{assumed(choices, file).map((t) => <p key={t}>{t}</p>)}</Part>
        <Part title="What we gave up"><p>{gaveUp(famous, plan.budget)}</p></Part>
        <Part title="What could prove this wrong"><p>{couldBeWrong(plan)}</p></Part>
      </div>
      {open.length > 0 && (
        <section id="left-out" aria-label="Left out" className="no-print card mt-3 scroll-mt-4 p-4 sm:p-5">
          <h2 className="font-semibold">{open.length} more fit, with no price typed.</h2>
          <div className="mt-3 flex flex-wrap gap-2 max-sm:grid max-sm:grid-cols-2">
            {(all ? open : open.slice(0, 6)).map((c) => choices.approved ? <span key={c.code} className="rounded-full border border-line px-3 py-2 text-[14px]">{name(c.code)} <span className="text-soft">{views(c.followers)}</span></span> : (
              <button key={c.code} type="button" className="btn-glass px-3! text-[14px] max-sm:gap-1.5!" aria-label={`Why not ${name(c.code)}?`} onClick={() => talk.press(`Why not ${name(c.code)}?`, [{ do: 'why_not', code: c.code }])}>{name(c.code)} <span className="font-normal text-soft">{views(c.followers)}</span></button>
            ))}
            {open.length > 6 && <button type="button" className="btn-ghost" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${open.length}`}</button>}
            {!choices.approved && <button type="button" className="btn-ghost" onClick={() => talk.press('Change the prices', [{ do: 'open_prices' }])}>Change the prices</button>}
          </div>
          <p className="mt-2.5 text-[13px] text-soft">They are out because I never guess a price. Press one to add theirs. The number is followers.</p>
        </section>
      )}
    </main>
  )
}

const Part = ({ title, id, children }: { title: string; id?: string; children: React.ReactNode }) => (
  <section id={id} className="card scroll-mt-4 p-4 sm:p-5">
    <h2 className="font-semibold">{title}</h2>
    <div className="mt-1.5 space-y-2 text-[14.5px] text-soft">{children}</div>
  </section>
)

const TONE = { pay: 'bg-good/10 text-good', bargain: 'bg-warn/10 text-warn', leave: 'bg-elevated text-ink' }
const Verdict = ({ v }: { v: keyof typeof TONE }) => <b className={`rounded-full px-2.5 py-0.5 text-[13px] font-semibold ${TONE[v]}`}>{{ pay: 'Pay', bargain: 'Bargain', leave: 'Leave' }[v]}</b>

function Line({ r, i, file, talk }: { r: Row; i: number; file: ForecastFile; talk: Talk }) {
  const c = r.creator
  const [why, setWhy] = useState(false)
  return (
    <li id={`c-${c.code}`} className="card rise px-4 py-3.5 sm:px-5" style={{ animationDelay: `${Math.min(i, 6) * 60}ms` }}>
      <div className="grid gap-x-8 gap-y-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,0.9fr)]">
        <div>
          <h3 className="flex flex-wrap items-center gap-2 text-[18px] font-semibold leading-6 tracking-tight">
            {name(c.code)}
            {c.rising.is && c.rising.proven && <span className="rounded-full bg-good/10 px-2 text-[12.5px] font-medium tracking-normal text-good">Rising</span>}
            {r.verdict && <Verdict v={r.verdict} />}
          </h3>
          <p className="text-[14px] leading-5">{r.videos} {kinds(r.forecast.kind, r.videos)}{r.videos > 1 ? `, ${rupees(r.cost)} in all` : ''}</p>
          <p className="text-[13px] leading-5 text-soft">{views(c.followers)} followers</p>
        </div>
        <div>
          <div className="flex items-end justify-between gap-3">
            <p className="text-[13px] leading-5 text-soft">Pay up to<b key={r.limit.shown} className="roll !block text-[22px] font-semibold leading-6 tracking-tight text-blue">{r.limit.shown ? rupees(r.limit.shown) : 'no price'}{r.videos > 1 && r.limit.shown ? <span className="ml-1.5 whitespace-nowrap text-[13px] font-normal leading-none tracking-normal text-soft">a video</span> : null}</b></p>
            <p className="text-right text-[13px] leading-5 text-soft">They asked<b className="block text-[15px] font-medium leading-6 text-ink">{rupees(r.price)}</b></p>
          </div>
          <Track price={r.price} limit={r.limit.shown} verdict={r.verdict} />
        </div>
        <div className="max-sm:flex max-sm:flex-wrap max-sm:items-baseline max-sm:gap-x-2">
          <p className="text-[13px] leading-5 text-soft">Likely views{r.videos > 1 ? ', each' : ''}</p>
          <p className="whitespace-nowrap text-[16px] font-medium leading-6">{views(r.forecast.low)} to {views(r.forecast.high)}</p>
          <p className="text-[13px] leading-5 text-soft">usually {views(c.usualViews)}</p>
        </div>
      </div>
      <div className="mt-1.5 flex justify-between gap-x-3 max-sm:flex-col sm:items-center">
        <div className="min-w-0 flex-1 text-[14px] leading-snug text-soft">
          {r.limit.shown < r.price && <p className="font-medium text-ink">Their price is over my limit.</p>}
          <p>{reason(r, file)}</p>
          {r.kept && <p className="mt-0.5 font-medium text-ink">Kept by you.{r.keptCost >= 1000 ? ` This costs about ${views(r.keptCost)} views.` : ''}</p>}
        </div>
        <div className="no-print -mr-2 flex shrink-0 items-center max-sm:-ml-2.5 max-sm:mr-0 max-sm:mt-1">
          <button type="button" aria-expanded={why} className="btn-ghost min-h-9! px-2.5! py-1! text-[14px] text-blue!" onClick={() => setWhy(!why)}>{why ? 'Close' : 'Why this limit'}<span className="sr-only"> for {name(c.code)}</span></button>
          {!talk.choices.approved && (<>
            {!r.kept && <button type="button" className="btn-ghost min-h-9! px-2.5! py-1! text-[14px]" onClick={() => talk.press(`Keep ${name(c.code)}`, [{ do: 'lock', code: c.code }])}>Keep<span className="sr-only"> {name(c.code)}</span></button>}
            <button type="button" className="btn-ghost min-h-9! px-2.5! py-1! text-[14px]" onClick={() => talk.press(`Drop ${name(c.code)}`, [{ do: 'remove', code: c.code }])}>Drop<span className="sr-only"> {name(c.code)}</span></button>
          </>)}
        </div>
      </div>
      {why && <WhyLimit r={r} file={file} choices={talk.choices} />}
    </li>
  )
}


import { useEffect, useMemo, useRef } from 'react'
import type { ForecastFile } from '../data/types'
import { NAME } from '../name'
import { difference, fitting, whyNot, type Plan as PlanOf, type Row } from '../plan/session'
import type { Talk } from '../useTalk'
import { say as name } from '../words/codes'
import { rupees, views } from '../words/money'
import { assumed, clash, couldBeWrong, gaveUp, headline, kinds, leftOut, list, reason } from '../words/say'
import { Box } from './Box'
import { WhyNotPanel } from './WhyNot'

export function Plan({ talk, file, plan }: { talk: Talk; file: ForecastFile; plan: PlanOf }) {
  const { choices, turns, why, before } = talk
  const fits = useMemo(() => fitting(choices.goal!, file).list, [choices.goal, file])
  const out = useMemo(() => leftOut(choices, plan, fits), [choices, plan, fits])
  const famous = useMemo(() => (out[0] ? whyNot(out[0].code, choices, file, plan) : null), [out, choices, file, plan])
  const asked = useMemo(() => (why ? whyNot(why, choices, file, plan) : null), [why, choices, file, plan])
  const change = before ? difference(before, plan) : null
  const last = turns.at(-1)
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (why) panel.current?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }, [why, turns.length])
  // A pressed button that disappears must not drop the keyboard at the top of the page.
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (turns.length && document.activeElement === document.body) title.current?.focus({ preventScroll: true })
  }, [turns.length])
  const press = (label: string, a: Parameters<Talk['press']>[1]) => () => talk.press(label, a)
  const q = choices.asked
  const answers: [string, Parameters<Talk['press']>[1]][] =
    q?.about === 'yes' ? [['Yes', q.then], ['No', [{ do: 'no' }]]]
    : q?.about === 'videos' ? [['One video', [{ do: 'set_quote', code: q.code, total: q.total, videos: 1 }]], [`All ${q.plan}`, [{ do: 'set_quote', code: q.code, total: q.total, videos: q.plan }]]]
    : q?.about === 'lakh' ? [['Yes, lakh', [{ do: 'set_quote', code: q.code, total: Math.round(q.number * 1e5), videos: null }]]]
    : []

  return (
    <div className="mx-auto max-w-6xl px-3 pb-64 pt-4 sm:px-5 lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-8 lg:pb-16 lg:pt-8 print:block print:pb-0">
      <main className="min-w-0">
        <div className="flex items-baseline justify-between gap-4">
          <p className="font-head text-lg text-red">{NAME}</p>
          <button type="button" className="link no-print text-[15px]" onClick={talk.restart}>Start again</button>
        </div>
        {file.mode === 'sample' && <p className="mt-2 border border-line bg-sheet px-3 py-2 text-sm">Sample forecasts with invented creators. Not real results.</p>}

        <h1 ref={title} tabIndex={-1} className="mt-4 outline-none max-w-[24ch] font-head text-[26px] leading-[1.18] sm:text-[34px]">{headline(plan)}</h1>
        <p className="mt-2 text-soft">
          Likely between {views(plan.low)} and {views(plan.high)} views. {plan.left >= 500 ? `${rupees(plan.left)} of ${rupees(plan.budget)} left${plan.left > plan.budget * 0.1 ? ', because nobody else here adds enough views' : ''}.` : 'The full budget is used.'}
        </p>

        {!choices.approved && <button type="button" className="btn no-print mt-3 sm:hidden" onClick={press('Approve', [{ do: 'approve' }])}>Approve this plan</button>}

        {plan.clash && (
          <section aria-label="Where the agents disagreed" className="mt-5 max-w-[68ch] border-l-4 border-warn pl-4">
            <h2 className="font-semibold text-warn">Where the agents disagreed</h2>
            <dl className="mt-1 space-y-1">
              {clash(plan.clash).map((x) => <div key={x.who}><dt className="inline font-semibold">{x.who}: </dt><dd className="inline">{x.said}</dd></div>)}
            </dl>
          </section>
        )}

        {change && change.left.length + change.joined.length + change.videos.length > 0 && !choices.approved && (
          <section aria-label="What changed" className="arrive mt-5 border-y border-line py-3">
            <p>
              {change.left.length > 0 && <><b>Out:</b> {list(change.left.map(name))}. </>}
              {change.joined.length > 0 && <><b>In:</b> {list(change.joined.map(name))}. </>}
              {change.videos.length > 0 && <><b>Videos:</b> {list(change.videos.map((v) => `${name(v.code)} ${v.before} to ${v.after}`))}. </>}
              <b>Views:</b> {views(before!.views) === views(plan.views) ? 'about the same' : `${views(before!.views)} to ${views(plan.views)}`}.
            </p>
            <button type="button" className="link text-[15px]" onClick={() => talk.press('Undo', [{ do: 'undo' }])}>Undo</button>
          </section>
        )}

        <div ref={panel} className="scroll-mt-4">{asked && <WhyNotPanel w={asked} talk={talk} file={file} />}</div>

        <section aria-label="Who to back" className="ledger mt-6">
          <ul className="divide-y divide-line !px-0">
            {plan.rows.map((r) => <Line key={r.creator.code} r={r} file={file} talk={talk} />)}
          </ul>
        </section>
        {plan.waiting.length > 0 && (
          <section aria-label="Quotes that are too high" className="mt-4">
            <h2 className="font-semibold">Out at the price they quoted</h2>
            <ul className="mt-1 space-y-1">
              {plan.waiting.map((w) => (
                <li key={w.creator.code}>
                  {name(w.creator.code)} asked {rupees(w.quote.total / w.quote.videos)} a video. <b>{w.verdict === 'bargain' ? 'Bargain' : 'Leave'}.</b>{' '}
                  {w.limit.shown ? `Back in at ${rupees(w.limit.shown)}.` : 'No price fits this plan.'}
                </li>
              ))}
            </ul>
          </section>
        )}
        <p className="mt-2 text-sm text-soft">Starting prices are simulated until you type a real quote. Each limit holds while the others stay at the price shown. Without GST or ad rights.</p>

        <div className="mt-7 grid gap-6 sm:grid-cols-2">
          <Part title="What I assumed">{assumed(choices, file).map((t) => <p key={t}>{t}</p>)}</Part>
          <Part title="What we gave up">
            <p>{gaveUp(famous, plan.budget)}</p>
            {out.length > 0 && !choices.approved && (
              <p className="no-print mt-1 flex flex-wrap items-center gap-x-4">
                {out.slice(0, 3).map((c) => (
                  <button key={c.code} type="button" className="link text-[15px]" onClick={() => talk.press(`Why not ${name(c.code)}?`, [{ do: 'why_not', code: c.code }])}>
                    Why not {name(c.code)}?
                  </button>
                ))}
              </p>
            )}
          </Part>
          <Part title="What could prove this wrong"><p>{couldBeWrong(plan)}</p></Part>
          <div className="self-end">
            {choices.approved ? (
              <div className="arrive">
                <p className="font-semibold text-good">Approved. This plan is fixed.</p>
                <div className="no-print mt-2 flex gap-3">
                  <button type="button" className="btn" onClick={() => window.print()}>Print or save</button>
                  <button type="button" className="btn" onClick={() => talk.press('Undo', [{ do: 'undo' }])}>Open it again</button>
                </div>
              </div>
            ) : (
              <button type="button" className="btn btn-main no-print w-full sm:w-auto" onClick={() => talk.press('Approve', [{ do: 'approve' }])}>Approve this plan</button>
            )}
          </div>
        </div>
      </main>

      <aside aria-label="Change the plan" className="no-print fixed inset-x-0 bottom-0 z-10 border-t border-line bg-page px-3 pb-3 pt-2 lg:sticky lg:top-8 lg:self-start lg:border-0 lg:p-0">
        <div className="hidden max-h-[46dvh] space-y-4 overflow-y-auto pb-4 lg:block">
          {turns.slice(0, -1).map((t, i) => <Said key={i} t={t} old />)}
        </div>
        {last && <div role="status" className="max-h-[22dvh] overflow-y-auto pb-3 lg:max-h-none" key={turns.length}><Said t={last} /></div>}
        {answers.length > 0 && !choices.approved && (
          <div className="flex gap-2 pb-3">
            {answers.map(([label, a]) => <button key={label} type="button" className="btn" onClick={press(label, a)}>{label}</button>)}
          </div>
        )}
        <Box label="Change the plan in your own words" hint={choices.approved ? 'Say undo to change it' : plan.budget > 600_000 ? 'Cut the budget to ₹6,00,000' : 'Drop the most expensive one'} button="Send" rows={1} small onSend={talk.send} />
      </aside>
    </div>
  )
}

function Said({ t, old }: { t: { you: string; us: string }; old?: boolean }) {
  return (
    <div className={old ? 'text-soft' : 'arrive'}>
      <p className="truncate text-sm text-soft">You: {t.you}</p>
      <p>{t.us}</p>
    </div>
  )
}

function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="font-semibold">{title}</h2>
      <div className="mt-1 max-w-[52ch] space-y-1 text-soft">{children}</div>
    </section>
  )
}

function Line({ r, file, talk }: { r: Row; file: ForecastFile; talk: Talk }) {
  const c = r.creator
  const what = `${r.videos} ${kinds(r.forecast.kind, r.videos)}`
  return (
    <li className="py-4 pl-[34px] pr-4 sm:pl-[48px] sm:pr-6">
      <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-[minmax(0,1.5fr)_1fr_1fr_1fr]">
        <div className="col-span-2 sm:col-span-1">
          <h3 className="text-lg font-semibold leading-tight">
            {name(c.code)}
            {c.rising.is && c.rising.proven && <span className="ml-2 align-middle text-sm font-medium text-good">Rising</span>}
          </h3>
          <p className="text-[15px] text-soft">{what}, {views(c.followers)} followers</p>
        </div>
        <Figure label="Pay up to" strong note={r.limit.shown < r.price ? 'their price is over this' : r.videos > 1 ? 'for each video' : 'for the video'}>{r.limit.shown ? rupees(r.limit.shown) : 'No price'}</Figure>
        <Figure label={r.quoted ? 'They asked' : 'Starting price'} note={[r.videos > 1 ? `${rupees(r.cost)} in all` : '', r.quoted ? '' : 'our estimate'].filter(Boolean).join(', ')}>{rupees(r.price)}</Figure>
        <div className="col-span-2 sm:col-span-1">
          <Figure label="Likely views, each" note={`usually ${views(c.usualViews)}`}>{views(r.forecast.low)} to {views(r.forecast.high)}</Figure>
        </div>
      </div>
      <p className="mt-2 max-w-[70ch] text-[15px]">{reason(r, file)}</p>
      {r.kept && <p className="mt-1 text-[15px] font-medium">Kept by you.{r.keptCost >= 1000 ? ` This costs about ${views(r.keptCost)} views.` : ''}</p>}
      {!talk.choices.approved && (
        <div className="no-print -mb-2 flex gap-5">
          {!r.kept && <button type="button" className="link text-[15px]" onClick={() => talk.press(`Keep ${name(c.code)}`, [{ do: 'lock', code: c.code }])}>Keep<span className="sr-only"> {name(c.code)}</span></button>}
          <button type="button" className="link text-[15px]" onClick={() => talk.press(`Drop ${name(c.code)}`, [{ do: 'remove', code: c.code }])}>Drop<span className="sr-only"> {name(c.code)}</span></button>
        </div>
      )}
    </li>
  )
}

export function Figure({ label, note, strong, children }: { label: string; note?: string; strong?: boolean; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-sm text-soft">{label}</p>
      <p className={strong ? 'text-xl font-semibold leading-tight text-red' : 'text-[17px] leading-snug'}>{children}</p>
      {note && <p className="text-sm text-soft">{note}</p>}
    </div>
  )
}

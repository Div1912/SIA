import { MailOpen } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import summary from '../../../results/summary.json'
import { longDate } from '../data/load'
import { loadOutcomes, nextVideos, type Outcomes } from '../data/outcomes'
import type { ForecastFile } from '../data/types'
import { mostFollowed, type Plan } from '../plan/session'
import type { Talk } from '../useTalk'
import { say as name } from '../words/codes'
import { rupees, views } from '../words/money'
import { kinds } from '../words/say'

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0)

/** After approval: what really happened next, beside what we said. */
export function Envelope({ talk, file, plan }: { talk: Talk; file: ForecastFile; plan: Plan }) {
  const [got, set] = useState<Outcomes | 'bad' | null>(null)
  useEffect(() => {
    if (talk.opened && !got) loadOutcomes(file).then(set, () => set('bad'))
  }, [talk.opened, got, file])
  const others = useMemo(() => mostFollowed(talk.choices, file), [talk.choices, file])

  if (!talk.opened)
    return (
      <section aria-label="The envelope" className="no-print crystal rise mt-5 flex scroll-mt-4 flex-wrap items-center gap-x-4 gap-y-3 p-5 sm:mt-6 sm:gap-x-8 sm:gap-y-5 sm:p-7">
        <Sealed />
        <div className="min-w-0 flex-1 basis-40 sm:basis-64">
          <h2 className="display text-[23px] sm:text-[36px]">Plan approved.<br /><span className="quiet">Now see if I was right.</span></h2>
          <p className="mt-3 max-w-[46ch] text-[15px] max-sm:hidden text-soft">{file.mode === 'sample' ? 'Inside are invented results, for this sample.' : 'Inside are real results, one real video for each dot, scaled to these creators.'} It stayed shut until you decided.</p>
        </div>
        <p className="w-full text-[13.5px] text-soft sm:hidden">{file.mode === 'sample' ? 'Invented results, for this sample.' : 'Real results, one real video for each dot.'}</p>
        <button type="button" className="btn-primary min-h-12 px-6 text-[15.5px] max-sm:w-full" onClick={talk.openEnvelope}><MailOpen size={17} /> Open the envelope</button>
      </section>
    )
  if (got === 'bad') return <p role="alert" className="card mt-6 p-5">I could not open the envelope. Refresh the page and try again. Your plan is safe.</p>
  if (!got) return <p role="status" className="card mt-6 p-5 text-soft">Opening</p>

  const rows = plan.rows.map((r) => ({ r, real: nextVideos(got, r.creator.code, r.forecast.topic, r.forecast.kind, r.videos) }))
  const total = sum(rows.flatMap((x) => x.real))
  const cost = sum(rows.map((x) => (x.r.cost * x.real.length) / x.r.videos))
  const videos = rows.flatMap((x) => x.real.map((v) => v >= x.r.forecast.low && v <= x.r.forecast.high))
  const inside = videos.filter(Boolean).length
  const famous = sum(others.flatMap((x) => nextVideos(got, x.creator.code, x.forecast.topic, x.forecast.kind, 1)))
  const famousCost = sum(others.map((x) => x.cost))
  const per = (v: number, c: number) => (c ? Math.round((v / c) * 100) : 0)
  const mine = per(total, cost)
  const theirs = per(famous, famousCost)
  const held = total >= plan.low && total <= plan.high
  const top = Math.max(mine, theirs, 1)
  return (
    <section aria-label="What really happened" className="crystal rise mt-6 scroll-mt-4 p-5 sm:p-8">
      <p className="tag">{got.mode === 'sample' ? 'Invented results, for this sample' : `What happened by ${longDate(got.until)}`}</p>
      <h2 className="display mt-3 text-[34px] sm:text-[52px]"><span className="roll !block text-balance">They got {views(total)} views.</span><span className="quiet roll !block" style={{ animationDelay: '120ms' }}>I said about {views(plan.views)}.</span></h2>
      <p className="mt-3 max-w-[60ch] text-[15.5px] text-soft">
        {held ? `That is inside the range I gave, ${views(plan.low)} to ${views(plan.high)}.` : total < plan.low ? `That is below the range I gave, ${views(plan.low)} to ${views(plan.high)}. I was wrong here.` : `That is above the range I gave, ${views(plan.low)} to ${views(plan.high)}.`} {inside} of {videos.length} videos landed inside their own range.
      </p>

      <div className="mt-7 grid gap-x-10 gap-y-4 rounded-3xl bg-surface/70 p-5 sm:p-6">
        <h3 className="text-[15px] font-semibold">Views for every ₹100 spent</h3>
        {([['This plan', mine, 'bg-blue'], ['Most followed, same budget', theirs, 'bg-ink/30']] as const).map(([l, v, tone]) => (
          <div key={l} className="grid items-center gap-x-5 gap-y-1 sm:grid-cols-[270px_1fr_56px]">
            <span className="text-[14.5px]">{l}</span>
            <span className="h-3 rounded-full bg-ink/[0.06] max-sm:order-3" aria-hidden><i className={`block h-3 rounded-full transition-[width] duration-700 ${tone}`} style={{ width: `${(100 * v) / top}%` }} /></span>
            <b className="text-right text-[16px] font-semibold max-sm:-mt-7">{v}</b>
          </div>
        ))}
      </div>

      <h3 className="mt-8 text-[15px] font-semibold">Each video, beside the range I gave</h3>
      <p className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-soft">{([['h-1.5 w-5 bg-blue/35', 'what I said'], ['size-2.5 bg-blue', 'landed inside'], ['size-2.5 bg-good', 'did better'], ['size-2.5 bg-warn', 'did worse']] as const).map(([k, l]) => <span key={l} className="flex items-center gap-2"><i className={`rounded-full ${k}`} aria-hidden />{l}</span>)}</p>
      <ul className="mt-2 divide-y divide-line">
        {rows.map(({ r, real }) => {
          const f = r.forecast
          const end = Math.max(f.high, ...real) * 1.04
          return (
            <li key={r.creator.code} className="grid items-center gap-x-6 gap-y-2 py-3.5 sm:grid-cols-[170px_1fr_200px]">
              <p className="leading-snug"><b className="font-semibold">{name(r.creator.code)}</b><span className="block text-[13px] text-soft">{r.videos} {kinds(f.kind, r.videos)}</span></p>
              <span role="img" aria-label={`Range ${views(f.low)} to ${views(f.high)}. Real ${real.map(views).join(', ')}.`} className="relative h-4">
                <i className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-ink/[0.07]" />
                <i className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-blue/35" style={{ left: `${(100 * f.low) / end}%`, width: `${(100 * (f.high - f.low)) / end}%` }} />
                {real.map((v, i) => <i key={i} className={`absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-surface shadow-md ${v < f.low ? 'bg-warn' : v > f.high ? 'bg-good' : 'bg-blue'}`} style={{ left: `${(100 * v) / end}%` }} />)}
              </span>
              <p className="text-[14px] leading-snug sm:text-right">{real.length ? real.map(views).join(', ') : 'No video posted'}<span className="block text-[13px] text-soft">said {views(f.low)} to {views(f.high)}</span></p>
            </li>
          )
        })}
      </ul>
      <p className="mt-4 text-[13px] text-soft">One plan can be lucky or unlucky. <a href="#tested" className="font-medium text-blue underline underline-offset-4">{Object.keys(summary.checks).length ? 'See how we tested over many weeks' : 'See how we test'}</a></p>
      <p className="sr-only">This plan spent {rupees(cost)} on the videos counted here.</p>
    </section>
  )
}

const Sealed = () => (
  <svg viewBox="0 0 132 92" className="w-[72px] shrink-0 sm:w-[132px] drop-shadow-xl" aria-hidden>
    <defs><linearGradient id="env" x1="0" y1="0" x2="1" y2="1"><stop stopColor="var(--color-surface)" /><stop offset="1" stopColor="var(--color-lilac)" /></linearGradient></defs>
    <rect x="1" y="1" width="130" height="90" rx="14" fill="url(#env)" stroke="var(--color-rim)" strokeWidth="2" />
    <path d="M5 86 52 46M127 86 80 46" stroke="var(--color-edge)" strokeWidth="1.5" />
    <path d="M4 8 58 51q8 6 16 0L128 8" fill="var(--color-surface)" stroke="var(--color-edge)" strokeWidth="1.5" strokeLinejoin="round" />
    <circle cx="66" cy="53" r="13" fill="var(--color-blue)" /><path d="M60.500 53.500l4 4 7.500-8" fill="none" stroke="var(--color-page)" strokeWidth="2.600" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

import { ArrowRight, Ban, Banknote, CircleSlash, Megaphone, MessageCircle, Moon, Radar, Scale, ShieldCheck, Sun, TrendingUp, TriangleAlert, UsersRound, Wallet } from 'lucide-react'
import { useMemo } from 'react'
import summary from '../../../results/summary.json'
import { source } from '../data/load'
import type { ForecastFile } from '../data/types'
import { forecastFor, shortlist, START } from '../plan/session'
import { Logo } from '../ui/Mark'
import { Wave } from '../ui/Wave'
import type { useTheme } from '../useTheme'
import { say as name } from '../words/codes'
import { views } from '../words/money'
import { topicName } from '../words/say'
import { Quotes } from './Quotes'

const GOAL = { topics: ['skincare', 'student'], main: 'skincare', avoid: ['fairness', 'betting'], assumed: [], text: '' }
const go = (id: string) => () => document.getElementById(id)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
const Start = ({ big }: { big?: boolean }) => (
  <a href="#app" className={`group inline-flex items-center gap-4 rounded-full bg-main font-medium text-onmain transition-all hover:-translate-y-0.5 hover:shadow-lg ${big ? 'py-2 pl-7 pr-2 text-[17px]' : 'min-h-11 px-5 text-[14.5px]'}`}>
    Make a plan {big && <span className="grid size-11 place-items-center rounded-full bg-onmain text-main transition-transform group-hover:translate-x-0.5"><ArrowRight size={19} /></span>}
  </a>
)
const Frame = ({ id, tone = '', children }: { id?: string; tone?: string; children: React.ReactNode }) => (
  <section id={id} className="scene scroll-mt-4 px-2.5 pb-2.5 sm:px-4 sm:pb-4">
    <div className={`grain relative overflow-hidden rounded-[28px] sm:rounded-[36px] ${tone}`}><div className="relative z-10 mx-auto max-w-[1400px] px-5 py-16 sm:px-10 sm:py-24">{children}</div></div>
  </section>
)
const Two = ({ a, b }: { a: string; b: string }) => <h2 className="display text-[38px] sm:text-[56px] xl:text-[68px]"><span className="block text-balance">{a}</span><span className="quiet block text-balance">{b}</span></h2>

const TILE = ['bg-blue/12 text-blue', 'bg-good/12 text-good', 'bg-violet/12 text-violet', 'bg-warn/12 text-warn']
const Tile = ({ i, children }: { i: number; children: React.ReactNode }) => <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${TILE[i % 4]}`}>{children}</span>
/** Four lines that meet at the plan, or leave it. */
const Flow = ({ out }: { out?: boolean }) => (
  <svg viewBox="0 0 72 352" preserveAspectRatio="none" className={`h-[352px] w-full max-lg:hidden ${out ? '-scale-x-100 text-good' : 'text-blue'}`} aria-hidden>
    {[35, 129, 223, 317].map((y, i) => <path key={y} d={`M0 ${y}C40 ${y} 32 176 72 176`} fill="none" stroke="currentColor" strokeWidth="2" strokeOpacity="0.45" vectorEffect="non-scaling-stroke" strokeDasharray="5 7" className="flow" style={{ animationDelay: `${i * -0.4}s`, animationDirection: out ? 'reverse' : undefined }} />)}
  </svg>
)

export function Landing({ file, theme }: { file: ForecastFile; theme: ReturnType<typeof useTheme> }) {
  // Real forecasts from the same file as the app. No price is shown, because every price is the visitor's.
  const people = useMemo(() => {
    const goal = { ...GOAL, topics: GOAL.topics.filter((t) => file.topics.some((x) => x.id === t)) }
    return shortlist({ ...START, goal, budget: 1_000_000 }, file).map((creator) => ({ creator, forecast: forecastFor(creator, goal, file)! }))
  }, [file])
  const two = useMemo(() => {
    const near = people.slice(2, 7).sort((a, b) => b.forecast.expected / b.creator.usualViews - a.forecast.expected / a.creator.usualViews)
    return [near[0]!, near.at(-1)!]
  }, [people])
  const odd = useMemo(() => file.creators.find((c) => c.audit.state === 'check' && c.forecasts.some((f) => file.topics.find((t) => t.id === f.topic)!.growth >= 0.1)), [file])
  const grows = odd && file.topics.find((t) => t.growth >= 0.1 && odd.forecasts.some((f) => f.topic === t.id))
  return (
    <div className="relative">
      <header className="fixed inset-x-0 top-4 z-40 px-5 sm:top-6 sm:px-9">
        <div className="crystal mx-auto flex h-[60px] max-w-[1400px] items-center justify-between rounded-full pl-5 pr-2">
          <a href="#" aria-label="SIA"><Logo size={22} /></a>
          <nav aria-label="On this page" className="flex gap-1 text-[14.5px] max-md:hidden">
            {[['How it works', 'how'], ['The agents', 'agents'], ['The test', 'test']].map(([l, id]) => <button key={id} type="button" className="rounded-full px-4 py-2 transition-colors hover:bg-ink/5" onClick={go(id!)}>{l}</button>)}
          </nav>
          <div className="flex items-center gap-1.5">
            <button type="button" className="btn-icon rounded-full!" aria-label={theme.dark ? 'Use light colours' : 'Use dark colours'} onClick={theme.flip}>{theme.dark ? <Sun size={17} /> : <Moon size={17} />}</button>
            <Start />
          </div>
        </div>
      </header>

      <main>
        <section className="p-2.5 sm:p-4">
          <div className="grain relative flex min-h-[calc(100svh-20px)] items-center overflow-hidden rounded-[28px] sm:min-h-[calc(100svh-32px)] sm:rounded-[36px]">
            <Wave still />
            <div className="relative z-10 mx-auto grid w-full max-w-[1400px] grid-cols-1 items-center gap-12 px-5 pb-14 pt-28 sm:px-10 lg:grid-cols-[1.35fr_1fr] lg:gap-10">
              <div className="rise">
                <p className="inline-flex items-center gap-2.5 rounded-full border border-rim bg-clear px-4 py-1.5 text-[13.5px]"><Scale size={15} className="text-blue" aria-hidden /> For when they say “this is final”</p>
                <h1 className="display mt-7 text-balance text-[46px] sm:text-[72px] lg:text-[60px] xl:text-[84px]">Know the most to pay.<br /><span className="quiet block text-balance">Before you say yes.</span></h1>
                <p className="mt-7 max-w-[46ch] text-[18px] leading-relaxed text-soft sm:text-[20px]">Say what you’re launching and your budget. SIA finds who to ask. Type what they quote, and it picks who to back and the most to pay each.</p>
                <div className="mt-9 flex flex-wrap items-center gap-6">
                  <Start big />
                  <button type="button" className="border-b border-ink/30 pb-0.5 text-[16px] font-medium" onClick={go('how')}>See how it works</button>
                </div>
              </div>
              <div className="rise mx-auto w-full max-w-[500px]" style={{ animationDelay: '140ms' }}><Quotes two={two} tag={file.mode === 'sample' ? 'Sample' : ''} /></div>
            </div>
          </div>
        </section>

        <Frame id="how" tone="bg-linear-to-br from-lilac to-sky/60">
          <Two a="One messy sentence in." b="One clear plan out." />
          <div className="mt-12 grid items-center gap-5 lg:grid-cols-[1fr_72px_1.75fr_72px_1fr] lg:gap-0">
            <ul className="flex flex-col gap-3">
              {([[Megaphone, '“sunscreen for college students”'], [Wallet, '“we have ₹10 lakh”'], [Ban, '“no one who does fairness products”'], [MessageCircle, 'the prices they quote you']] as const).map(([Icon, t], i) => <li key={t} className="card flex min-h-[76px] items-center lg:h-[82px] gap-3.5 px-4 py-3 text-[15px] leading-snug"><Tile i={i}><Icon size={18} aria-hidden /></Tile>{t}</li>)}
            </ul>
            <Flow />
            <div className="[perspective:1400px]">
              <div className="card p-5 [transform:rotateY(-3deg)_rotateX(2deg)] sm:p-7">
                <p className="display text-balance text-[28px] sm:text-[36px]">{people.length} fit this launch best.<br /><span className="quiet">What does each one ask?</span></p>
                <ul className="mt-5 divide-y divide-line">
                  {people.slice(0, 4).map(({ creator: c, forecast: f }) => (
                    <li key={c.code} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 py-2.5 text-[14.5px] sm:grid-cols-[88px_1fr_104px]">
                      <b className="font-semibold">{name(c.code)}</b><span className="whitespace-nowrap text-soft max-sm:order-3 max-sm:col-span-2">{views(f.low)} to {views(f.high)} views</span><span className="rounded-xl border border-dashed border-edge px-3 py-1.5 text-soft">₹ you type</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-[13.5px] text-soft">The views are our forecasts. The prices are only ever yours.{file.mode === 'sample' ? ' Sample creators.' : ''}</p>
              </div>
            </div>
            <Flow out />
            <ul className="flex flex-col gap-3">
              {([[UsersRound, 'Who to back', '4 to 8 people, never one big bet'], [Banknote, 'The most to pay each', 'Answer a quote in a minute'], [CircleSlash, 'What you gave up', 'Who was left out, and why'], [TriangleAlert, 'What could go wrong', 'Said before you approve, not after']] as const).map(([Icon, t, d], i) => (
                <li key={t} className="card flex min-h-[76px] items-center lg:h-[82px] gap-3.5 px-4 py-3"><Tile i={i + 1}><Icon size={18} aria-hidden /></Tile><p className="leading-snug"><b className="font-semibold">{t}</b><br /><span className="text-[14px] text-soft">{d}</span></p></li>
              ))}
            </ul>
          </div>
        </Frame>

        <Frame id="agents" tone="bg-[#0b1220] text-white [--color-ink:#f2f6ff] [--color-soft:#a9b6cf] [--color-quiet:rgb(200_220_255/0.5)] [--color-rim:rgb(255_255_255/0.12)] [--color-pane:rgb(36_48_74/0.9)] [--color-pane2:rgb(20_28_46/0.9)] [--color-blue:#8ab4ff] [--color-violet:#b9aefc] [--color-warn:#fbbf24] [--color-good:#5ddc92] [--color-line:rgb(255_255_255/0.1)] [--color-cast:rgb(0_0_0/0.7)]">
          <Two a="Three agents." b="They don’t always agree." />
          <div className="mt-12 grid gap-4 md:grid-cols-3">
            <Agent icon={TrendingUp} tone="text-blue" who="Trend Scout" does="Which topics are about to grow."><svg viewBox="0 0 260 90" className="w-full" aria-hidden><path d="M8 74C60 70 90 62 130 52S210 28 252 12" fill="none" stroke="var(--color-blue)" strokeWidth="3" strokeLinecap="round" /><path d="M8 74C60 70 90 62 130 52S210 28 252 12V90H8Z" fill="var(--color-blue)" opacity=".14" /><circle cx="252" cy="12" r="5" fill="var(--color-blue)" /></svg></Agent>
            <Agent icon={Radar} tone="text-violet" who="Influencer Intel" does="How their next videos will do, as a range."><div className="space-y-3 py-2" aria-hidden>{people.slice(0, 3).map((r) => { const top = Math.max(...people.slice(0, 3).map((x) => x.forecast.high)); return <div key={r.creator.code} className="relative h-3 rounded-full bg-white/10"><i className="absolute h-3 rounded-full bg-violet/70" style={{ left: `${(100 * r.forecast.low) / top}%`, width: `${(100 * (r.forecast.high - r.forecast.low)) / top}%` }} /><i className="absolute -top-1 h-5 w-[3px] rounded-full bg-white" style={{ left: `${(100 * r.forecast.expected) / top}%` }} /></div> })}</div></Agent>
            <Agent icon={ShieldCheck} tone="text-warn" who="Campaign Auditor" does="Whose numbers need a second look."><div className="flex h-[74px] items-end gap-2" aria-hidden>{[26, 30, 24, 28, 32, 27, 70, 74].map((h, i) => <i key={i} className={`flex-1 rounded-t-md ${i > 5 ? 'bg-warn' : 'bg-white/20'}`} style={{ height: h }} />)}</div></Agent>
          </div>
          {odd && grows && (
            <div className="card mt-4 p-6">
              <h3 className="text-[18px] font-semibold tracking-tight">What they said about {name(odd.code)}</h3>
              <ol className="mt-4 grid gap-5 md:grid-cols-3 md:gap-8">
                {[['Trend Scout', `${topicName(file, grows.id).replace(/^./, (x) => x.toUpperCase())} looks to be growing, so back them more.`], ['Campaign Auditor', `Careful. ${odd.audit.note.replace(/^./, (x) => x.toUpperCase())}.`], ['Planner', 'In our test neither of these moved views, so neither moves money. Ask to see those numbers before you pay.']].map(([who, said]) => <li key={who}><b className="font-semibold">{who}</b><p className="mt-1 leading-relaxed text-soft">{said}</p></li>)}
              </ol>
            </div>
          )}
        </Frame>

        <Frame id="test" tone="bg-linear-to-br from-sky via-sky/40 to-lilac"><Proof /></Frame>

        <section className="scene px-2.5 pb-2.5 sm:px-4 sm:pb-4">
          <div className="grain relative grid min-h-[560px] place-items-center overflow-hidden rounded-[28px] p-5 sm:min-h-[680px] sm:rounded-[36px]">
            <Wave still />
            <div className="crystal w-full max-w-[860px] px-5 py-14 text-center sm:px-12 sm:py-20">
              <Two a="Got a quote waiting?" b="Answer it in a minute." />
              <p className="mx-auto mt-6 max-w-[40ch] text-balance text-[18px] text-soft">No sign in and no settings. Your plans stay in your browser.</p>
              <div className="mt-9"><Start big /></div>
            </div>
          </div>
        </section>
      </main>
      <footer className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-4 px-7 pb-8 pt-4 text-[14px] text-soft sm:px-10">
        <Logo />
        <p>{source(file)}</p>
        <p><a href="#tested" className="underline decoration-ink/30 underline-offset-4 hover:text-ink">How we tested</a><span className="mx-3" aria-hidden>·</span>Built by Div and Ujjwal for EnCode 2027</p>
      </footer>
    </div>
  )
}

function Agent({ icon: Icon, tone, who, does, children }: { icon: typeof Radar; tone: string; who: string; does: string; children: React.ReactNode }) {
  return (
    <article className="card flex flex-col justify-between gap-8 p-6">
      {children}
      <div><h3 className="flex items-center gap-2.5 text-[20px] font-semibold tracking-tight"><Icon size={20} className={tone} aria-hidden />{who}</h3><p className="mt-1.5 text-soft">{does}</p></div>
    </article>
  )
}

const line = (check: 'later' | 'plan', label: string) => summary.checks[check].lines.find((l) => l.label === label)!
/** What the one final test found, the bad part beside the good. */
function Proof() {
  const miss = line('later', 'Against the last ten')
  const plans = line('plan', 'Against the last ten, even prices')
  const promise = summary.checks.plan.facts.join(' ').match(/brought (\d+)% of the views they promised/)![1]
  const cells = [
    { n: `${Math.round(miss.value)}%`, t: 'smaller miss', d: 'than the average of a creator’s last ten videos, on 74,820 videos it had never seen.', tone: 'text-good' },
    { n: `${Math.round(plans.value)}%`, t: 'more real views', d: 'from whole plans, for the same money, than plans made on that average.', tone: 'text-good' },
    { n: `${promise}%`, t: 'of the promise', d: 'is what those plans really brought. We promised too much, so the app now promises less.', tone: 'text-warn' },
  ]
  return (
    <>
      <Two a="Tested on real videos." b="The misses shown too." />
      <ul className="mt-12 grid gap-4 md:grid-cols-3">
        {cells.map((c, i) => <li key={c.t} className="crystal rise p-6 sm:p-8" style={{ animationDelay: `${i * 80}ms` }}><p className={`display text-[72px] sm:text-[92px] ${c.tone}`}>{c.n}</p><p className="mt-3 text-[20px] font-semibold tracking-tight">{c.t}</p><p className="mt-1.5 max-w-[34ch] text-[15.5px] leading-relaxed text-soft">{c.d}</p></li>)}
      </ul>
      <p className="mt-6 max-w-[70ch] text-[15px] text-soft">Real YouTube videos from 2019. The plan tests used simulated prices, because the data has none. <a href="#tested" className="font-medium text-blue underline underline-offset-4">See every result, won and lost</a></p>
    </>
  )
}

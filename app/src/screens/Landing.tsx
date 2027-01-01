import { ArrowRight, Ban, Banknote, CircleSlash, Megaphone, MessageCircle, Moon, Radar, Scale, ShieldCheck, Sun, TrendingUp, TriangleAlert, UsersRound, Wallet } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { ForecastFile } from '../data/types'
import { difference, outcome } from '../plan/session'
import { EMPTY, planIn, step, understand, type State } from '../talk'
import { Logo } from '../ui/Mark'
import { Track } from '../ui/Track'
import { Wave } from '../ui/Wave'
import type { useTheme } from '../useTheme'
import { say as name } from '../words/codes'
import { rupees, views } from '../words/money'
import { clash, whyNotText } from '../words/say'
import { whyNot } from '../plan/session'
import { Ruler } from './Ruler'

const GOAL = 'We are launching a sunscreen for college students and we have ₹10 lakh.'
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
    {[38, 126, 226, 314].map((y, i) => <path key={y} d={`M0 ${y}C40 ${y} 32 176 72 176`} fill="none" stroke="currentColor" strokeWidth="2" strokeOpacity="0.45" vectorEffect="non-scaling-stroke" strokeDasharray="5 7" className="flow" style={{ animationDelay: `${i * -0.4}s`, animationDirection: out ? 'reverse' : undefined }} />)}
  </svg>
)

export function Landing({ file, theme }: { file: ForecastFile; theme: ReturnType<typeof useTheme> }) {
  // Every number below comes from the same planner as the app, on the same forecast file.
  const first = useMemo(() => step(EMPTY, GOAL, understand(GOAL, EMPTY, file), file), [file])
  const plan = planIn(outcome(first.now, file))!
  const hero = plan.rows.find((r) => r.videos === 1 && r.price > 90_000) ?? plan.rows[0]!
  return (
    <div className="relative">
      <header className="fixed inset-x-0 top-4 z-40 px-5 sm:top-6 sm:px-9">
        <div className="crystal mx-auto flex h-[60px] max-w-[1400px] items-center justify-between rounded-full pl-5 pr-2">
          <a href="#" aria-label="SIA"><Logo size={22} /></a>
          <nav aria-label="On this page" className="flex gap-1 text-[14.5px] max-md:hidden">
            {[['How it works', 'how'], ['The agents', 'agents'], ['Push back', 'push']].map(([l, id]) => <button key={id} type="button" className="rounded-full px-4 py-2 transition-colors hover:bg-ink/5" onClick={go(id!)}>{l}</button>)}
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
            <div className="relative z-10 mx-auto grid w-full max-w-[1400px] items-center gap-12 px-5 pb-14 pt-28 sm:px-10 lg:grid-cols-[1.35fr_1fr] lg:gap-10">
              <div className="rise">
                <p className="inline-flex items-center gap-2.5 rounded-full border border-rim bg-clear px-4 py-1.5 text-[13.5px]"><Scale size={15} className="text-blue" aria-hidden /> For when they say “1.2L final”</p>
                <h1 className="display mt-7 text-balance text-[46px] sm:text-[72px] lg:text-[60px] xl:text-[84px]">Know the most to pay.<br /><span className="quiet block text-balance">Before you say yes.</span></h1>
                <p className="mt-7 max-w-[46ch] text-[18px] leading-relaxed text-soft sm:text-[20px]">Say what you’re launching and your budget. SIA picks the creators, puts a limit on every price, and changes the whole plan when you push back.</p>
                <div className="mt-9 flex flex-wrap items-center gap-6">
                  <Start big />
                  <button type="button" className="border-b border-ink/30 pb-0.5 text-[16px] font-medium" onClick={go('how')}>See how it works</button>
                </div>
              </div>
              <div className="rise mx-auto w-full max-w-[500px]" style={{ animationDelay: '140ms' }}><Ruler who={name(hero.creator.code)} limit={hero.limit.shown} /></div>
            </div>
          </div>
        </section>

        <Frame id="how" tone="bg-linear-to-br from-lilac to-sky/60">
          <Two a="One messy sentence in." b="One clear plan out." />
          <div className="mt-12 grid items-center gap-5 lg:grid-cols-[1fr_72px_1.75fr_72px_1fr] lg:gap-0">
            <ul className="flex flex-col gap-3">
              {([[Megaphone, '“sunscreen for college students”'], [Wallet, '“we have ₹10 lakh”'], [Ban, '“no one who does fairness products”'], [MessageCircle, '“Creator 45 wants 1.4L”']] as const).map(([Icon, t], i) => <li key={t} className="card flex min-h-[76px] items-center gap-3.5 px-4 py-3 text-[15px] leading-snug"><Tile i={i}><Icon size={18} aria-hidden /></Tile>{t}</li>)}
            </ul>
            <Flow />
            <div className="[perspective:1400px]">
              <div className="card p-5 [transform:rotateY(-3deg)_rotateX(2deg)] sm:p-7">
                <p className="display text-balance text-[28px] sm:text-[36px]">Back {plan.rows.length} creators for {rupees(plan.spent)}.<br /><span className="quiet">Expect about {`${views(plan.views)} views.`.replaceAll(' ', '\u00a0')}</span></p>
                <ul className="mt-5 divide-y divide-line">
                  {plan.rows.slice(0, 4).map((r) => (
                    <li key={r.creator.code} className="grid grid-cols-[1fr_auto] items-center gap-x-4 py-2.5 text-[14.5px] sm:grid-cols-[88px_1fr_84px]">
                      <b className="font-semibold">{name(r.creator.code)}</b><div className="max-sm:order-3 max-sm:col-span-2"><Track price={r.price} limit={r.limit.shown} verdict={null} asked={false} /></div><b className="text-right font-semibold text-blue">{rupees(r.limit.shown)}</b>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-[13.5px] text-soft">The dot is their price. The blue mark is the most to pay. Sample numbers.</p>
              </div>
            </div>
            <Flow out />
            <ul className="flex flex-col gap-3">
              {([[UsersRound, 'Who to back', '4 to 8 people, never one big bet'], [Banknote, 'The most to pay each', 'So you can answer a quote in a minute'], [CircleSlash, 'What you gave up', 'The famous name left out, and why'], [TriangleAlert, 'What could go wrong', 'Said before you approve, not after']] as const).map(([Icon, t, d], i) => (
                <li key={t} className="card flex min-h-[76px] items-center gap-3.5 px-4 py-3"><Tile i={i + 1}><Icon size={18} aria-hidden /></Tile><p className="leading-snug"><b className="font-semibold">{t}</b><br /><span className="text-[14px] text-soft">{d}</span></p></li>
              ))}
            </ul>
          </div>
        </Frame>

        <Frame id="agents" tone="bg-[#0b1220] text-white [--color-ink:#f2f6ff] [--color-soft:#a9b6cf] [--color-quiet:rgb(200_220_255/0.5)] [--color-rim:rgb(255_255_255/0.12)] [--color-pane:rgb(36_48_74/0.9)] [--color-pane2:rgb(20_28_46/0.9)] [--color-blue:#8ab4ff] [--color-violet:#b9aefc] [--color-warn:#fbbf24] [--color-good:#5ddc92] [--color-line:rgb(255_255_255/0.1)] [--color-cast:rgb(0_0_0/0.7)]">
          <Two a="Three agents." b="They don’t always agree." />
          <div className="mt-12 grid gap-4 md:grid-cols-3">
            <Agent icon={TrendingUp} tone="text-blue" who="Trend Scout" does="Which topics are about to grow."><svg viewBox="0 0 260 90" className="w-full" aria-hidden><path d="M8 74C60 70 90 62 130 52S210 28 252 12" fill="none" stroke="var(--color-blue)" strokeWidth="3" strokeLinecap="round" /><path d="M8 74C60 70 90 62 130 52S210 28 252 12V90H8Z" fill="var(--color-blue)" opacity=".14" /><circle cx="252" cy="12" r="5" fill="var(--color-blue)" /></svg></Agent>
            <Agent icon={Radar} tone="text-violet" who="Influencer Intel" does="How their next videos will do, as a range."><div className="space-y-3 py-2" aria-hidden>{plan.rows.slice(0, 3).map((r) => { const top = Math.max(...plan.rows.slice(0, 3).map((x) => x.forecast.high)); return <div key={r.creator.code} className="relative h-3 rounded-full bg-white/10"><i className="absolute h-3 rounded-full bg-violet/70" style={{ left: `${(100 * r.forecast.low) / top}%`, width: `${(100 * (r.forecast.high - r.forecast.low)) / top}%` }} /><i className="absolute -top-1 h-5 w-[3px] rounded-full bg-white" style={{ left: `${(100 * r.forecast.expected) / top}%` }} /></div> })}</div></Agent>
            <Agent icon={ShieldCheck} tone="text-warn" who="Campaign Auditor" does="Whose numbers need a second look."><div className="flex h-[74px] items-end gap-2" aria-hidden>{[26, 30, 24, 28, 32, 27, 70, 74].map((h, i) => <i key={i} className={`flex-1 rounded-t-md ${i > 5 ? 'bg-warn' : 'bg-white/20'}`} style={{ height: h }} />)}</div></Agent>
          </div>
          {plan.clash && (
            <div className="card mt-4 p-6">
            <h3 className="text-[18px] font-semibold tracking-tight">What they said about {name(plan.clash.creator.code)}</h3>
            <ol className="mt-4 grid gap-5 md:grid-cols-3 md:gap-8">
              {clash(plan.clash).map((x) => <li key={x.who}><b className="font-semibold">{x.who}</b><p className="mt-1 leading-relaxed text-soft">{x.said}</p></li>)}
            </ol>
            </div>
          )}
        </Frame>

        <Frame id="push" tone="bg-linear-to-br from-sky via-sky/40 to-lilac"><Push file={file} first={first} /></Frame>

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
        <p>{file.mode === 'sample' ? 'Sample forecasts with invented creators. Not real results.' : 'Real YouTube posts, names hidden. Prices simulated.'}</p>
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

/** The real planner, answering real pushback. */
function Push({ file, first }: { file: ForecastFile; first: State }) {
  const plan = planIn(outcome(first.now, file))!
  const out = useMemo(() => file.creators.filter((c) => !plan.rows.some((r) => r.creator.code === c.code) && whyNot(c.code, first.now, file, plan)?.hers).sort((a, b) => b.followers - a.followers)[0], [file, first, plan])
  const one = plan.rows.find((r) => r.videos === 1 && r.price > 90_000) ?? plan.rows[0]!
  const says = ['Cut the budget to ₹6,00,000', ...(out ? [`Why not ${name(out.code)}?`] : []), `${name(one.creator.code)} wants ${(one.limit.shown + 20_000) / 1e5}L for 1 video`, 'What is the riskiest part?']
  const [at, set] = useState(0)
  const now = useMemo(() => step(first, says[at]!, understand(says[at]!, first, file), file), [at, file, first])
  const p = planIn(outcome(now.now, file))!
  const moved = difference(plan, p)
  const chips = [...p.rows.map((r) => r.creator.code), ...moved.left]
  const w = now.why ? whyNot(now.why, now.now, file, p) : null
  return (
    <div className="grid items-start gap-10 lg:grid-cols-[1fr_1.15fr] lg:gap-16">
      <div>
        <Two a="Push back." b="The plan moves." />
        <p className="mt-6 max-w-[42ch] text-[18px] leading-relaxed text-soft">Say it the way you’d say it to a colleague. Press one, the planner answers live.</p>
        <div className="mt-7 flex flex-wrap gap-2.5">{says.map((s, i) => <button key={s} type="button" aria-pressed={i === at} className={i === at ? 'btn-primary' : 'btn-glass'} onClick={() => set(i)}>{s}</button>)}</div>
      </div>
      <div className="crystal p-6 sm:p-8" role="status">
        <p className="ml-auto w-fit rounded-2xl bg-ink/[0.07] px-4 py-2 text-[15px]">{says[at]}</p>
        <p key={at} className="arrive mt-4 text-[17px] leading-relaxed">{w ? whyNotText(w, file, now.now) : now.turns.at(-1)!.us}</p>
        <ul className="mt-6 flex flex-wrap gap-2" aria-label="The plan now">
          {chips.map((c, i) => {
            const gone = moved.left.includes(c)
            const isNew = moved.joined.includes(c)
            return (
              <li key={`${at}${c}`} className={`rise flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-[14px] ${gone ? 'border-line bg-transparent text-soft line-through' : isNew ? 'border-good/40 bg-good/10 font-medium text-good' : 'border-rim bg-surface shadow-sm'}`} style={{ animationDelay: `${i * 45}ms` }}>
                {name(c)}{(gone || isNew) && <span className="text-[12px] no-underline">{gone ? 'out' : 'in'}</span>}
              </li>
            )
          })}
        </ul>
        <div className="mt-6 flex flex-wrap gap-x-10 gap-y-3 border-t border-line pt-5">
          {[['Creators', String(p.rows.length)], ['Spend', rupees(p.spent)], ['Likely views', views(p.views)]].map(([l, v]) => <p key={l} className="text-[13.5px] text-soft">{l}<b key={v} className="display roll !block text-[34px] text-ink">{v}</b></p>)}
        </div>
      </div>
    </div>
  )
}

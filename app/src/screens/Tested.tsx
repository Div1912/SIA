import { ArrowLeft, Check, Clock3, Moon, Sun } from 'lucide-react'
import summary from '../../../results/summary.json'
import { Logo } from '../ui/Mark'
import { Wave } from '../ui/Wave'
import type { useTheme } from '../useTheme'

/** One measured line: how far we beat (or lost to) something, with its 95% interval. Filled only by the test script. */
interface Line { label: string; value: number; low: number; high: number; unit: string }
interface Result { /** Of 100 real results: under, inside and over the range. */ split?: number[]; say: string; won: boolean; facts?: string[]; lines: Line[] }

const CHECKS = [
  { id: 'later', title: 'Can it guess the next videos?', how: 'Learn from older posts, then guess newer ones it has never seen. Beside it: the average of each creator’s last five and last ten videos.' },
  { id: 'range', title: 'Is the range honest?', how: 'We give a low and a high for every video. About eight in ten real results should land between them.' },
  { id: 'plan', title: 'Do the picks win?', how: 'The same budget and the same prices on five past Mondays. Our plan against the most followed people, and against the best recent averages.' },
  { id: 'agents', title: 'Does every agent earn its place?', how: 'Take one agent away at a time and plan again. An agent that does not help moves no money.' },
]
const TIME = [
  { label: 'Learn', when: 'January 2017 to 9 June 2019', wide: 66, tone: 'bg-blue' },
  { label: 'Settle', when: '10 June to 4 August', wide: 17, tone: 'bg-violet' },
  { label: 'Test', when: '5 August to 29 September', wide: 17, tone: 'bg-good' },
]

export function Tested({ theme }: { theme: ReturnType<typeof useTheme> }) {
  const results = summary.checks as Record<string, Result | undefined>
  const waiting = Object.keys(results).length === 0
  return (
    <div className="relative min-h-dvh">
      <Wave />
      <header className="relative z-10 mx-auto flex h-16 max-w-[1040px] items-center justify-between px-4 sm:px-6">
        <a href="#" aria-label="SIA home page"><Logo /></a>
        <div className="flex items-center gap-2">
          <button type="button" className="btn-icon" aria-label={theme.dark ? 'Use light colours' : 'Use dark colours'} onClick={theme.flip}>{theme.dark ? <Sun size={17} /> : <Moon size={17} />}</button>
          <a href="#app" className="btn-glass"><ArrowLeft size={16} /> Back to the plan</a>
        </div>
      </header>
      <main className="relative z-10 mx-auto max-w-[1040px] px-4 pb-20 pt-8 sm:px-6 sm:pt-14">
        <h1 className="display text-[42px] sm:text-[68px]"><span className="block text-balance">{waiting ? 'How we test.' : 'How we tested.'}</span><span className="quiet block text-balance">{waiting ? 'Wins and losses, both shown.' : 'Wins and losses.'}</span></h1>
        <p className="mt-5 max-w-[56ch] text-[17px] leading-relaxed text-soft">{waiting ? 'We go back to 5 August 2019, hide everything after it, and plan as if it were today. Then we look at what really happened.' : 'We went back to 5 August 2019, hid everything after it, and planned as if it were today. Then we looked at what really happened.'}</p>

        <section aria-label="The dates" className="card mt-10 p-5 sm:p-7">
          <div className="flex gap-1.5" aria-hidden>{TIME.map((t) => <i key={t.label} style={{ flexGrow: t.wide }} className={`h-3 basis-6 rounded-full ${t.tone}`} />)}</div>
          <ul className="mt-4 flex flex-wrap gap-x-9 gap-y-2 text-[14.5px]">{TIME.map((t) => <li key={t.label} className="flex items-center gap-2.5"><i className={`size-2.5 rounded-full ${t.tone}`} aria-hidden /><span><b className="font-semibold">{t.label}</b> <span className="text-soft">{t.when}</span></span></li>)}</ul>
          <p className="mt-4 border-t border-line pt-4 text-[14.5px] text-soft">The dates and the measures were written down before any training. The final test is opened once.</p>
          {waiting && <p className="mt-3 flex items-center gap-2.5 text-[14.5px] font-medium"><Clock3 size={16} aria-hidden /> Results are not in yet. They will show here, good or bad.</p>}
        </section>

        <div className="mt-3 grid gap-3 md:grid-cols-2">
          {CHECKS.map((c, i) => {
            const r = results[c.id]
            return (
              <section key={c.id} aria-label={c.title} className="card rise flex flex-col p-5 sm:p-7" style={{ animationDelay: `${i * 70}ms` }}>
                <h2 className="display text-[27px]">{c.title}</h2>
                <p className="mt-3 text-[14.5px] leading-relaxed text-soft">{c.how}</p>
                {r ? (
                  <div className="mt-5 border-t border-line pt-4">
                    <p className="flex gap-2.5 font-semibold"><Check size={18} className={`mt-0.5 shrink-0 ${r.won ? 'text-good' : 'text-soft'}`} aria-hidden />{r.say}</p>
                    {r.split && <Split of={r.split} />}
                    {r.lines.length > 0 && <ul className="mt-4 space-y-4">{r.lines.map((l) => <Interval key={l.label} l={l} />)}</ul>}
                    {r.facts && <ul className="mt-4 space-y-2 text-[14px] leading-relaxed text-soft">{r.facts.map((f) => <li key={f}>{f}</li>)}</ul>}
                  </div>
                ) : null}
              </section>
            )
          })}
        </div>

        <section aria-label="What this cannot tell you" className="card mt-3 p-5 sm:p-7">
          <h2 className="display text-[27px]">What this cannot tell you</h2>
          <ul className="mt-4 grid gap-x-[70px] gap-y-3 text-[14.5px] leading-relaxed text-soft sm:grid-cols-2">
            <li>The posts are from 2019 and earlier, in English, from channels with over 10,000 followers.</li>
            <li>These plan tests used simulated prices, because the data has none. In the app every price is one you type.</li>
            <li>Views are not sales. The data has no age, city or gender.</li>
            <li>The videos in the test were not ads. A paid video may do worse.</li>
          </ul>
          <p className="mt-5 border-t border-line pt-4 text-[13.5px] text-soft">Data: YouNiverse by Ribeiro and West, CC BY 4.0. Creator names are hidden on purpose.</p>
        </section>
      </main>
    </div>
  )
}

/** Of 100 real results, how many landed inside the range. */
function Split({ of: [under = 0, inside = 0, over = 0] }: { of: number[] }) {
  return (
    <div role="img" aria-label={`${under} under, ${inside} inside, ${over} over`} className="mt-5">
      <div className="grid grid-cols-20 gap-1" aria-hidden>{Array.from({ length: 100 }, (_, i) => <i key={i} className={`aspect-square rounded-full ${i < under ? 'bg-warn' : i < under + inside ? 'bg-blue/45' : 'bg-good'}`} />)}</div>
      <p className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-soft">{([['bg-warn', `${under} under`], ['bg-blue/45', `${inside} inside`], ['bg-good', `${over} over`]] as const).map(([k, l]) => <span key={l} className="flex items-center gap-2"><i className={`size-2.5 rounded-full ${k}`} aria-hidden />{l}</span>)}</p>
    </div>
  )
}

/** A dot for the result, a bar for its interval, a line at zero. */
function Interval({ l }: { l: Line }) {
  const reach = Math.max(Math.abs(l.low), Math.abs(l.high), 1e-9) * 1.1
  const at = (x: number) => `${50 + (50 * x) / reach}%`
  const sure = l.low > 0 || l.high < 0
  return (
    <li>
      <p className="flex justify-between gap-4 text-[14px]"><span>{l.label}</span><b className="font-semibold">{l.value > 0 ? '+' : ''}{l.value}{l.unit}</b></p>
      <span role="img" aria-label={`Between ${l.low}${l.unit} and ${l.high}${l.unit}`} className="relative mt-2 block h-3">
        <i className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-ink/[0.07]" /><i className="absolute left-1/2 top-0 h-3 w-px bg-ink/40" />
        <i className={`absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full ${sure ? (l.value > 0 ? 'bg-good/50' : 'bg-warn/50') : 'bg-ink/25'}`} style={{ left: at(l.low), width: `${(50 * (l.high - l.low)) / reach}%` }} />
        <i className={`absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface ${sure ? (l.value > 0 ? 'bg-good' : 'bg-warn') : 'bg-ink'}`} style={{ left: at(l.value) }} />
      </span>
    </li>
  )
}

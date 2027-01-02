import { useMemo, useState, type KeyboardEvent } from 'react'
import { source } from '../data/load'
import type { Creator, ForecastFile } from '../data/types'
import { forecastFor, shortlist } from '../plan/session'
import type { Talk } from '../useTalk'
import { say as name } from '../words/codes'
import { rupees, views } from '../words/money'
import { priceOf } from '../words/read'
import { kinds } from '../words/say'

/** Before the plan: who fits best, and one empty box each for what they ask. Nothing is filled in by us. */
export function Prices({ talk, file }: { talk: Talk; file: ForecastFile }) {
  const { goal, budget } = talk.choices
  // The list is fixed while prices are typed, so nobody moves under the cursor.
  const ask = useMemo(() => shortlist({ ...talk.choices, prices: {} }, file), [goal, budget, talk.choices.removed, talk.choices.small, talk.choices.big, file]) // eslint-disable-line
  const more = useMemo(() => shortlist(talk.choices, file).filter((c) => !ask.includes(c)), [talk.choices, ask, file])
  const list = [...ask, ...more]
  const top = Math.max(...list.map((c) => forecastFor(c, goal!, file)!.high))
  return (
    <main className="mx-auto max-w-[900px] px-4 pb-10 pt-5 sm:px-6 sm:pt-7">
      <p className="mb-3 flex items-center gap-2 text-[13px] text-soft"><i className={`size-2 shrink-0 rounded-full ${file.mode === 'sample' ? 'bg-warn' : 'bg-blue'}`} aria-hidden />{source(file)}</p>
      <h1 tabIndex={-1} className="display text-[34px] sm:text-[52px]"><span className="roll !block text-balance">{list.length} fit this launch best.</span><span className="quiet roll !block text-balance" style={{ animationDelay: '90ms' }}>What does each one ask?</span></h1>
      <p className="mt-2.5 max-w-[62ch] text-[15.5px] text-soft">Ask them, then type the price of one video. SIA never guesses a price. Leave a box empty and that one stays out of the plan. Your budget is {rupees(budget!)}.</p>
      <ul className="mt-6 space-y-2.5">{list.map((c, i) => <Ask key={c.code} c={c} i={i} top={top} talk={talk} file={file} />)}</ul>
    </main>
  )
}

function Ask({ c, i, top, talk, file }: { c: Creator; i: number; top: number; talk: Talk; file: ForecastFile }) {
  const f = forecastFor(c, talk.choices.goal!, file)!
  const price = talk.choices.prices[c.code]
  const [text, setText] = useState<string | null>(null)
  const [bad, setBad] = useState(false)
  const keep = () => {
    if (text === null) return
    const p = priceOf(text)
    setBad(!!text.trim() && !p)
    if (p || !text.trim()) {
      talk.setPrice(c.code, p)
      setText(null)
    }
  }
  const key = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return
    e.preventDefault()
    const all = [...document.querySelectorAll<HTMLInputElement>('input[data-price]')]
    const next = all[all.indexOf(e.currentTarget) + 1]
    if (next) next.focus()
    else e.currentTarget.blur()
  }
  const at = (n: number) => `${(100 * Math.sqrt(n)) / Math.sqrt(top)}%`
  return (
    <li className={`card rise grid items-center gap-x-7 gap-y-2.5 px-4 py-3 transition-shadow sm:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)_190px] sm:px-5 ${price ? 'border-blue/30' : ''}`} style={{ animationDelay: `${i * 45}ms` }}>
      <div className="max-sm:flex max-sm:items-baseline max-sm:justify-between">
        <h2 className="text-[17px] font-semibold leading-6 tracking-tight">{name(c.code)}{c.rising.is && c.rising.proven && <span className="ml-2 rounded-full bg-good/10 px-2 text-[12.5px] font-medium tracking-normal text-good">Rising</span>}</h2>
        <p className="text-[13px] leading-5 text-soft">{views(c.followers)} followers</p>
      </div>
      <div>
        <p className="flex justify-between gap-3 text-[13px] leading-5 text-soft"><span>One {kinds(f.kind, 1)}</span><b className="whitespace-nowrap text-[14.5px] font-medium text-ink">{views(f.low)} to {views(f.high)} views</b></p>
        <span className="relative mt-1.5 block h-1.5 rounded-full bg-ink/[0.07]" aria-hidden><i className="absolute h-1.5 rounded-full bg-blue/40" style={{ left: at(f.low), width: `calc(${at(f.high)} - ${at(f.low)})` }} /><i className="absolute -top-1 h-3.5 w-[3px] -translate-x-1/2 rounded-full bg-blue" style={{ left: at(f.expected) }} /></span>
        {c.audit.state === 'check' && <p className="mt-1.5 text-[13px] leading-snug text-warn">Ask before you pay: {c.audit.note}.</p>}
      </div>
      <div>
        <div className={`flex items-center rounded-2xl border bg-surface pl-3.5 transition-shadow focus-within:ring-2 focus-within:ring-blue/50 ${bad ? 'border-warn' : price ? 'border-blue/40' : 'border-edge'}`}>
          <span className="text-[17px] text-soft" aria-hidden>₹</span>
          <input data-price inputMode="text" autoComplete="off" aria-label={`What ${name(c.code)} asks for one video`} aria-invalid={bad} aria-describedby={bad ? `b-${c.code}` : undefined} placeholder="they ask"
            value={text ?? (price ? rupees(price).slice(1) : '')} onChange={(e) => { setText(e.target.value.replace(/^\s*₹/, '')); setBad(false) }} onBlur={keep} onKeyDown={key}
            className="h-11 w-full min-w-0 bg-transparent px-2 text-[17px] font-medium outline-none! placeholder:font-normal placeholder:text-soft" />
        </div>
        {bad && <p id={`b-${c.code}`} role="alert" className="mt-1 text-[13px] text-warn">Write it like 1.2L or 1,20,000.</p>}
      </div>
    </li>
  )
}

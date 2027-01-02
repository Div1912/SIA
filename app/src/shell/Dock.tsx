import { ArrowUp, ChevronDown, ChevronUp } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { ForecastFile } from '../data/types'
import { shortlist, type Plan } from '../plan/session'
import { RULES } from '../plan/solve'
import type { Turn } from '../talk'
import type { Talk } from '../useTalk'
import type { Action } from '../words/read'

/** The ask box, always at the foot of the page, with the last answer above it. */
export function Dock({ talk, plan }: { talk: Talk; plan: Plan }) {
  const { choices, turns } = talk
  const [all, setAll] = useState(false)
  const last = turns.at(-1)
  const q = choices.asked
  const answers: [string, Action[]][] =
    q?.about === 'yes' ? [['Yes', q.then], ['No', [{ do: 'no' }]]]
    : q?.about === 'videos' ? [['One video', [{ do: 'set_quote', code: q.code, total: q.total, videos: 1 }]], [`All ${q.plan}`, [{ do: 'set_quote', code: q.code, total: q.total, videos: q.plan }]]]
    : q?.about === 'lakh' ? [['Yes, lakh', [{ do: 'set_quote', code: q.code, total: Math.round(q.number * 1e5), videos: null }]]]
    : []
  const hint = choices.approved ? 'Say undo to change it' : plan.budget > 600_000 ? 'Cut the budget to ₹6,00,000' : 'Drop the most expensive one'
  return (
    <div className="no-print glass shrink-0 border-t border-line px-3 pb-3 pt-3 sm:px-6">
      <div className="mx-auto max-w-[852px]">
        {last && (
          <div className="relative mb-2.5">
            {all && turns.length > 1 && <div className="mb-2 max-h-[24dvh] space-y-3 overflow-y-auto pr-1">{turns.slice(0, -1).map((t, i) => <Said key={i} t={t} />)}</div>}
            {turns.length > 1 && !talk.waiting && <button type="button" className="btn-ghost -ml-3 min-h-8! py-0! text-[13px] sm:absolute sm:left-0 sm:z-10" style={all || talk.question ? { position: 'static' } : undefined} aria-expanded={all} onClick={() => setAll(!all)}>{all ? <ChevronDown size={14} /> : <ChevronUp size={14} />}{all ? 'Hide earlier messages' : 'Earlier messages'}</button>}
            {talk.waiting ? <Waiting said={talk.waiting} /> : (
              <div role="status" key={turns.length} className="arrive max-h-[26dvh] overflow-y-auto">
                <Said quiet={turns.length === 1} hidden={!!talk.question} t={talk.nothingToAsk ? { ...last, us: `${last.us} I have no question for you, because no answer I could ask for would change it.` } : last} />
              </div>
            )}
            {!talk.waiting && <OneQuestion talk={talk} className="mt-3 max-sm:hidden" />}
            {answers.length > 0 && !choices.approved && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {answers.map(([label, a]) => <button key={label} type="button" className="btn-glass" onClick={() => talk.press(label, a)}>{label}</button>)}
              </div>
            )}
          </div>
        )}
        <Box hint={hint} focus={false} onSend={(t) => { setAll(false); talk.send(t) }} />
      </div>
    </div>
  )
}

/** While prices are being typed: how many are in, several at once in one box, and the button that makes the plan. */
export function PriceDock({ talk, file }: { talk: Talk; file: ForecastFile }) {
  const ask = shortlist(talk.choices, file)
  const have = ask.filter((c) => talk.choices.prices[c.code]).length
  const need = Math.max(0, RULES.min - have)
  const last = talk.turns.at(-1)
  return (
    <div className="no-print glass shrink-0 border-t border-line px-3 pb-3 pt-3 sm:px-6">
      <div className="mx-auto max-w-[852px]">
        {talk.turns.length > 1 && last && <p role="status" key={talk.turns.length} className="arrive mb-2.5 max-w-[72ch] leading-relaxed">{last.us}</p>}
        <div className="mb-3 flex items-center justify-between gap-4">
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-medium" aria-live="polite">{have} of {ask.length} prices in<span className="font-normal text-soft">{need ? `, ${need} more for a plan` : have < ask.length ? `, the other ${ask.length - have} stay out` : ''}</span></p>
            <span className="mt-2 flex max-w-[420px] gap-1" aria-hidden>{ask.map((c, i) => <i key={c.code} className={`h-1.5 flex-1 rounded-full transition-colors duration-300 ${i < have ? 'bg-blue' : 'bg-ink/10'}`} />)}</span>
          </div>
          <button type="button" className="btn-primary shrink-0 disabled:opacity-40" disabled={need > 0} onClick={() => talk.press('Make the plan', [{ do: 'make_plan' }])}>Make the plan</button>
        </div>
        <Box hint="Or paste them all: 39 1.2L, 47 90k" focus={false} onSend={talk.send} />
      </div>
    </div>
  )
}

const Cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
/** The one question. Under the headline on a phone, above the ask box on a computer. */
export function OneQuestion({ talk, className }: { talk: Talk; className: string }) {
  const q = talk.question
  if (!q) return null
  return (
    <section aria-label="One question" className={`arrive flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-2xl border border-violet/20 bg-violet/[0.07] px-4 py-3 ${className}`}>
      <p className="min-w-0 flex-1 basis-72 text-[15px] leading-snug sm:basis-[440px]"><b className="font-semibold">{q.ask}</b><span className="mt-0.5 block text-[13px] text-soft">{q.change.replace(/^No, (.)/, (_, c: string) => c.toUpperCase())}: {q.effect.charAt(0).toLowerCase() + q.effect.slice(1)}</span></p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-glass" onClick={() => talk.press(Cap(q.keep), [{ do: 'no' }])}>{Cap(q.keep)}</button>
        <button type="button" className="btn-glass" onClick={() => talk.press(q.change, q.then)}>{q.change}</button>
      </div>
    </section>
  )
}

/** Shown only while the language model is really reading. */
export const Waiting = ({ said }: { said: string }) => (
  <div role="status" className="arrive space-y-2">
    <p className="ml-auto w-fit max-w-[85%] truncate rounded-2xl bg-ink/[0.07] px-3.5 py-1.5 text-[14px]">{said}</p>
    <p className="flex items-center gap-2.5 text-soft"><span className="dots flex gap-1" aria-hidden><i /><i /><i /></span>Reading that</p>
  </div>
)

const PILL: Record<string, string> = { 'Pay it': 'bg-good/10 text-good', Bargain: 'bg-warn/10 text-warn', 'Leave it': 'bg-ink/10 text-ink' }
/** hidden: the first plan speaks for itself when a question follows it on a computer. */
export const Said = ({ t, quiet, hidden }: { t: Turn; quiet?: boolean; hidden?: boolean }) => {
  const verdict = /^(Pay it|Bargain|Leave it)\. /.exec(t.us)?.[1]
  return (
  <div className={`space-y-1.5 ${hidden ? 'sm:sr-only' : ''}`}>
    <p className={`ml-auto w-fit max-w-[85%] truncate max-sm:sr-only rounded-2xl bg-ink/[0.07] px-3.5 py-1.5 text-[14px]${quiet ? ' sr-only' : ''}`}><span className="sr-only">You said: </span>{t.you}</p>
    <p className="max-w-[72ch] leading-relaxed">{verdict && <b className={`mr-2 inline-block rounded-full px-3 text-[14px] font-semibold ${PILL[verdict]}`}>{verdict.replace(' it', '')}</b>}{verdict ? t.us.slice(verdict.length + 2) : t.us}</p>
  </div>
  )
}

/** The pill box, with the light running round it. Enter sends, Shift and Enter makes a new line. */
export function Box({ hint, onSend, focus, big }: { hint: string; onSend: (t: string) => void; focus: boolean; big?: boolean }) {
  const [text, setText] = useState('')
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    if (focus && matchMedia('(pointer: fine)').matches) ref.current?.focus({ preventScroll: true })
  }, [focus])
  const send = () => {
    const t = text.trim()
    if (!t) return ref.current?.focus()
    setText('')
    onSend(t)
  }
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      send()
    }
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); send() }} className="beam relative flex items-end rounded-[28px] border border-line bg-surface shadow-sm focus-within:shadow-md focus-within:ring-2 focus-within:ring-blue/50">
      <label className="sr-only" htmlFor="box">Say it in your own words</label>
      <textarea
        id="box" ref={ref} rows={big ? 2 : 1} value={text} placeholder={hint} maxLength={1200} onChange={(e) => setText(e.target.value)} onKeyDown={key}
        className={`field-sizing-content block max-h-48 w-full min-w-0 resize-none bg-transparent outline-none! placeholder:text-soft ${big ? 'min-h-[104px] px-6 pt-5 text-[18px] leading-7' : 'min-h-[54px] py-[15px] pl-5 text-[16px] leading-6'}`}
      />
      <button type="submit" aria-label="Send" className="m-[5px] flex size-11 shrink-0 items-center justify-center rounded-full bg-main text-onmain transition-transform hover:scale-105"><ArrowUp size={19} /></button>
    </form>
  )
}

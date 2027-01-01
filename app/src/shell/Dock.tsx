import { ArrowUp, ChevronDown, ChevronUp } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { Plan } from '../plan/session'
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
          <div className="mb-2.5">
            {all && turns.length > 1 && <div className="mb-2 max-h-[38dvh] space-y-3 overflow-y-auto pr-1">{turns.slice(0, -1).map((t, i) => <Said key={i} t={t} />)}</div>}
            <div role="status" key={turns.length} className="arrive max-h-[26dvh] overflow-y-auto"><Said quiet={turns.length === 1} t={last} /></div>
            {(answers.length > 0 || turns.length > 1) && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {!choices.approved && answers.map(([label, a]) => <button key={label} type="button" className="btn-glass" onClick={() => talk.press(label, a)}>{label}</button>)}
                {turns.length > 1 && <button type="button" className="btn-ghost -ml-3 text-[13px]" aria-expanded={all} onClick={() => setAll(!all)}>{all ? <ChevronDown size={14} /> : <ChevronUp size={14} />}{all ? 'Hide earlier messages' : 'Earlier messages'}</button>}
              </div>
            )}
          </div>
        )}
        <Box hint={hint} focus={false} onSend={(t) => { setAll(false); talk.send(t) }} />
        <p className="mt-2 text-center font-note text-[11.5px] text-soft max-sm:hidden">Enter to send · Shift + Enter for a new line</p>
      </div>
    </div>
  )
}

export const Said = ({ t, quiet }: { t: Turn; quiet?: boolean }) => (
  <div className="space-y-1.5">
    <p className={`ml-auto w-fit max-w-[85%] truncate max-sm:sr-only rounded-2xl bg-ink/[0.07] px-3.5 py-1.5 text-[14px]${quiet ? ' sr-only' : ''}`}><span className="sr-only">You said: </span>{t.you}</p>
    <p className="max-w-[68ch] leading-relaxed">{t.us}</p>
  </div>
)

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

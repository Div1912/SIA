import { useRef, useState } from 'react'
import type { Creator, Forecast } from '../data/types'
import { roundDown, verdict } from '../plan/limits'
import { say as name } from '../words/codes'
import { rupees, views } from '../words/money'
import { priceOf } from '../words/read'
import { kinds } from '../words/say'

const WORD = { pay: 'Pay', bargain: 'Bargain', leave: 'Leave' }
const TONE = { pay: 'bg-good text-page', bargain: 'bg-warn text-page', leave: 'bg-ink text-page' }

/** The hero: two creators, two empty price boxes. What you type for one sets the most to pay the other. */
export function Quotes({ two, tag }: { two: { creator: Creator; forecast: Forecast }[]; tag: string }) {
  const [text, setText] = useState(['', ''])
  const box = useRef<HTMLDivElement>(null)
  const tilt = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse' || !box.current) return
    const r = box.current.getBoundingClientRect()
    box.current.style.setProperty('--rx', `${(0.5 - (e.clientY - r.top) / r.height) * 5}deg`)
    box.current.style.setProperty('--ry', `${((e.clientX - r.left) / r.width - 0.5) * 6 - 4}deg`)
  }
  const [a, b] = two as [(typeof two)[0], (typeof two)[0]]
  const [pa, pb] = text.map(priceOf) as [number | null, number | null]
  const most = pb ? roundDown((pb * a.forecast.expectedNoTrend) / Math.max(1, b.forecast.expectedNoTrend)) : null
  const v = pa && most !== null ? verdict(pa, most) : null
  const top = Math.sqrt(Math.max(a.forecast.high, b.forecast.high))
  const at = (n: number) => `${(100 * Math.sqrt(n)) / top}%`
  return (
    <div className="[perspective:1300px]" onPointerMove={tilt} onPointerLeave={() => box.current?.removeAttribute('style')}>
      <div ref={box} className="relative transition-transform duration-500 ease-out [transform-style:preserve-3d] [transform:rotateX(var(--rx,2deg))_rotateY(var(--ry,-6deg))]">
        <div className="absolute -inset-6 rounded-[60px] bg-linear-to-br from-blue/30 via-violet/25 to-sky blur-3xl [transform:translateZ(-60px)]" aria-hidden />
        <div className="crystal p-5 sm:p-7">
          <div className="flex items-baseline justify-between gap-3"><h2 className="text-[17px] font-semibold tracking-tight">Two quotes on your desk. Type them.</h2>{tag && <span className="tag">{tag}</span>}</div>
          {[a, b].map((x, i) => (
            <div key={x.creator.code} className="mt-4 rounded-3xl bg-surface/80 p-4 shadow-sm">
              <div className="flex items-center justify-between gap-4">
                <p className="min-w-0 text-[16px] font-semibold leading-tight">{name(x.creator.code)}<span className="mt-0.5 block text-[13px] font-normal text-soft">one {kinds(x.forecast.kind, 1)}</span></p>
                <label className={`flex items-center rounded-2xl border bg-page pl-3 focus-within:ring-2 focus-within:ring-blue/50 ${text[i] ? 'border-blue/40' : 'border-edge'}`}>
                  <span className="sr-only">What {name(x.creator.code)} asks for one video</span><span className="text-[18px] text-soft" aria-hidden>₹</span>
                  <input autoComplete="off" value={text[i]} placeholder="they ask" onChange={(e) => setText(text.map((t, j) => (j === i ? e.target.value.replace(/^\s*₹/, '') : t)))} onBlur={() => setText(text.map((t) => (priceOf(t) ? rupees(priceOf(t)!).slice(1) : t)))} className="h-12 w-[104px] bg-transparent px-2 text-[19px] font-medium outline-none! placeholder:text-[16px] placeholder:font-normal placeholder:text-soft sm:w-[138px]" />
                </label>
              </div>
              <p className="mt-3 flex justify-between text-[13px] text-soft"><span>Likely views</span><b className="font-medium text-ink">{views(x.forecast.low)} to {views(x.forecast.high)}</b></p>
              <span className="relative mt-1.5 block h-1.5 rounded-full bg-ink/[0.07]" aria-hidden><i className="absolute h-1.5 rounded-full bg-blue/40" style={{ left: at(x.forecast.low), width: `calc(${at(x.forecast.high)} - ${at(x.forecast.low)})` }} /><i className="absolute -top-1 h-3.5 w-[3px] -translate-x-1/2 rounded-full bg-blue" style={{ left: at(x.forecast.expected) }} /></span>
            </div>
          ))}
          <div className="mt-5 flex min-h-[84px] items-end justify-between gap-4" role="status">
            <div><p className="text-[14px] text-soft">Pay {name(a.creator.code)} up to</p><p key={most ?? 'none'} className={`display roll !block text-[46px] sm:text-[58px] ${most ? 'text-blue' : 'quiet'}`}>{most ? rupees(most) : '₹ ?'}</p></div>
            {v && <span key={v} className={`roll mb-1 min-w-[104px] rounded-full px-5 py-2 text-center text-[17px] font-semibold ${TONE[v]}`}>{WORD[v]}</span>}
          </div>
          <p className="mt-2 text-[13.5px] leading-snug text-soft">{most ? `Past that, ${name(b.creator.code)} gives you more views for the same money.` : `Type what ${name(b.creator.code)} asks. That sets the most ${name(a.creator.code)} is worth to you.`}</p>
        </div>
      </div>
    </div>
  )
}

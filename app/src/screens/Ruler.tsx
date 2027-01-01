import { useEffect, useRef, useState } from 'react'
import { verdict } from '../plan/limits'
import { rupees } from '../words/money'

const FROM = 60_000
const TO = 260_000
const STEP = 5_000
const GAP = 13
const WORD = { pay: 'Pay', bargain: 'Bargain', leave: 'Leave' }
const TONE = { pay: 'bg-good text-page', bargain: 'bg-warn text-page', leave: 'bg-ink text-page' }

/** The hero: a price slip you can drag. The scale slides under a fixed needle and the answer turns at the limit. */
export function Ruler({ who, limit }: { who: string; limit: number }) {
  const [price, setPrice] = useState(120_000)
  const box = useRef<HTMLDivElement>(null)
  const held = useRef(false)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    // Shows itself once: up past the limit, then back to it. Any touch stops it.
    const stops: [number, number][] = [[900, 145_000], [2300, 215_000], [3900, limit]]
    const timers = stops.map(([t, p]) => setTimeout(() => held.current || setPrice(p), t))
    return () => timers.forEach(clearTimeout)
  }, [limit])
  const tilt = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse' || !box.current) return
    const r = box.current.getBoundingClientRect()
    box.current.style.setProperty('--rx', `${(0.5 - (e.clientY - r.top) / r.height) * 7}deg`)
    box.current.style.setProperty('--ry', `${((e.clientX - r.left) / r.width - 0.5) * 9 - 6}deg`)
  }
  const v = verdict(price, limit)
  const ticks = Array.from({ length: (TO - FROM) / STEP + 1 }, (_, i) => FROM + i * STEP)
  return (
    <div className="[perspective:1300px]" onPointerMove={tilt} onPointerLeave={() => box.current?.removeAttribute('style')}>
      <div ref={box} className="relative transition-transform duration-500 ease-out [transform-style:preserve-3d] [transform:rotateX(var(--rx,3deg))_rotateY(var(--ry,-9deg))]">
        <div className="absolute -inset-6 rounded-[60px] bg-linear-to-br from-blue/30 via-violet/25 to-sky blur-3xl [transform:translateZ(-60px)]" aria-hidden />
        <div className="crystal overflow-hidden p-5 sm:p-7">
          <div className="flex items-center justify-between gap-3">
            <p className="text-[15px] font-semibold">{who} <span className="ml-1 font-normal text-soft">one explainer</span></p>
            <span className="tag">Sample</span>
          </div>
          <p className="mt-4 w-fit rounded-[20px] rounded-bl-md bg-surface px-4 py-2.5 text-[16px] shadow-sm">“{(price / 1e5).toFixed(2).replace(/\.?0+$/, '')}L final. Can we lock it?”</p>
          <div className="mt-6 text-center">
            <p className="tag">They ask</p>
            <p className="display mt-1.5 text-[54px] sm:text-[72px]">{rupees(price)}</p>
          </div>
          <div className="relative mt-4 h-[92px] overflow-hidden [mask:linear-gradient(90deg,transparent,#000_18%,#000_82%,transparent)]" aria-hidden>
            <div className="absolute left-1/2 top-0 h-full transition-transform duration-500 ease-out" style={{ transform: `translateX(${-((price - FROM) / STEP) * GAP}px)` }}>
              {ticks.map((t, i) => {
                const main = t % 20_000 === 0
                return (
                  <span key={t} className="absolute top-6" style={{ left: i * GAP }}>
                    <i className={`absolute left-0 w-[2px] -translate-x-1/2 rounded-full ${main ? 'h-8' : 'h-4'} ${t <= limit ? 'bg-blue' : t <= limit * 1.5 ? 'bg-warn/70' : 'bg-ink/25'}`} />
                    {main && <em className="absolute top-10 -translate-x-1/2 whitespace-nowrap font-note text-[12px] not-italic text-soft">{t / 1e5}L</em>}
                  </span>
                )
              })}
              <span className="absolute top-0 -translate-x-1/2 whitespace-nowrap rounded-full bg-blue px-2 py-0.5 text-[11.5px] font-semibold text-page" style={{ left: ((limit - FROM) / STEP) * GAP }}>limit</span>
            </div>
            <i className="absolute left-1/2 top-4 h-12 w-[3px] -translate-x-1/2 rounded-full bg-ink shadow-md" />
          </div>
          <input
            type="range" min={FROM} max={TO} step={STEP} value={price} aria-label="Their price" aria-valuetext={`${rupees(price)}, ${WORD[v]}`}
            onPointerDown={() => (held.current = true)} onChange={(e) => { held.current = true; setPrice(Number(e.target.value)) }} className="slide mt-1 w-full"
          />
          <div className="mt-4 flex items-center gap-3.5" role="status">
            <span key={v} className={`roll min-w-[108px] rounded-full px-5 py-2 text-center text-[17px] font-semibold ${TONE[v]}`}>{WORD[v]}</span>
            <p className="text-[14.5px] leading-snug text-soft">{v === 'pay' ? 'Within the limit. Say yes.' : v === 'bargain' ? `Counter with ${rupees(limit)}. Past that, the money does more elsewhere.` : `Far past ${rupees(limit)}. Back someone else.`}</p>
          </div>
        </div>
      </div>
    </div>
  )
}

import { rupees } from '../words/money'
import type { Verdict } from '../plan/limits'

const DOT = { pay: 'bg-good', bargain: 'bg-warn', leave: 'bg-soft' }

/** SIA's own mark: a price line with a stop at "Pay up to". The dot is the price on the table. */
export function Track({ price, limit, verdict, asked }: { price: number; limit: number; verdict: Verdict | null; asked: boolean }) {
  const end = Math.max(limit * 1.45, price * 1.12)
  const at = (n: number) => `${(100 * n) / end}%`
  return (
    <div role="img" aria-label={`${asked ? 'They asked' : 'Starting price'} ${rupees(price)}. Limit ${rupees(limit)}.`} className="relative mb-1 mt-2 h-3 [print-color-adjust:exact] [-webkit-print-color-adjust:exact]">
      <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-ink/[0.08]" />
      <div className="absolute left-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-linear-to-r from-sky-400/40 to-blue transition-[width] duration-500" style={{ width: at(limit) }} />
      <div className="absolute top-1/2 h-5 w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-blue transition-[left] duration-500" style={{ left: at(limit) }} />
      <div className={`absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-surface shadow-md transition-[left,background-color] duration-500 ${verdict ? DOT[verdict] : 'bg-ink'}`} style={{ left: at(price) }} />
    </div>
  )
}

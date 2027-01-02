import { useState } from 'react'
import type { ForecastFile } from '../data/types'
import type { WhyNot } from '../plan/session'
import type { Talk } from '../useTalk'
import { say as name } from '../words/codes'
import { rupees, views } from '../words/money'
import { priceOf } from '../words/read'
import { whyNotText } from '../words/say'
import { forecastFor } from '../plan/session'

/** Why not this creator: one answer, then both sides in numbers, then the choice. */
export function WhyNotPanel({ w, talk, file }: { w: WhyNot; talk: Talk; file: ForecastFile }) {
  const n = name(w.creator.code)
  const h = w.hers
  return (
    <section aria-label={`Why not ${n}`} className="card arrive mt-6 border-blue/40 p-4 shadow-md sm:p-6">
      <h2 className="display text-[32px]">Why not {n}?</h2>
      <p className="mt-2 max-w-[66ch]">{whyNotText(w, file, talk.choices)}</p>
      {w.reason === 'unpriced' && !talk.choices.approved && <AskPrice w={w} talk={talk} file={file} />}
      {h && (
        <div className="mt-4">
          <table className="w-full table-fixed text-left text-[14.5px] sm:text-[15.5px]">
            <thead>
              <tr className="border-b border-line text-sm text-soft"><th className="py-1 font-normal"><span className="sr-only">What</span></th><th className="py-1 font-normal">With {n}</th><th className="py-1 font-normal">This plan</th></tr>
            </thead>
            <tbody className="[&_td]:py-1.5 [&_td]:pr-2 [&_td]:align-top [&_th]:align-top [&_th]:py-1.5 [&_th]:pr-3 [&_th]:font-normal [&_th]:text-soft">
              <tr><th scope="row">Plan views</th><td>{views(h.planViews)}</td><td className="font-semibold">{views(w.planViews!)}</td></tr>
              <tr><th scope="row">Who leaves</th><td>{h.out.length ? h.out.map(name).join(', ') : 'Nobody'}</td><td>Nobody</td></tr>
            </tbody>
          </table>
        </div>
      )}
      {h && <p className="mt-3">{h.limit.shown ? <>I would add them at <b className="font-semibold text-blue">{rupees(h.limit.shown)}</b> a video or less.</> : 'No price would earn them a place here.'}</p>}
      <div className="mt-4 flex flex-wrap gap-2.5">
        <button type="button" className="btn-primary" onClick={talk.closeWhy}>Keep the plan</button>
        {h && !talk.choices.approved && <button type="button" className="btn-glass" onClick={() => talk.press(`Use ${n}`, [{ do: 'add', code: w.creator.code }])}>Use {n} anyway</button>}
      </div>
    </section>
  )
}

/** The missing price, typed right here. */
function AskPrice({ w, talk, file }: { w: WhyNot; talk: Talk; file: ForecastFile }) {
  const [text, setText] = useState('')
  const n = name(w.creator.code)
  const f = forecastFor(w.creator, talk.choices.goal!, file)
  const p = priceOf(text)
  return (
    <form className="mt-4 flex flex-wrap items-center gap-2.5" onSubmit={(e) => { e.preventDefault(); if (p) talk.press(`${n} wants ${rupees(p)} for 1 video`, [{ do: 'set_quote', code: w.creator.code, total: p, videos: 1 }]) }}>
      <label className="flex items-center rounded-2xl border border-edge bg-surface pl-3.5 focus-within:ring-2 focus-within:ring-blue/50"><span className="sr-only">What {n} asks for one video</span><span className="text-[17px] text-soft" aria-hidden>₹</span><input autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} placeholder="they ask, like 1.2L" className="h-11 w-[190px] bg-transparent px-2 text-[16px] outline-none! placeholder:text-soft" /></label>
      <button type="submit" className="btn-primary disabled:opacity-40" disabled={!p}>Judge it</button>
      {f && <p className="text-[14px] text-soft">One video likely gets {views(f.low)} to {views(f.high)} views.</p>}
    </form>
  )
}

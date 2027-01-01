import type { ForecastFile } from '../data/types'
import type { WhyNot } from '../plan/session'
import type { Talk } from '../useTalk'
import { say as name } from '../words/codes'
import { rupees, views } from '../words/money'
import { kinds, whyNotText } from '../words/say'

/** Why not this creator: one answer, then both sides in numbers, then the choice. */
export function WhyNotPanel({ w, talk, file }: { w: WhyNot; talk: Talk; file: ForecastFile }) {
  const n = name(w.creator.code)
  const h = w.hers
  return (
    <section aria-label={`Why not ${n}`} className="arrive mt-6 rounded-[4px] border border-ink bg-sheet p-4 sm:p-5">
      <h2 className="font-head text-[22px] leading-tight">Why not {n}?</h2>
      <p className="mt-2 max-w-[66ch]">{whyNotText(w, file, talk.choices)}</p>
      {h && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[300px] text-left">
            <thead>
              <tr className="border-b border-line text-sm text-soft"><th className="py-1 font-normal"><span className="sr-only">What</span></th><th className="py-1 font-normal">With {n}</th><th className="py-1 font-normal">This plan</th></tr>
            </thead>
            <tbody className="[&_td]:py-1.5 [&_th]:py-1.5 [&_th]:pr-3 [&_th]:font-normal [&_th]:text-soft">
              <tr><th scope="row">Views from the plan</th><td>{views(h.planViews)}</td><td className="font-semibold">{views(w.planViews!)}</td></tr>
              <tr><th scope="row">{n}</th><td>{h.videos} {kinds(h.forecast.kind, h.videos)} for {rupees(h.cost)}</td><td>Out</td></tr>
              <tr><th scope="row">Leaves to make room</th><td>{h.out.length ? h.out.map(name).join(', ') : 'Nobody'}</td><td>Nobody</td></tr>
              <tr><th scope="row">Worth it at</th><td>{h.limit.shown ? `${rupees(h.limit.shown)} a video or less` : 'No price'}</td><td></td></tr>
            </tbody>
          </table>
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-3">
        {h && !talk.choices.approved && <button type="button" className="btn" onClick={() => talk.press(`Use ${n}`, [{ do: 'add', code: w.creator.code }])}>Use {n} anyway</button>}
        <button type="button" className="btn btn-main" onClick={talk.closeWhy}>Keep the plan</button>
      </div>
    </section>
  )
}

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
    <section aria-label={`Why not ${n}`} className="card arrive mt-6 border-blue/40 p-4 shadow-md sm:p-6">
      <h2 className="display text-[32px]">Why not {n}?</h2>
      <p className="mt-2 max-w-[66ch]">{whyNotText(w, file, talk.choices)}</p>
      {h && (
        <div className="mt-4">
          <table className="w-full text-left text-[14.5px] sm:text-[15.5px]">
            <thead>
              <tr className="border-b border-line text-sm text-soft"><th className="py-1 font-normal"><span className="sr-only">What</span></th><th className="py-1 font-normal">With {n}</th><th className="py-1 font-normal">This plan</th></tr>
            </thead>
            <tbody className="[&_td]:py-1.5 [&_td]:pr-2 [&_td]:align-top [&_th]:align-top [&_th]:py-1.5 [&_th]:pr-3 [&_th]:font-normal [&_th]:text-soft">
              <tr><th scope="row">Plan views</th><td>{views(h.planViews)}</td><td className="font-semibold">{views(w.planViews!)}</td></tr>
              <tr><th scope="row">They cost</th><td>{h.videos} {kinds(h.forecast.kind, h.videos)} for {rupees(h.cost)}</td><td>Not in</td></tr>
              <tr><th scope="row">Who leaves</th><td>{h.out.length ? h.out.map(name).join(', ') : 'Nobody'}</td><td>Nobody</td></tr>
              <tr><th scope="row">In the plan at</th><td>{h.limit.shown ? `${rupees(h.limit.shown)} a video or less` : 'No price'}</td><td></td></tr>
            </tbody>
          </table>
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-3">
        {h && !talk.choices.approved && <button type="button" className="btn-glass" onClick={() => talk.press(`Use ${n}`, [{ do: 'add', code: w.creator.code }])}>Use {n} anyway</button>}
        <button type="button" className="btn-primary" onClick={talk.closeWhy}>Keep the plan</button>
      </div>
    </section>
  )
}

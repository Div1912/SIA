import { ChevronDown, Radar, ShieldCheck, TrendingUp, UsersRound, X, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ForecastFile } from '../data/types'
import { fitting, forecastFor, oneOnly, type Choices, type Plan } from '../plan/session'
import { rupees, views } from '../words/money'
import { clash, kinds, list, topicName } from '../words/say'
import { say as name } from '../words/codes'

const LOOK: Record<string, { icon: LucideIcon; tone: string }> = {
  'Trend Scout': { icon: TrendingUp, tone: 'text-blue bg-blue/10' },
  'Influencer Intel': { icon: Radar, tone: 'text-violet bg-violet/10' },
  'Campaign Auditor': { icon: ShieldCheck, tone: 'text-warn bg-warn/10' },
  Planner: { icon: UsersRound, tone: 'text-good bg-good/10' },
}
const Face = ({ who, size = 15 }: { who: string; size?: number }) => {
  const { icon: Icon, tone } = LOOK[who]!
  return <span className={`flex size-7 shrink-0 items-center justify-center rounded-lg ${tone}`}><Icon size={size} aria-hidden /></span>
}

/** What each agent found for this plan. Every line is counted from the plan, nothing is staged. */
function found(file: ForecastFile, plan: Plan, ch: Choices): { who: string; did: string; lines: string[] }[] {
  const fits = fitting(ch.goal!, file).list
  const topics = file.topics.filter((t) => ch.goal!.topics.includes(t.id))
  const odd = fits.filter((c) => c.audit.state === 'check')
  const thin = fits.filter((c) => c.audit.state === 'thin')
  const rising = plan.rows.filter((r) => r.creator.rising.is && r.creator.rising.proven).map((r) => name(r.creator.code))
  const kindsUsed = [...new Set(plan.rows.map((r) => forecastFor(r.creator, ch.goal!, file)!.kind))].filter((k) => k !== 'any').map((k) => kinds(k))
  const grows = topics.filter((t) => t.growth >= 0.1)
  const pct = (x: number) => `${Math.round(Math.abs(x) * 100)}%`
  const way = (t: (typeof topics)[number]) => `${topicName(file, t.id)}: about ${pct(t.growth)} ${t.growth < 0 ? 'fewer' : 'more'} videos in the next four weeks, likely ${Math.round(t.low * 100)}% to ${Math.round(t.high * 100)}%.`.replace(/-/g, 'minus ')
  const warm = topics.flatMap((t) => (t.heat ? [`Videos on ${topicName(file, t.id)} now get ${t.heat.toFixed(2)} times what their creators usually get.`] : []))
  const moved = fits.some((c) => c.trustFactor < 1)
  const one = fits.some(oneOnly)
  return [
    { who: 'Trend Scout', did: grows.length ? `${list(grows.map((t) => topicName(file, t.id)))} ${grows.every((t) => t.proven) ? 'growing' : 'may be growing'}` : 'Nothing growing fast here', lines: [...topics.map(way), ...warm, topics.some((t) => t.proven) ? 'This moves money, because it made forecasts better in our test.' : 'This moves no money yet. It has not made forecasts better in a test.'] },
    { who: 'Influencer Intel', did: `${fits.length} creators forecast`, lines: [`The plan should get about ${views(plan.views)} views.`, kindsUsed.length ? `Each forecast is for one kind of video: ${list(kindsUsed)}.` : 'Each forecast uses their usual videos.', ...(rising.length ? [`Rising: ${list(rising)}.`] : [])] },
    { who: 'Campaign Auditor', did: odd.length ? `${odd.length} to check before you pay` : 'Nothing odd in the numbers', lines: [...odd.map((c) => `${name(c.code)}: ${c.audit.note}.`), ...(thin.length ? [`Too little to judge: ${list(thin.map((c) => name(c.code)))}.`] : []), moved ? 'Flagged creators got fewer views than forecast in our test, so their limit is lower.' : one ? 'A flag lowers no price. It keeps the plan to one video from them.' : 'A flag moves no money. It tells you what to ask before you pay.'] },
  ]
}

/** Where the agents disagreed, in one line. It opens to who said what, and what it did to the money. */
export function Disagreement({ plan }: { plan: Plan }) {
  if (!plan.clash) return null
  const said = clash(plan.clash)
  return (
    <details className="card rise group mt-5 overflow-hidden">
      <summary className="flex min-h-[52px] cursor-pointer list-none items-center gap-3 px-3.5 py-2 sm:px-4 [&::-webkit-details-marker]:hidden">
        <span className="flex -space-x-1.5 max-sm:hidden">{said.map((x) => <span key={x.who} className="rounded-lg bg-surface"><Face who={x.who} /></span>)}</span>
        <span className="min-w-0 flex-1 text-[14.5px] leading-snug"><b className="font-semibold">The agents disagreed on {name(plan.clash.creator.code)}.</b> <span className="text-soft max-sm:hidden">Two views, one decision.</span></span>
        <span className="flex items-center gap-1 text-[14px] font-medium text-violet"><span className="group-open:hidden">See why</span><span className="hidden group-open:inline">Close</span><ChevronDown size={16} className="transition-transform group-open:rotate-180" aria-hidden /></span>
      </summary>
      <ol className="divide-line border-t border-line max-md:divide-y md:grid md:grid-cols-[1fr_1fr_1.35fr] md:divide-x">
        {said.map((x) => (
          <li key={x.who} className="px-4 py-3.5 sm:px-5">
            <p className="text-[14.5px] leading-relaxed"><span className="mb-1.5 flex items-center gap-2.5"><Face who={x.who} /><b className="font-semibold">{x.who}</b></span><span className="sr-only">: </span><span className={x.who === 'Planner' ? '' : 'text-soft'}>{x.said}</span></p>
          </li>
        ))}
      </ol>
    </details>
  )
}

/** On the empty page: who is at work, counted from the forecast file. */
export function Team({ file }: { file: ForecastFile }) {
  const odd = file.creators.filter((c) => c.audit.state === 'check').length
  const rows = [['Trend Scout', `${file.topics.length} topics read`], ['Influencer Intel', `${file.creators.length} creators forecast`], ['Campaign Auditor', `${odd} to check before paying`]] as const
  return (
    <section className="mt-1 space-y-0.5 px-3 pb-4">
      <h2 className="tag px-3 py-1">Your agents</h2>
      <ul>{rows.map(([who, t]) => <li key={who} className="flex items-center gap-3 px-2.5 py-2"><Face who={who} /><p className="text-[14px] font-medium leading-tight">{who}<span className="block text-[12.5px] font-normal text-soft">{t}</span></p></li>)}</ul>
    </section>
  )
}

export function AgentPanel({ file, plan, choices, onClose }: { file: ForecastFile; plan: Plan; choices: Choices; onClose: () => void }) {
  const [open, setOpen] = useState<string | null>('Influencer Intel')
  const close = useRef<HTMLButtonElement>(null)
  useEffect(() => close.current?.focus({ preventScroll: true }), [])
  return (
    <>
    <button type="button" tabIndex={-1} aria-label="Close the agents" className="no-print fixed inset-0 z-30 bg-black/50 min-[1360px]:hidden" onClick={onClose} />
    <aside aria-label="Agents" className="no-print arrive glass inset-y-0 right-0 z-40 flex w-[340px] max-w-[92vw] shrink-0 flex-col border-l border-line max-[1359px]:fixed max-[1359px]:bg-surface! max-[1359px]:shadow-lg">
      <div className="flex h-14 items-center justify-between border-b border-line pl-5 pr-2">
        <h2 className="font-semibold">What the agents found</h2>
        <button ref={close} type="button" className="btn-icon" aria-label="Close" onClick={onClose}><X size={17} /></button>
      </div>
      <div className="space-y-2.5 overflow-y-auto p-4">
        {found(file, plan, choices).map((a) => (
          <section key={a.who} className="card">
            <h3>
              <button type="button" aria-expanded={open === a.who} className="flex w-full items-center gap-3 p-3.5 text-left" onClick={() => setOpen(open === a.who ? null : a.who)}>
                <Face who={a.who} />
                <span className="min-w-0 flex-1"><span className="block font-semibold leading-tight">{a.who}</span><span className="block text-[13.5px] text-soft">{a.did.charAt(0).toUpperCase() + a.did.slice(1)}</span></span>
                <ChevronDown size={16} className={`shrink-0 text-soft transition-transform ${open === a.who ? 'rotate-180' : ''}`} />
              </button>
            </h3>
            {open === a.who && <ul className="space-y-1.5 border-t border-line px-4 py-3 text-[14px] text-soft">{a.lines.map((l) => <li key={l}>{l.charAt(0).toUpperCase() + l.slice(1)}</li>)}</ul>}
          </section>
        ))}
        <p className="px-1 pt-1 text-[13.5px] text-soft">The planner then compared every mix of 4 to 8 creators under {rupees(plan.budget)} and kept the one with the most views.</p>
      </div>
    </aside>
    </>
  )
}

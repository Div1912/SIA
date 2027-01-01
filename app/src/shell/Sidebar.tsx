import { MessageSquare, Moon, PanelLeftClose, Plus, Search, Sun, Trash2, UserRoundSearch, UsersRound, WalletCards, X } from 'lucide-react'
import { useState } from 'react'
import type { ForecastFile } from '../data/types'
import { longDate } from '../data/load'
import { titleOf, type Saved, type Talk } from '../useTalk'
import type { useTheme } from '../useTheme'
import { Logo } from '../ui/Mark'
import { Team } from './Agents'

const DAY = 86_400_000
function groups(plans: Saved[]): [string, Saved[]][] {
  const today = new Date().setHours(0, 0, 0, 0)
  const when = (p: Saved) => (p.at >= today ? 'Today' : p.at >= today - DAY ? 'Yesterday' : p.at >= today - 6 * DAY ? 'This week' : 'Older')
  return ['Today', 'Yesterday', 'This week', 'Older'].map((g): [string, Saved[]] => [g, plans.filter((p) => when(p) === g)]).filter(([, l]) => l.length)
}

interface Props { talk: Talk; file: ForecastFile; theme: ReturnType<typeof useTheme>; shut: boolean; drawer: boolean; onShut: () => void; onClose: () => void; onAgents: () => void; leftOut: number }

export function Sidebar({ talk, file, theme, shut, drawer, onShut, onClose, onAgents, leftOut }: Props) {
  const [find, setFind] = useState('')
  const q = find.trim().toLowerCase()
  const plans = talk.saved.filter((p) => !q || titleOf(p.s).toLowerCase().includes(q) || p.s.turns.some((t) => t.you.toLowerCase().includes(q)))
  const has = talk.result.kind === 'plan'
  const jump = (id: string) => () => {
    onClose()
    document.getElementById(id)?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }
  const item = 'flex w-full items-center gap-3 rounded-[10px] px-3 py-2 min-h-10 text-left text-[14.5px] text-soft transition-colors hover:bg-ink/5 hover:text-ink'
  return (
    <>
      {drawer && <button type="button" aria-label="Close menu" className="no-print fixed inset-0 z-40 bg-black/50 lg:hidden" onClick={onClose} />}
      <aside aria-label="Menu" className={`no-print glass inset-y-0 left-0 z-50 w-[280px] max-w-[85vw] shrink-0 flex-col border-r border-line max-lg:fixed max-lg:bg-surface! lg:w-[264px] ${drawer ? 'flex shadow-lg' : 'max-lg:hidden'} ${shut ? 'lg:hidden' : 'lg:flex'}`}>
        <div className="flex h-14 shrink-0 items-center justify-between pl-4 pr-2">
          <a href="#" aria-label="SIA home page"><Logo /></a>
          <button type="button" className="btn-icon max-lg:hidden" aria-label="Hide the menu" title="Hide the menu" onClick={onShut}><PanelLeftClose size={17} /></button>
          <button type="button" className="btn-icon lg:hidden" aria-label="Close menu" onClick={onClose}><X size={18} /></button>
        </div>
        <nav aria-label="Plan" className="space-y-0.5 px-3 pb-3 pt-1">
          <button type="button" className="mb-1.5 flex min-h-11 w-full items-center gap-2.5 rounded-2xl bg-ink/[0.07] px-3.5 text-[14.5px] font-medium transition-colors hover:bg-ink/[0.11]" onClick={() => { talk.start(); onClose() }}>
            <Plus size={17} strokeWidth={2.2} /> New plan
          </button>
          {has && (
            <>
              <button type="button" className={item} onClick={jump('creators')}><WalletCards size={18} /> Who to back</button>
              <button type="button" className={item} onClick={jump('left-out')}>
                <UserRoundSearch size={18} /> Left out <span className="ml-auto rounded-md bg-surface px-1.5 font-note text-xs">{leftOut}</span>
              </button>
              <button type="button" className={item} onClick={() => { onClose(); onAgents() }}>
                <UsersRound size={18} /> Agents <span className="ml-auto rounded-md bg-surface px-1.5 font-note text-xs">3</span>
              </button>
            </>
          )}
        </nav>
        {!has && <Team file={file} />}
        <div className="relative px-3 pb-2 pt-1">
          <Search size={15} className="pointer-events-none absolute left-6 top-4 text-soft" aria-hidden />
          <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search plans" aria-label="Search plans" className="h-10 w-full rounded-full border border-line bg-ink/[0.04] pl-9 pr-3 text-[16px] placeholder:text-soft lg:text-[14px]" />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-1">
          {groups(plans).map(([g, list]) => (
            <section key={g} className="mb-3">
              <h2 className="tag px-3 py-1">{g}</h2>
              <ul>
                {list.map((p) => (
                  <li key={p.id} className={`group flex items-center rounded-[10px] ${p.id === talk.id ? 'bg-surface/80 shadow-xs' : 'hover:bg-ink/5'}`}>
                    <button type="button" aria-current={p.id === talk.id} className={`flex min-h-10 min-w-0 flex-1 items-center gap-2.5 pl-3 text-left text-[13.5px] ${p.id === talk.id ? 'font-medium' : 'text-soft'}`} onClick={() => { talk.openPlan(p.id); onClose() }}>
                      <MessageSquare size={14} className="shrink-0" /> <span className="truncate">{titleOf(p.s)}</span>
                    </button>
                    <button type="button" aria-label={`Delete the plan ${titleOf(p.s)}`} title="Delete this plan" className="btn-icon focus-visible:opacity-100 lg:opacity-0 lg:group-hover:opacity-100" onClick={() => talk.forget(p.id)}><Trash2 size={14} /></button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {!plans.length && <p className="px-3 py-4 text-[13.5px] text-soft">{q ? 'No plan matches that.' : 'Your plans will be kept here, in this browser.'}</p>}
        </div>
        <div className="flex items-center gap-2 border-t border-line py-2 pl-4 pr-2">
          <span className="size-2 shrink-0 rounded-full bg-good" />
          <p className="min-w-0 flex-1 text-[12.5px] leading-snug text-soft">{file.mode === 'sample' ? 'Plans stay in this browser' : `Planning as if today is ${longDate(file.today)}`}</p>
          <button type="button" className="btn-icon" aria-label={theme.dark ? 'Use light colours' : 'Use dark colours'} title={theme.dark ? 'Light' : 'Dark'} onClick={theme.flip}>{theme.dark ? <Sun size={16} /> : <Moon size={16} />}</button>
        </div>
      </aside>
    </>
  )
}

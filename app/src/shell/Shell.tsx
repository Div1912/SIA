import { PanelLeft, Printer, Sparkles, Undo2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { ForecastFile } from '../data/types'
import { fitting } from '../plan/session'
import { Home } from '../screens/Home'
import { Plan } from '../screens/Plan'
import { Prices } from '../screens/Prices'
import { Logo } from '../ui/Mark'
import { Wave } from '../ui/Wave'
import { useTalk } from '../useTalk'
import type { useTheme } from '../useTheme'
import { leftOut } from '../words/say'
import { AgentPanel } from './Agents'
import { Dock, PriceDock } from './Dock'
import { Sidebar } from './Sidebar'

/** The frame: menu on the left, a thin bar on top, the work in the middle, the ask box below. */
export function Shell({ file, theme }: { file: ForecastFile; theme: ReturnType<typeof useTheme> }) {
  const talk = useTalk(file)
  const [shut, setShut] = useState(false)
  const [drawer, setDrawer] = useState(false)
  const [agents, setAgents] = useState(false)
  const plan = talk.result.kind === 'plan' ? talk.result.plan : null
  const pricing = talk.result.kind === 'none' && talk.result.why === 'prices'
  const out = useMemo(() => (plan ? leftOut(talk.choices, plan, fitting(talk.choices.goal!, file).list) : []), [plan, talk.choices, file])
  const scroll = useRef<HTMLDivElement>(null)
  useEffect(() => { scroll.current?.scrollTo(0, 0) }, [talk.id, !plan, pricing])
  const opener = useRef<HTMLButtonElement>(null)
  const shutAgents = () => setAgents((was) => (was && opener.current?.focus(), false))
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setDrawer(false); shutAgents() }
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])

  return (
    <div className="prints relative flex h-dvh overflow-clip">
      <Wave />
      <Sidebar talk={talk} file={file} theme={theme} shut={shut} drawer={drawer} leftOut={out.length} onShut={() => setShut(true)} onClose={() => setDrawer(false)} />
      <div className="prints relative z-10 flex min-w-0 flex-1 flex-col">
        <header className={`no-print flex h-14 shrink-0 items-center gap-2 border-b px-2 sm:px-4 ${plan ? 'border-line' : 'border-transparent'}`}>
          <button type="button" className={`btn-icon ${shut ? '' : 'lg:hidden'}`} aria-label="Show the menu" onClick={() => { setShut(false); setDrawer(true) }}><PanelLeft size={18} /></button>
          <span className={shut ? '' : 'lg:hidden'}><Logo size={18} /></span>
          <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
            {plan && (
              <>
                {talk.canUndo && <button type="button" className="btn-ghost max-sm:px-2.5" onClick={() => talk.press('Undo', [{ do: 'undo' }])}><Undo2 size={16} /><span className="max-sm:sr-only">Undo</span></button>}
                <button ref={opener} type="button" className="btn-glass max-sm:px-3" aria-expanded={agents} onClick={() => setAgents(!agents)}><Sparkles size={15} className="max-sm:hidden" />Agents <span className="rounded-md bg-elevated px-1.5 font-note text-xs max-sm:hidden">3</span></button>
                {talk.choices.approved
                  ? <button type="button" className="btn-glass" onClick={() => print()}><Printer size={15} /> Print</button>
                  : <button type="button" className={talk.why ? 'btn-glass' : 'btn-primary'} onClick={() => talk.press('Approve', [{ do: 'approve' }])}><span>Approve<span className="max-sm:sr-only"> plan</span></span></button>}
              </>
            )}
          </div>
        </header>
        <div className="prints flex min-h-0 flex-1">
          <div className="prints flex min-w-0 flex-1 flex-col">
            <div ref={scroll} className="prints min-h-0 flex-1 overflow-y-auto">
            {plan ? <Plan talk={talk} file={file} plan={plan} out={out} /> : pricing ? <Prices key={talk.id} talk={talk} file={file} /> : <Home talk={talk} file={file} />}
            </div>
            {plan && <Dock talk={talk} plan={plan} />}
            {pricing && <PriceDock talk={talk} file={file} />}
          </div>
          {plan && agents && <AgentPanel file={file} plan={plan} choices={talk.choices} onClose={shutAgents} />}
        </div>
      </div>
    </div>
  )
}

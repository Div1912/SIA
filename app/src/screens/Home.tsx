import { Coffee, Dumbbell, Headphones, Sun } from 'lucide-react'
import { longDate } from '../data/load'
import type { ForecastFile } from '../data/types'
import { Box, Waiting } from '../shell/Dock'
import type { Talk } from '../useTalk'

const TRY = [
  { icon: Sun, label: 'Sunscreen for students', say: 'We are launching a sunscreen for college students and we have ₹10 lakh.' },
  { icon: Headphones, label: 'New earbuds', say: 'We are launching earbuds with ₹9 lakh.' },
  { icon: Dumbbell, label: 'Protein bar', say: 'Protein bar launch, budget ₹8 lakh.' },
  { icon: Coffee, label: 'Cold coffee', say: 'Cold coffee for college students, ₹10 lakh.' },
]
const greeting = () => {
  const h = new Date().getHours()
  return h >= 5 && h < 12 ? 'Good morning' : h >= 12 && h < 17 ? 'Good afternoon' : 'Good evening'
}

/** A greeting, one box, four ways to start. */
export function Home({ talk, file }: { talk: Talk; file: ForecastFile }) {
  const last = talk.turns.at(-1)
  return (
    <main className="mx-auto flex min-h-full max-w-[760px] flex-col justify-center px-5 py-10">
      <h1 className={`display rise text-center ${last || talk.waiting ? 'text-[34px] sm:text-[48px]' : 'text-[46px] sm:text-[72px]'}`}>{greeting()}.<br /><span className="quiet">What are you launching?</span></h1>
      {!last && !talk.waiting && <p className="rise mx-auto mt-5 max-w-[46ch] text-center text-[16.5px] leading-relaxed text-soft" style={{ animationDelay: '70ms' }}>Say the product, who it’s for and the budget. I’ll say who to back and the most to pay each.</p>}
      {talk.waiting ? <div className="card mt-8 p-5"><Waiting said={talk.waiting} /></div> : last && (
        <div role="status" key={talk.turns.length} className="card arrive mt-8 space-y-2 p-5">
          <p className="ml-auto w-fit max-w-[85%] rounded-2xl bg-ink/[0.07] px-3.5 py-1.5 text-[14px]"><span className="sr-only">You said: </span>{last.you}</p>
          <p className="text-[16px] leading-relaxed">{last.us}</p>
        </div>
      )}
      <div className="rise mt-8" style={{ animationDelay: '140ms' }}>
        <Box hint={last ? 'Type your answer' : 'A sunscreen for college students, ₹10 lakh'} focus big onSend={talk.send} />
      </div>
      {!talk.waiting && (
        <div className="rise mt-5 flex flex-wrap justify-center gap-2.5" style={{ animationDelay: '210ms' }}>
          {TRY.map(({ icon: Icon, label, say }) => <button key={label} type="button" className="btn-glass" onClick={() => talk.send(say)}><Icon size={16} className="text-soft" aria-hidden />{label}</button>)}
        </div>
      )}
      <p className="mt-10 text-center text-[13.5px] text-soft">
        {file.mode === 'sample' ? 'Sample forecasts with invented creators. Not real results.' : `Planning as if today is ${longDate(file.today)}. Real YouTube posts, names hidden. Prices simulated.`}
      </p>
    </main>
  )
}

import { longDate } from '../data/load'
import type { ForecastFile } from '../data/types'
import { NAME } from '../name'
import type { Talk } from '../useTalk'
import { Box } from './Box'

const EXAMPLE = 'We are launching a sunscreen for college students and we have ₹10 lakh.'

export function Ask({ talk, file }: { talk: Talk; file: ForecastFile }) {
  const last = talk.turns.at(-1)
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center px-4 py-12">
      <p className="font-head text-lg text-red">{NAME}</p>
      <h1 className="mt-3 font-head text-[30px] leading-[1.15] sm:text-[40px]">Tell me what you’re launching and your budget.</h1>
      <p className="mt-3 max-w-[46ch] text-[17px] text-soft">I’ll say who to back and the most to pay each.</p>

      {last && (
        <div className="arrive mt-6" role="status">
          <p className="text-[15px] text-soft">You: {last.you}</p>
          <p className="mt-1 text-[17px]">{last.us}</p>
        </div>
      )}

      <div className="mt-7">
        <Box label="What are you launching, and what is the budget?" hint={last ? 'Type your answer' : EXAMPLE} button="Make a plan" rows={3} onSend={talk.send} focus />
      </div>
      {!last && (
        <button type="button" className="link mt-2 self-start text-left text-[15px]" onClick={() => talk.send(EXAMPLE)}>
          Try the sunscreen example
        </button>
      )}
      <p className="mt-10 border-t border-line pt-4 text-sm text-soft">
        {file.mode === 'sample'
          ? 'Sample forecasts with invented creators. Not real results. Prices simulated.'
          : `Planning as if today is ${longDate(file.today)}. Real YouTube posts, names hidden. Prices simulated.`}
      </p>
    </main>
  )
}

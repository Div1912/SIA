import { useState } from 'react'
import { load } from './data/load'
import type { ForecastFile } from './data/types'
import { Ask } from './screens/Ask'
import { useTalk } from './useTalk'

export function App() {
  const [got] = useState(load)
  if ('bad' in got)
    return (
      <main className="mx-auto max-w-xl px-4 py-16">
        <h1 className="font-head text-2xl">The forecast file has a problem, so I will not plan with it.</h1>
        <ul className="mt-4 list-disc pl-5 text-soft">{got.bad.slice(0, 5).map((b) => <li key={b}>{b}</li>)}</ul>
      </main>
    )
  return <Main file={got.file} />
}

function Main({ file }: { file: ForecastFile }) {
  const talk = useTalk(file)
  return <Ask talk={talk} file={file} />
}

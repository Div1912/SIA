import { useState } from 'react'
import { load } from './data/load'
import { Shell } from './shell/Shell'
import { useTheme } from './useTheme'

export function App() {
  const [got] = useState(load)
  const theme = useTheme()
  if ('bad' in got)
    return (
      <main className="mx-auto max-w-xl px-4 py-16">
        <h1 className="font-head text-2xl">The forecast file has a problem, so I will not plan with it.</h1>
        <ul className="mt-4 list-disc pl-5 text-soft">{got.bad.slice(0, 5).map((b) => <li key={b}>{b}</li>)}</ul>
      </main>
    )
  return <Shell file={got.file} theme={theme} />
}

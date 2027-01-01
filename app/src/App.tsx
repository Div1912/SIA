import { useEffect, useState } from 'react'
import { load } from './data/load'
import { Landing } from './screens/Landing'
import { Shell } from './shell/Shell'
import { useTheme } from './useTheme'

const inApp = () => location.hash.startsWith('#app')

export function App() {
  const [got] = useState(load)
  const theme = useTheme()
  const [app, setApp] = useState(inApp)
  useEffect(() => {
    const on = () => {
      setApp(inApp())
      if (!location.hash || inApp()) scrollTo(0, 0)
    }
    addEventListener('hashchange', on)
    return () => removeEventListener('hashchange', on)
  }, [])
  if ('bad' in got)
    return (
      <main className="mx-auto max-w-xl px-4 py-16">
        <h1 className="font-head text-2xl">The forecast file has a problem, so I will not plan with it.</h1>
        <ul className="mt-4 list-disc pl-5 text-soft">{got.bad.slice(0, 5).map((b) => <li key={b}>{b}</li>)}</ul>
      </main>
    )
  return app ? <Shell file={got.file} theme={theme} /> : <Landing theme={theme} file={got.file} />
}

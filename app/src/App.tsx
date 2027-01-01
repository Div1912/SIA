import { lazy, Suspense, useEffect, useState } from 'react'
import { load } from './data/load'
import { useTheme } from './useTheme'

const Shell = lazy(() => import('./shell/Shell').then((m) => ({ default: m.Shell })))
const Landing = lazy(() => import('./screens/Landing').then((m) => ({ default: m.Landing })))
const Tested = lazy(() => import('./screens/Tested').then((m) => ({ default: m.Tested })))
const where = () => (location.hash.startsWith('#app') ? 'app' : location.hash === '#tested' ? 'tested' : 'first')

export function App() {
  const [got] = useState(load)
  const theme = useTheme()
  const [page, setPage] = useState(where)
  useEffect(() => {
    const on = () => {
      setPage(where())
      scrollTo(0, 0)
    }
    addEventListener('hashchange', on)
    return () => removeEventListener('hashchange', on)
  }, [])
  useEffect(() => {
    document.title = page === 'app' ? 'Your plan · SIA' : page === 'tested' ? 'How we tested · SIA' : 'SIA · Know the most to pay'
  }, [page])
  if ('bad' in got)
    return (
      <main className="mx-auto max-w-xl px-4 py-16">
        <h1 className="font-head text-2xl">The forecast file has a problem, so I will not plan with it.</h1>
        <ul className="mt-4 list-disc pl-5 text-soft">{got.bad.slice(0, 5).map((b) => <li key={b}>{b}</li>)}</ul>
      </main>
    )
  return <Suspense fallback={<div className="min-h-dvh bg-linear-to-br from-sky to-lilac" aria-busy="true" />}>{page === 'app' ? <Shell file={got.file} theme={theme} /> : page === 'tested' ? <Tested theme={theme} /> : <Landing theme={theme} file={got.file} />}</Suspense>
}

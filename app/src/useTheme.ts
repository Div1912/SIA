import { useEffect, useState } from 'react'

export function useTheme() {
  const [dark, set] = useState(() => {
    try { return (localStorage.getItem('theme') ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark' } catch { return false }
  })
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  }, [dark])
  return { dark, flip: () => set((d) => {
    try { localStorage.setItem('theme', d ? 'light' : 'dark') } catch { /* private window */ }
    return !d
  }) }
}

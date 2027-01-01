import { useEffect, useState } from 'react'

export function useTheme() {
  const [dark, set] = useState(() => {
    try { return localStorage.getItem('theme') === 'dark' } catch { return false }
  })
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    try { localStorage.setItem('theme', dark ? 'dark' : 'light') } catch { /* private window */ }
  }, [dark])
  return { dark, flip: () => set((d) => !d) }
}

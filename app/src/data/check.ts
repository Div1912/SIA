import type { ForecastFile } from './types'

/** Returns every problem found. An empty list means the file is safe to plan with. */
export function problems(file: unknown): string[] {
  const out: string[] = []
  const f = file as ForecastFile
  if (!f || typeof f !== 'object') return ['not an object']
  if (f.version !== 1) out.push('unknown version')
  if (f.mode !== 'sample' && f.mode !== 'standin') out.push('mode must be sample or standin')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(f.today))) out.push('today is not a date')
  if (!(f.haircut > 0 && f.haircut <= 1.5)) out.push('haircut out of range')
  if (!(f.correlation >= 0 && f.correlation < 1)) out.push('correlation out of range')
  if (!Array.isArray(f.topics) || !Array.isArray(f.creators)) return [...out, 'topics or creators missing']

  const topics = new Set<string>()
  for (const t of f.topics) {
    if (!t.id || topics.has(t.id)) out.push(`topic ${t.id}: missing or repeated id`)
    topics.add(t.id)
    if (!(t.low <= t.growth && t.growth <= t.high)) out.push(`topic ${t.id}: growth outside its range`)
  }
  const codes = new Set<string>()
  for (const c of f.creators) {
    const at = `creator ${c.code}`
    if (!/^C\d{3}$/.test(String(c.code))) out.push(`${at}: code must look like C012`)
    if (codes.has(c.code)) out.push(`${at}: repeated`)
    codes.add(c.code)
    if (!(c.followers >= 0) || !(c.usualViews >= 0)) out.push(`${at}: followers or usual views missing`)
    if (!(c.startPrice > 0)) out.push(`${at}: no starting price`)
    if (!(c.trustFactor > 0 && c.trustFactor <= 1)) out.push(`${at}: trust factor out of range`)
    if (!['clear', 'check', 'thin'].includes(c.audit?.state)) out.push(`${at}: audit state missing`)
    if (typeof c.rising?.is !== 'boolean') out.push(`${at}: rising missing`)
    for (const t of Object.keys(c.topics ?? {})) if (!topics.has(t)) out.push(`${at}: unknown topic ${t}`)
    if (!c.forecasts?.length) out.push(`${at}: no forecast`)
    for (const x of c.forecasts ?? []) {
      if (!topics.has(x.topic)) out.push(`${at}: forecast for unknown topic ${x.topic}`)
      if (!(x.low >= 0)) out.push(`${at}: negative or missing views`)
      if (!(x.low <= x.middle && x.middle <= x.high)) out.push(`${at}: low, middle and high out of order`)
      if (!(x.expected >= 0) || !(x.expectedNoTrend >= 0)) out.push(`${at}: expected views missing`)
      if (!(x.videos >= 0)) out.push(`${at}: number of videos missing`)
    }
  }
  return out
}

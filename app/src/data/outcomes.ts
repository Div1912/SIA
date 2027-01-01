import type { ForecastFile } from './types'

/** What the creators' next videos really got. Loaded only when the envelope is opened. */
export interface Outcomes { version: 1; mode: 'sample' | 'real'; until: string; creators: Record<string, Record<string, number[]>> }

export async function loadOutcomes(file: ForecastFile): Promise<Outcomes> {
  const o = (await import('../../../forecasts/sample-outcomes.json')).default as unknown as Outcomes
  if (o.mode !== file.mode) throw new Error('The envelope belongs to another forecast file.')
  return o
}
/** Real views of her next n videos of that kind. Fewer when she posted fewer. */
export const nextVideos = (o: Outcomes, code: string, topic: string, kind: string, n: number) => (o.creators[code]?.[`${topic}/${kind}`] ?? []).slice(0, n)

import type { ForecastFile } from './types'

/** What the creators' next videos really got. Loaded only when the envelope is opened. */
export interface Outcomes { version: 1; mode: 'sample' | 'standin'; until: string; creators: Record<string, Record<string, number[]>> }

export async function loadOutcomes(file: ForecastFile): Promise<Outcomes> {
  const found = import.meta.glob<{ default: Outcomes }>('../../../forecasts/*-outcomes.json')
  const open = found[`../../../forecasts/${file.mode}-outcomes.json`]
  if (!open) throw new Error('There is no envelope for this forecast file.')
  const o = (await open()).default
  if (o.mode !== file.mode) throw new Error('The envelope belongs to another forecast file.')
  return o
}
/** Real views of her next n videos of that kind. Fewer when she posted fewer. */
export const nextVideos = (o: Outcomes, code: string, topic: string, kind: string, n: number) => (o.creators[code]?.[`${topic}/${kind}`] ?? []).slice(0, n)

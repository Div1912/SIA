import sample from '../../../forecasts/sample.json'
import { problems } from './check'
import type { ForecastFile } from './types'

/** The one place that chooses the forecast file. */
export function load(): { file: ForecastFile } | { bad: string[] } {
  const bad = problems(sample)
  return bad.length ? { bad } : { file: sample as unknown as ForecastFile }
}

export const longDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

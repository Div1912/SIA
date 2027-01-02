import sample from '../../../forecasts/sample.json'
import { problems } from './check'
import type { ForecastFile } from './types'

// The one place that chooses the forecast file. Stand-ins made by the model are used when they are there, invented ones when not.
const made = Object.values(import.meta.glob('../../../forecasts/standin.json', { eager: true, import: 'default' }))[0]

export function load(): { file: ForecastFile } | { bad: string[] } {
  const file = made ?? sample
  const bad = problems(file)
  return bad.length ? { bad } : { file: file as unknown as ForecastFile }
}

/** What the numbers on screen are, in one line. */
export const source = (f: ForecastFile) => (f.mode === 'sample' ? 'Sample creators. Not real results.' : 'Each creator is a mix of five real ones, so nobody can be picked out. Prices are simulated.')

export const longDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

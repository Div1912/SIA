import { expect, test } from 'vitest'
import sample from '../../../forecasts/sample.json'
import { problems } from './check'
import type { ForecastFile } from './types'

const copy = () => structuredClone(sample) as unknown as ForecastFile

test('the sample file is clean, marked sample and has 60 creators', () => {
  expect(problems(sample)).toEqual([])
  expect(sample.mode).toBe('sample')
  expect(sample.creators).toHaveLength(60)
})

test('bad files are refused', () => {
  const bad: [string, (f: ForecastFile) => void][] = [
    ['out of order', (f) => { f.creators[0]!.forecasts[0]!.low = 9e9 }],
    ['negative', (f) => { f.creators[0]!.forecasts[0]!.low = -1 }],
    ['repeated', (f) => { f.creators[1]!.code = f.creators[0]!.code }],
    ['unknown topic', (f) => { f.creators[0]!.topics = { nothing: 1 } }],
    ['no starting price', (f) => { f.creators[0]!.startPrice = 0 }],
    ['audit state', (f) => { (f.creators[0]!.audit as { state: string }).state = 'fraud' }],
    ['mode', (f) => { (f as { mode: string }).mode = 'demo' }],
    ['no forecast', (f) => { f.creators[0]!.forecasts = [] }],
  ]
  for (const [word, break_] of bad) {
    const f = copy()
    break_(f)
    expect(problems(f).join('; '), word).toContain(word)
  }
  expect(problems(null)).not.toEqual([])
})

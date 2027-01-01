// Makes forecasts/sample-outcomes.json: INVENTED results for the invented creators, so the envelope can be built.
// Nothing here is a result. Run: node scripts/make-sample-outcomes.mjs
import { readFileSync, writeFileSync } from 'node:fs'

const file = JSON.parse(readFileSync(new URL('../forecasts/sample.json', import.meta.url), 'utf8'))
let seed = 77
const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647)
const two = (n) => {
  const p = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, n))) - 1)
  return Math.round(n / p) * p
}
const draw = (f) => {
  const z = Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd())
  return two(f.middle * Math.exp((z * Math.log(z < 0 ? f.middle / f.low : f.high / f.middle)) / 1.2816))
}
const creators = Object.fromEntries(file.creators.map((c) => [c.code, Object.fromEntries(c.forecasts.map((f) => [`${f.topic}/${f.kind}`, [draw(f), draw(f), draw(f)]]))]))
writeFileSync(new URL('../forecasts/sample-outcomes.json', import.meta.url), JSON.stringify({ version: 1, mode: 'sample', note: 'INVENTED results. Not real.', until: '2019-09-02', creators }) + '\n')

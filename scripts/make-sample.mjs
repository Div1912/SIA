// Makes forecasts/sample.json: 60 INVENTED creators, so the app can be built before the model is ready.
// Nothing here is a result. Run: node scripts/make-sample.mjs
import { writeFileSync } from 'node:fs'

let seed = 2027
const rnd = () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const normal = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd())
const two = (n) => {
  const p = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, n))) - 1)
  return Math.round(n / p) * p
}
const price = (p) => {
  const s = p < 20000 ? 500 : p < 100000 ? 1000 : 5000
  return Math.max(s, Math.round(p / s) * s)
}

const topics = [
  ['skincare', 'skincare', 0.14], ['makeup', 'makeup', 0.03], ['student', 'student life', 0.06],
  ['fitness', 'fitness', 0.11], ['food', 'food', 0.02], ['coffee', 'coffee', 0.12], ['tech', 'phones and gadgets', -0.04],
  ['gaming', 'gaming', 0.08], ['money', 'money', 0.05], ['travel', 'travel', -0.09], ['fashion', 'fashion', 0.01],
  ['home', 'home and decor', 0.0], ['fairness', 'fairness products', -0.12], ['betting', 'betting', -0.02],
].map(([id, name, growth]) => ({ id, name, growth, low: +(growth - 0.15).toFixed(2), high: +(growth + 0.18).toFixed(2), proven: false }))

const homes = [
  ...Array(16).fill('skincare'), ...Array(9).fill('student'), ...Array(5).fill('makeup'), ...Array(5).fill('fitness'),
  ...Array(4).fill('food'), ...Array(4).fill('coffee'), ...Array(5).fill('tech'), ...Array(4).fill('gaming'),
  ...Array(3).fill('money'), ...Array(2).fill('travel'), ...Array(2).fill('fashion'), 'home',
]
const second = { skincare: 'makeup', student: 'skincare', makeup: 'skincare', fitness: 'food', food: 'coffee', coffee: 'food', tech: 'gaming', gaming: 'tech', money: 'student', travel: 'food', fashion: 'makeup', home: 'food' }
const kinds = ['tutorial', 'review', 'haul', 'vlog', 'explainer']

const order = homes.map((h) => [rnd(), h]).sort((a, b) => a[0] - b[0]).map((x) => x[1])
const creators = order.map((home, i) => {
  const usual = two(Math.exp(Math.log(70000) + normal() * 0.95))
  const main = +(0.5 + rnd() * 0.35).toFixed(2)
  const share = { [home]: main, [second[home]]: +((1 - main) * 0.7).toFixed(2) }
  if (home === 'skincare' && i % 7 === 0) share.fairness = 0.2
  const spread = 0.35 + rnd() * 0.5
  const one = (topic, kind, videos, lift) => {
    const growth = topics.find((t) => t.id === topic).growth
    const wide = spread * (videos < 8 ? 1.35 : 1)
    const middle = two(usual * lift)
    const base = middle * Math.exp((wide * wide) / 2)
    return { topic, kind, videos, liftOnUsual: +lift.toFixed(2), low: two(middle * Math.exp(-1.28 * wide)), middle, high: two(middle * Math.exp(1.28 * wide)), expected: two(base * (1 + growth / 3)), expectedNoTrend: two(base) }
  }
  const forecasts = []
  for (const [topic, s] of Object.entries(share)) {
    if (topic === 'fairness') continue
    const n = Math.max(3, Math.round(40 * s))
    forecasts.push(one(topic, 'any', n, Math.exp(normal() * 0.12)))
    const k = kinds[Math.floor(rnd() * kinds.length)]
    forecasts.push(one(topic, k, Math.max(2, Math.round(n * (0.15 + rnd() * 0.5))), Math.exp(0.1 + normal() * 0.22)))
  }
  const state = i % 11 === 3 ? 'check' : i % 13 === 5 ? 'thin' : 'clear'
  const rising = i % 9 === 2 && state === 'clear'
  return {
    code: `C${String(i + 1).padStart(3, '0')}`,
    followers: two(rising ? usual * (0.5 + rnd() * 0.3) : usual * Math.exp(0.9 + normal() * 0.7)),
    topics: share,
    usualViews: usual,
    forecasts,
    trustFactor: 1,
    audit: {
      state,
      note: state === 'check' ? 'their last two videos jumped with no more likes than usual' : state === 'thin' ? 'they have posted only a few videos lately' : '',
      proven: false,
      oneVideo: false,
    },
    rising: { is: rising, proven: rising, ratio: rising ? +(1.5 + rnd() * 0.8).toFixed(1) : 1 },
    // For the tests only: what a manager might type. The app never shows a price of its own.
    startPrice: price(72000 * (usual / 100000) ** 0.9 * Math.exp(normal() * 0.35)),
  }
})

// One case built on purpose, so the "where they disagreed" line can be tested:
// a strong price, a growing topic, and numbers that need a check.
const fight = creators.find((c) => c.audit.state === 'check' && c.topics.skincare > 0.5)
fight.startPrice = price(fight.usualViews * 0.32)

// Prices go to the tests, never into the forecast file.
const typed = Object.fromEntries(creators.map((c) => [c.code, c.startPrice]))
for (const c of creators) delete c.startPrice
writeFileSync(new URL('../app/src/test-prices.json', import.meta.url), JSON.stringify(typed) + '\n')

const file = { version: 1, mode: 'sample', note: 'INVENTED numbers for building the app. Not real creators and not results.', today: '2019-08-05', haircut: 0.85, correlation: 0, topics, creators }
writeFileSync(new URL('../forecasts/sample.json', import.meta.url), JSON.stringify(file, null, 1) + '\n')
console.log(creators.length, 'invented creators written')

// Reads rupees from the manager's own words. The language model never does this.

export interface Amount {
  rupees: number
  start: number
  end: number
}

const WORDS: Record<string, number> = {
  aadha: 0.5, half: 0.5, ek: 1, one: 1, dedh: 1.5, do: 2, two: 2, dhai: 2.5, teen: 3, three: 3, char: 4, chaar: 4, four: 4,
  paanch: 5, panch: 5, five: 5, chhe: 6, chhah: 6, che: 6, six: 6, saat: 7, seven: 7, aath: 8, eight: 8, nau: 9, nine: 9,
  das: 10, dus: 10, ten: 10, barah: 12, twelve: 12, pandrah: 15, fifteen: 15, bees: 20, twenty: 20, pachees: 25, tees: 30,
  thirty: 30, chalis: 40, forty: 40, pachas: 50, fifty: 50, sattar: 70, assi: 80, eighty: 80, nabbe: 90, ninety: 90,
}
const UNITS: [RegExp, number][] = [
  [/^(?:crores?|cr)\b/i, 1e7],
  [/^(?:lakhs?|lacs?|lkh|l)\b/i, 1e5],
  [/^(?:millions?|mn)\b/i, 1e6],
  [/^(?:k|thousand|hazaa?r)\b/i, 1e3],
]
// Words that mean the number counts something other than rupees.
const NOT_MONEY = /^\s*(?:\+\s*)?(?:followers?|subs(?:cribers?)?|students?|people|log|users|customers|views?|creators?|videos?|reels?|posts?|days?|din|weeks?|months?|years?|%|percent|minutes?)\b/i
const NUMBER = String.raw`\d+(?:,\d+)*(?:\.\d+)?`

/** Every rupee amount in the text, in order. */
export function amounts(text: string): Amount[] {
  const out: Amount[] = []
  const re = new RegExp(String.raw`(₹|\brs\.?|\binr\b)?\s*(${NUMBER}|\b(?:${Object.keys(WORDS).join('|')})\b)(\s*(?:a|an)\b)?\s*`, 'gi')
  for (const m of text.matchAll(re)) {
    const sign = !!m[1]
    const word = m[2]!.toLowerCase()
    const isWord = word in WORDS
    const n = isWord ? WORDS[word]! : Number(word.replace(/,/g, ''))
    const start = m.index + (m[0].length - m[0].trimStart().length)
    const after = m.index + m[0].length
    const rest = text.slice(after)
    const unit = UNITS.find(([r]) => r.test(rest))
    const size = unit ? rest.match(unit[0])![0].length : 0
    if (isWord && !unit) continue
    if (NOT_MONEY.test(rest.slice(size))) continue
    // "Creator 12" and "C012" are people, not prices.
    if (/(?:creators?|no\.?|number|#|\bc)\s*$/i.test(text.slice(0, start)) && !sign && !unit) continue
    if (/[a-z]$/i.test(text.slice(0, start)) && !sign) continue
    if (unit) out.push({ rupees: Math.round(n * unit[1]), start, end: after + size })
    else if (sign || n >= 1000) out.push({ rupees: Math.round(n), start, end: after })
  }
  return out
}

/** A number like "1.2" with no unit, which could be lakh. Worth one short question. */
export function unclear(text: string): number | null {
  const m = text.match(/(?<![\d.,#₹])(?<!\b(?:creators?|c|no\.?)\s*)(\d{1,2}\.\d{1,2}|\d{1,2})(?![\d.,%])(?!\s*(?:l|lakhs?|lacs?|k|cr|crores?)\b)/i)
  if (!m || NOT_MONEY.test(text.slice(m.index! + m[0].length))) return null
  return Number(m[1])
}

/** ₹1,20,000 */
export function rupees(n: number): string {
  const r = Math.round(n)
  return `${r < 0 ? 'minus ' : ''}₹${Math.abs(r).toLocaleString('en-IN')}`
}

/** 4.8 lakh, 1.2 crore, 45,000 */
export function views(n: number): string {
  if (!Number.isFinite(n)) return 'not known'
  const a = Math.abs(n)
  const short = (x: number) => String(Number(x >= 100 ? x.toFixed(0) : x.toPrecision(2)))
  if (a >= 9_950_000) return `${short(n / 1e7)} crore`
  if (a >= 99_500) return `${short(n / 1e5)} lakh`
  if (a >= 1000) return (Math.round(n / 1000) * 1000).toLocaleString('en-IN')
  return String(Math.round(n))
}

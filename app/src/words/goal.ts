// Turns a goal into topic ids with a word table. The language model may only choose from the same ids.

const TABLE: [RegExp, string[]][] = [
  [/\b(sunscreen|spf|skin ?care|serum|moistur\w+|face ?wash|acne|dermat\w+)\b/i, ['skincare']],
  [/\b(make ?up|lipsticks?|kajal|foundation|beauty|cosmetics?)\b/i, ['makeup', 'skincare']],
  [/\b(students?|college|campus|hostel|exams?|freshers?|teens?)\b/i, ['student']],
  [/\b(gym|fitness|workout|protein|yoga|running|sports?|shoes)\b/i, ['fitness']],
  [/\b(coffee|cold ?brew|chai|tea)\b/i, ['coffee', 'food']],
  [/\b(food|snacks?|restaurants?|recipes?|biscuits?|namkeen|masala)\b/i, ['food']],
  [/\b(phones?|laptops?|ear ?buds?|headphones?|gadgets?|chargers?|apps?)\b/i, ['tech']],
  [/\b(gam(?:e|es|ing|ers?)|keyboards?|consoles?|esports?)\b/i, ['gaming', 'tech']],
  [/\b(finance|upi|sip|mutual funds?|invest\w*|savings?|bank\w*|credit|insurance)\b/i, ['money']],
  [/\b(travel|hotels?|flights?|trips?|luggage|backpacks?)\b/i, ['travel']],
  [/\b(fashion|clothes|clothing|kurt[ai]s?|jeans|sneakers|jewell?ery|sarees?)\b/i, ['fashion']],
  [/\b(home|furniture|decor|kitchen|lamps?|mattress\w*)\b/i, ['home']],
]
/** Topics a careful manager would not want beside this goal. Said out loud as an assumption. */
const AVOID_WITH: Record<string, string[]> = { skincare: ['fairness'], makeup: ['fairness'], student: ['betting'], money: ['betting'], gaming: ['betting'] }
const AVOIDABLE: [RegExp, string][] = [
  [/fair(?:ness)?|whitening/i, 'fairness'],
  [/bett?ing|gambl\w+|satta|crypto/i, 'betting'],
  [/makeup/i, 'makeup'], [/gaming|games/i, 'gaming'], [/travel/i, 'travel'], [/food/i, 'food'], [/fashion/i, 'fashion'],
]

export interface Goal {
  topics: string[]
  /** The topic the product itself is about. Others describe the people. */
  main: string | null
  avoid: string[]
  /** What we worked out without being told, in plain words. */
  assumed: string[]
  text: string
}

export function readAvoid(text: string): string[] {
  const out: string[] = []
  const no = /(?:\b(?:avoid|without|exclude|skip(?: anyone who did)?|no(?! (?:budget|limit|rush|idea|problem|need)))\b)([^.;]*)|([\w\s]{2,24}?)\s*(?:wale|waale|wali)?\s*(?:mat lena|nahi chahiye|nahi|mat)\b/gi
  for (const m of text.matchAll(no)) for (const [r, id] of AVOIDABLE) if (r.test(m[1] ?? m[2] ?? '') && !out.includes(id)) out.push(id)
  return out
}

export function readGoal(text: string, known: (id: string) => boolean): Goal {
  const said = readAvoid(text)
  const plain = text.replace(/\b(?:avoid|without|exclude|skip)\b[^.;,]*/gi, ' ')
  const hits = TABLE.filter(([r]) => r.test(plain))
  const topics = [...new Set(hits.flatMap(([, ids]) => ids))].filter((id) => known(id) && !said.includes(id))
  const product = hits.find(([, ids]) => ids[0] !== 'student')
  const main = product?.[1].find((id) => topics.includes(id)) ?? topics[0] ?? null
  const added = [...new Set(topics.flatMap((t) => AVOID_WITH[t] ?? []))].filter((id) => known(id) && !said.includes(id) && !topics.includes(id))
  return { topics, main, avoid: [...said.filter(known), ...added], assumed: added, text: text.trim() }
}

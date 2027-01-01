import { expect, test } from 'vitest'
import { read, type Context } from './read'

const topics = ['skincare', 'makeup', 'student', 'fitness', 'food', 'coffee', 'tech', 'gaming', 'money', 'travel', 'fashion', 'home', 'fairness', 'betting']
const before: Context = { known: (t) => topics.includes(t), hasPlan: false, plan: [], last: null }
const after: Context = { ...before, hasPlan: true, plan: ['C007', 'C014', 'C012', 'C008', 'C003'], last: 'C012' }
const short = (t: string, c = after) =>
  read(t, c).map((a) =>
    a.do === 'set_goal' ? `goal ${a.goal.topics.join('+')}${a.goal.avoid.length ? ` not ${a.goal.avoid.join('+')}` : ''}`
      : a.do === 'set_budget' ? `budget ${a.rupees}`
      : a.do === 'change_budget' ? `budget by ${a.percent ? `${a.percent}%` : a.by}`
      : a.do === 'set_quote' ? `quote ${a.code} ${a.total} ${a.videos ?? '?'}`
      : a.do === 'swap' ? `swap ${a.out} ${a.in}`
      : a.do === 'avoid_topic' ? `avoid ${a.topic}`
      : a.do === 'ask' ? `ask ${a.code} ${a.number}`
      : a.do === 'cannot' ? `cannot ${a.why}`
      : 'code' in a ? `${a.do} ${a.code}` : a.do)

test.each<[string, string[]]>([
  ['We are launching a sunscreen for college students and we have ₹10 lakh.', ['goal skincare+student not fairness+betting', 'budget 1000000']],
  ['sunscreen launch hai, college students, 10 lakh. kya karu', ['goal skincare+student not fairness+betting', 'budget 1000000']],
  ['Launching filter coffee in Chennai for office goers, 5 lakh', ['goal coffee+food', 'budget 500000']],
  ['need something viral but not cringe', ['goal ']],
  ['budget keyboard for gamers, ₹8,00,000 budget, avoid gambling', ['goal gaming+tech not betting', 'budget 800000']],
  ['insulin pump for retired farmers, 10 lakh', ['goal ', 'budget 1000000']],
])('first message: %s', (t, want) => expect(short(t, before)).toEqual(want))

const videos = { about: 'videos', code: 'C047', total: 250000, plan: 2 } as const
const lakh = { about: 'lakh', code: 'C012', number: 1.2 } as const
test.each([
  ['one', videos, ['quote C047 250000 1']], ['all 2', videos, ['quote C047 250000 2']], ['both', videos, ['quote C047 250000 2']],
  ['for 2 videos', videos, ['quote C047 250000 2']], ['1', videos, ['quote C047 250000 1']], ['Cut the budget to ₹6,00,000', videos, ['budget 600000']],
  ['yes', lakh, ['quote C012 120000 ?']], ['haan', lakh, ['quote C012 120000 ?']], ['no, 12000', lakh, ['quote C012 12000 ?']],
] as const)('answer: %s', (t, asked, want) => expect(short(t, { ...after, asked })).toEqual(want))

test.each<[string, string[]]>([
  ['Why not this creator? Creator 8', ['why_not C008']],
  ['Why not this creator?', ['why_not C012']],
  ['Why not Creator 8?', ['why_not C008']],
  ['why not Creator 8 yaar, boss loves her', ['why_not C008']],
  ['Cut the budget to ₹6,00,000', ['budget 600000']],
  ['budget 6 lakh ho gaya', ['budget 600000']],
  ['Cut budget by 20%', ['budget by -20%']],
  ['increase it by 2 lakh', ['budget by 200000']],
  ['Cut to 6 lakh, drop the biggest, keep her', ['budget 600000', 'remove C007', 'lock C012']],
  ['Cut to 6 lakh, drop the biggest, keep Creator 3', ['budget 600000', 'remove C007', 'lock C003']],
  ['Creator 12 is saying 1.2L final. le lu?', ['quote C012 120000 ?']],
  ['Creator 12 says 1.2', ['ask C012 1.2']],
  ['she wants 2 videos for 90k', ['quote C012 90000 2']],
  ['1.2L includes 2 videos + ad rights 30 days', ['quote C012 120000 2', 'cannot ad_rights']],
  ['is she fake? numbers look off', ['check_numbers C012', 'check_numbers C012']],
  ['ok lock these 4, baaki tum dekho', ['lock C007', 'lock C014', 'lock C012', 'lock C008', 'rest_to_you']],
  ['how sure are you', ['how_sure null']],
  ['remove Creator 7 and Creator 14', ['remove C007', 'remove C014']],
  ['swap Creator 7 for Creator 30', ['swap C007 C030']],
  ['use Creator 30 instead of Creator 7', ['swap C007 C030']],
  ['gaming wale mat lena', ['avoid gaming']],
  ['there is no budget limit', ['cannot unknown']],
  ['undo', ['undo']],
  ['approve', ['approve']],
  ['what is the weather', ['cannot unknown']],
])('later message: %s', (t, want) => expect(short(t)).toEqual(want))

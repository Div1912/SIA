import { expect, test } from 'vitest'
import { codes } from './codes'
import { amounts, rupees, unclear, views } from './money'

const first = (t: string) => amounts(t)[0]?.rupees ?? null

test.each<[string, number | null]>([
  ['budget ₹10,00,000', 1000000], ['10 lakh', 1000000], ['7.5 lakhs', 750000], ['10L budget', 1000000], ['1.5 crore', 15000000],
  ['Rs 6,00,000', 600000], ['INR 750000', 750000], ['budget of 5,00,000', 500000], ['80k for this', 80000],
  ['₹10,00,000 budget, creators with 50k followers', 1000000], ['₹5,00,000, creators above 1 lakh followers', 500000],
  ['Reach 5 lakh students with ₹2,00,000', 200000], ['she wants 1.2L final', 120000], ['1,20,000 per video', 120000],
  ['120000', 120000], ['₹1.2 lakh', 120000], ['rs.95000 last', 95000], ['paanch lakh ka budget', 500000], ['das lakh', 1000000],
  ['dedh lakh', 150000], ['9.4L', 940000], ['₹ 4 Lakhs', 400000], ['sunscreen for college students', null], ['1.2', null],
  ['2 videos for 90k', 90000], ['10 lac', 1000000], ['half a million rupees', 500000], ['₹6 lakh se kam', 600000],
  ['Cut the budget to ₹6,00,000', 600000], ['budget 6 lakh ho gaya', 600000], ['Creator 12 is saying 1.2L final', 120000],
  ['why not Creator 8', null], ['use 12 creators', null], ['cut budget by 20%', null], ['C012 ne 85 hazaar bola', 85000],
])('money: %s', (t, want) => expect(first(t)).toBe(want))

test.each<[string, string[]]>([
  ['why not Creator 12', ['C012']], ['creator_12 and Creator 5', ['C012', 'C005']], ['Creator-12', ['C012']], ['why not C012', ['C012']],
  ['creator no 12', ['C012']], ['swap #12', ['C012']], ['creators 12 and 15', ['C012', 'C015']], ['Creator 12 is saying 1.2L final', ['C012']],
  ['use 12 creators', []], ['creators 12 and 90k', ['C012']],
])('codes: %s', (t, want) => expect(codes(t)).toEqual(want))

test('a bare number that could be lakh is unclear', () => {
  expect(unclear('Creator 12 says 1.2')).toBe(1.2)
  expect(unclear('Creator 12 says 1.2L')).toBe(null)
  expect(unclear('2 videos')).toBe(null)
})

test('numbers are written the Indian way', () => {
  expect([1000000, 94000, 15000000, 0, 119999.6].map(rupees)).toEqual(['₹10,00,000', '₹94,000', '₹1,50,00,000', '₹0', '₹1,20,000'])
  expect(rupees(-0.4)).toBe('₹0')
  expect([999, 186000, 999999, 2450000, 45200, 12500000].map(views)).toEqual(['999', '1.9 lakh', '10 lakh', '25 lakh', '45,000', '1.3 crore'])
  expect(views(NaN)).toBe('not known')
})

test('more ways of saying money', () => {
  const one = (t: string) => amounts(t).map((a) => a.rupees)
  expect(one('1 lakh 50 thousand')).toEqual([150_000])
  expect(one('one and a half lakh')).toEqual([150_000])
  expect(one('sadhe teen lakh')).toEqual([350_000])
  expect(one('₹.5 lakh')).toEqual([50_000])
  expect(one('2 lakh more')).toEqual([200_000])
  expect(one('1 more small creator')).toEqual([])
})

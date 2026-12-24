import { describe, expect, it } from 'vitest'
import { NO_ANSWERS } from './answers.ts'
import { doubtsOf, withAnswer, type Doubt } from './doubts.ts'
import { paste, randomOf, target, type Pasted } from './test-sheet.ts'

// Whole columns as one worksheet writes them: what is read before anybody answers is what was meant, and with the
// right answers everything is.

type Order = 'day' | 'month' | 'year'
const two = (n: number): string => String(n).padStart(2, '0')

function dayAs(day: string, order: Order, sign: string, isShort: boolean): string {
  const [full = '', month = '', date = ''] = day.split('-')
  const year = isShort ? full.slice(2) : full
  if (order === 'day') return [date, month, year].join(sign)
  return (order === 'month' ? [month, date, year] : [year, month, date]).join(sign)
}

function numberAs(value: number, decimalSign: '.' | ','): string {
  const [whole = '', part] = String(value).split('.')
  const grouped = whole.replace(/\B(?=(?:\d{3})+$)/gu, decimalSign === '.' ? ',' : '.')
  return part === undefined ? grouped : `${grouped}${decimalSign}${part}`
}

const values = ({ rows }: Pasted): readonly unknown[] =>
  rows.map(({ cells: { one } }) => (one?.kind === 'value' ? one.value : null))

/** Read before an answer, and after all of them. */
function check(
  texts: readonly string[],
  truth: readonly unknown[],
  rule: Parameters<typeof target>[2],
  right: (doubt: Doubt) => string,
): number {
  const cells = texts.map((text) => [text])
  const targets = [target('one', 'One', rule)]
  const before = paste(cells, targets)
  values(before).forEach((value, i) => {
    if (value !== null) expect(value, JSON.stringify(texts)).toBe(truth[i])
  })
  const answers = before.doubts.reduce(
    (all, doubt) => withAnswer(all, doubt, right(doubt) as never),
    NO_ANSWERS,
  )
  expect(values(paste(cells, targets, answers)), JSON.stringify(texts)).toEqual(truth)
  return before.doubts.length
}

describe('a column that is written in one way', () => {
  it('of days is never read as other days', () => {
    const random = randomOf(6)
    let asked = 0
    for (let run = 0; run < 3000; run += 1) {
      const order = (['day', 'month', 'year'] as const)[random(3)] ?? 'day'
      const isShort = random(2) === 0
      const sign = ['.', '/', '-', ' '][random(order === 'year' && !isShort ? 3 : 4)] ?? '.'
      const days = Array.from(
        { length: 1 + random(4) },
        () => `20${two(random(40))}-${two(1 + random(12))}-${two(1 + random(28))}`,
      )
      const texts = days.map((day) => dayAs(day, order, sign, isShort))
      asked += check(texts, days, { type: 'date' }, (doubt) =>
        // One that makes the same days is not offered beside it.
        doubt.kind === 'date_order' && doubt.options.some((one) => one.order === order)
          ? order
          : 'day',
      )
    }
    expect(asked).toBeGreaterThan(1000)
  })

  it('of numbers is never read as other numbers', () => {
    const random = randomOf(5)
    let asked = 0
    for (let run = 0; run < 3000; run += 1) {
      const sign = random(2) === 0 ? '.' : ','
      const numbers = Array.from(
        { length: 1 + random(4) },
        () => random(3_000_000) / ([1, 10, 100, 1000][random(4)] ?? 1),
      ).map((one) => Number(one.toFixed(2)))
      const rule = { type: 'number', decimals: 2 }
      asked += check(
        numbers.map((one) => numberAs(one, sign)),
        numbers,
        rule,
        () => sign,
      )
    }
    expect(asked).toBeGreaterThan(500)
  })

  it('of shares is not read before somebody says that they are', () => {
    const random = randomOf(4)
    for (let run = 0; run < 1000; run += 1) {
      const percent = Array.from({ length: 1 + random(4) }, () => random(101))
      const texts = percent.map((one) => String(one / 100).replace('.', ','))
      check(texts, percent, { type: 'number', unit: '%', decimals: 0 }, () => 'share')
    }
  })
})

it('changes nothing it is given', () => {
  const rows = Object.freeze([
    Object.freeze({ row: 1, cells: Object.freeze(['12.08.2026']), isBlank: false }),
  ])
  const column = { path: 'one', at: 0, rule: { type: 'date', required: false }, key: undefined }
  const answers = Object.freeze({ ...NO_ANSWERS, dateOrder: Object.freeze({}) })
  const [doubt] = doubtsOf(rows, [column], answers, { locale: 'en', today: '2026-12-24' }).doubts
  if (doubt?.kind !== 'date_order') throw new Error('nothing is asked')
  expect(withAnswer(answers, doubt, 'day').dateOrder).toEqual({ one: 'day' })
  expect(answers.dateOrder).toEqual({})
})

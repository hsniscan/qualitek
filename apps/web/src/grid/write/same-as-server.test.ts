// @vitest-environment node
import { describe, expect, it } from 'vitest'
import {
  errorsOf,
  thing,
  update,
  valuesOf,
} from '../../../../../libs/engine/tests/records/made-up.ts'
import { pick, randomFrom } from '../../../../../libs/engine/tests/records/random.ts'
import type { CellRule } from './cell-rule.ts'
import { editText } from './edit-text.ts'
import { readCell, withoutGuess, type CellValue } from './read-cell.ts'
import { withoutUnseenEnds } from './unseen.ts'

// The page and the server must say the same of every value (decision 0024, section 2): here the reader
// is held against the check of a whole request, on the made-up record type of the engine's own tests.

const COLOURS = [
  { id: 'red', label: { tr: 'Kırmızı' }, active: true },
  { id: 'blue', label: { tr: 'Mavi' }, active: true },
  { id: 'old', label: { tr: 'Eski' }, active: false },
]
/** The fields of the made-up type, as a view would describe them. */
const RULES: Readonly<Record<string, CellRule>> = {
  mark: { type: 'text', required: true, inKey: true },
  size: { type: 'text', required: false },
  remark: { type: 'long_text', required: false },
  code: { type: 'text', required: false, pattern: '^[A-ZÇĞİÖŞÜ]{2,4}-\\d+$' },
  weight: { type: 'number', required: false, min: 0, max: 100, decimals: 2 },
  any_number: { type: 'number', required: false },
  day: { type: 'date', required: false },
  sure: { type: 'boolean', required: false },
  colour: { type: 'choice', required: false, options: COLOURS },
  colours: { type: 'choice', required: false, many: true, options: COLOURS },
  span: { type: 'range', required: false, decimals: 1 },
}
const CONTEXT = { locale: 'tr', today: '2026-12-23' } as const

const isRefused = (answer: unknown): answer is string =>
  typeof answer === 'string' && answer.startsWith('!')

/** What the server stores of a value, or why it does not. */
function onServer(field: string, value: unknown): unknown {
  const answer = update({ [field]: value })
  const [error] = errorsOf(answer)
  if (error !== undefined) return `!${error.code}`
  // What does not change is not written.
  const asked = valuesOf(answer).asked[field]
  return asked ?? null
}

function inPage(field: string, text: string): unknown {
  const rule = RULES[field]
  if (rule === undefined) throw new Error(field)
  const cell = withoutGuess(readCell(text, rule, CONTEXT))
  if (cell.kind === 'lookup') throw new Error('a lookup')
  return cell.kind === 'value' ? cell.value : `!${cell.code}`
}

it('describes the fields as the engine compiles them', () => {
  for (const [name, rule] of Object.entries(RULES)) {
    const field = thing.fields.get(name)
    expect(field?.type, name).toBe(rule.type)
    for (const limit of ['min', 'max', 'decimals'] as const) {
      if (rule[limit] !== undefined) expect(field, name).toMatchObject({ [limit]: rule[limit] })
    }
  }
})

const random = randomFrom(20261223)
const whole = (n: number): number => Math.floor(random() * n)
const two = (n: number): string => String(n).padStart(2, '0')

function someNumber(): number {
  const size = pick(random, [1, 10, 101, 5_000, 2e7])
  return Number(((random() - 0.2) * size).toFixed(pick(random, [0, 1, 2, 3, 6])))
}
/** Also days that are none. */
function someDay(): string {
  const year = pick(random, [1899, 1900, 2024, 2026, 2100, 2200, 2201])
  return `${String(year)}-${two(1 + whole(13))}-${two(1 + whole(31))}`
}
const someColour = (): string => pick(random, ['red', 'blue', 'old'])

const MADE: Readonly<Record<string, () => CellValue>> = {
  weight: someNumber,
  any_number: someNumber,
  day: someDay,
  sure: () => random() < 0.5,
  colour: someColour,
  colours: () => Array.from({ length: 1 + whole(3) }, someColour),
  span: () => ({ from: someNumber(), to: someNumber() }),
}

describe('what somebody types of a value', () => {
  it.each(Object.entries(MADE))(
    '%s: is taken and refused as the value is on the server',
    (field, make) => {
      const seen = new Set<string>()
      for (let i = 0; i < 2_000; i += 1) {
        const value = make()
        const text = editText(value, RULES[field] ?? { type: '', required: false }, 'tr')
        const answer = onServer(field, value)
        const read = inPage(field, text)
        const said = `${text} of ${JSON.stringify(value)}`
        // "12,345" where two decimals are kept: both refuse it, and the page has the better reason.
        if (read === '!ambiguous_number') expect(isRefused(answer), said).toBe(true)
        else expect(read, said).toEqual(answer)
        seen.add(isRefused(answer) ? answer : 'stored')
      }
      // The comparison is worth nothing if every value is taken or every one refused.
      expect(seen.has('stored')).toBe(true)
      expect(seen.size > 1).toBe(!['any_number', 'sure'].includes(field))
    },
  )
})

/** Pieces that mean something to one kind of cell or another, and some that mean trouble. */
const PIECES = [
  ...['1', '2', '12', '000', '2026', '.', ',', '/', '-', ' ', '  ', '%', '"', 'in', 'mm', 'e', 'E'],
  ...[
    'a',
    'W',
    'AB',
    'İ',
    'ı',
    'ş',
    'S\u0327',
    '½',
    'Mavi',
    'eski',
    'Ara',
    'ile',
    ';',
    '(',
    '23.12',
    '1 ile 5',
  ],
  ...['\n', '\r\n', '\t', '\u00a0', '\u200b', '\u200d', '\ufeff', '\u202e', '\u0000', '\ud800'],
  ...['👷', '⚠\ufe0f', '\u2212', '\u3164', '\\'],
]
const someText = (): string => Array.from({ length: whole(7) }, () => pick(random, PIECES)).join('')

describe('any text at all', () => {
  it('a text is stored, emptied and refused as the server does', () => {
    const codes = new Set<string>()
    let cleaned = 0
    for (let i = 0; i < 20_000; i += 1) {
      const typed = someText()
      const field = pick(random, ['mark', 'size', 'remark', 'code'])
      const read = inPage(field, typed)
      // What nobody sees at the ends is not sent; what the server takes as it was typed is the same without that.
      const sent = withoutUnseenEnds(typed)
      const answer = onServer(field, sent)
      const asTyped = onServer(field, typed)
      if (answer !== asTyped) {
        expect(asTyped, JSON.stringify([field, typed])).toBe('!invisible_character')
        cleaned += 1
      }
      expect(read, JSON.stringify([field, typed])).toEqual(answer)
      if (isRefused(answer)) codes.add(answer)
    }
    expect(cleaned).toBeGreaterThan(100)
    expect([...codes].toSorted()).toEqual(['!invisible_character', '!pattern', '!required'])
  })

  it('gives a value the server stores as it is, or a code; it never throws', () => {
    const stored = new Set<string>()
    for (let i = 0; i < 40_000; i += 1) {
      const typed = someText()
      const field = pick(random, Object.keys(MADE))
      const value = inPage(field, typed)
      if (isRefused(value)) continue
      expect(onServer(field, value), JSON.stringify([field, typed])).toEqual(value)
      if (value !== null) stored.add(field)
    }
    expect([...stored].toSorted()).toEqual(Object.keys(MADE).toSorted())
  })
})

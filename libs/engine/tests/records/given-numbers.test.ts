// Numbers the program gives and a file brings with it (decision 0034 §3): how they are read, and where the counter stands
// afterwards. A counter that stays behind a number keeps every new record of the type out.
import { describe, expect, it } from 'vitest'
import { compileRecords } from '../../src/index.ts'
import type { NumberPattern } from '../../src/index.ts'
import { countedIn } from '../../src/records/model/number-pattern.ts'
import { giveNumbers } from '../../src/records/write/keys.ts'
import type { SettledRow } from '../../src/records/write/settled-row.ts'
import { change, DEFINITION } from '../support.ts'
import { create, f, id, told, update, valuesOf } from './made-up.ts'

const PATTERN: NumberPattern = { prefix: 'NO-', digits: 3, suffix: '' }

describe('the number in a text', () => {
  it.each([
    ['NO-008', 8],
    ['no-008', 8],
    ['NO\u2011008', 8],
    ['NO\u2013008', 8],
    ['NO-7', 7],
    ['NO-0000000000007', 7],
    ['NO-1200', 1200],
    ['NO-000', 0],
    ['NO-999999999', 999_999_999],
    // nobody has counted so far
    ['NO-1000000000', null],
    ['P-12', null],
    ['NO-', null],
    ['NO-12A', null],
    ['NO-1.5', null],
    ['NO--5', null],
    ['ANO-5', null],
    ['', null],
  ])('%s', (text, n) => {
    expect(countedIn(PATTERN, text)).toBe(n)
  })

  it('stands between what is before and behind it', () => {
    const own = { prefix: 'İ', digits: 1, suffix: '/A' }
    expect(countedIn(own, 'i12/a')).toBe(12)
    expect(countedIn(own, 'i12')).toBeNull()
    expect(countedIn({ prefix: '', digits: 1, suffix: '' }, '12')).toBe(12)
    expect(countedIn({ prefix: 'A/', digits: 1, suffix: '/A' }, 'A/A')).toBeNull()
  })
})

const MODEL = compileRecords(
  change(DEFINITION, {
    at: ['record_types', 'note'],
    set: {
      ...{ label: { tr: 'x', en: 'x' }, module: 'jobs', key: ['no'] },
      fields: { no: f('sequence', { pattern: 'NO-{000}' }), words: f('text') },
    },
  }),
).types.get('note')
if (MODEL === undefined) throw new Error('no type')
const note = MODEL

const rowsOf = (texts: readonly (string | null)[]): readonly SettledRow[] =>
  texts.map(
    (no, i) =>
      ({
        ...{ op: 'create', id: id(i + 1), model: note },
        write: { data: no === null ? {} : { no } },
      }) as unknown as SettledRow,
  )
function given(
  texts: readonly (string | null)[],
  counter: number,
): readonly [readonly (string | undefined)[], number | undefined] {
  const { numbers, next } = giveNumbers(rowsOf(texts), new Map([['note.no', counter]]))
  return [[...numbers.values()].map((one) => one['no']), next.get('note.no')]
}

describe('the counter', () => {
  it.each<[string, readonly (string | null)[], number, readonly (string | undefined)[], number]>([
    ['goes behind the greatest', ['NO-007', 'NO-003'], 1, [undefined, undefined], 8],
    ['never goes back', ['NO-003'], 50, [undefined], 50],
    ['stays where another pattern is brought', ['P-12'], 4, [undefined], 4],
    [
      'gives behind what is brought after it',
      [null, 'NO-5', null],
      5,
      ['NO-006', undefined, 'NO-007'],
      8,
    ],
    ['gives as ever without any', [null, null], 1, ['NO-001', 'NO-002'], 3],
  ])('%s', (_what, texts, counter, numbers, next) => {
    expect(given(texts, counter)).toEqual([numbers, next])
  })
})

describe('a request', () => {
  const upload = { loads: true, gives: new Set(['thing_seq']) }
  const raw = { thing_seq: 'T-007' }
  it('brings it only where an upload says so, and only for a new record', () => {
    expect(told(create(raw))).toEqual(['thing_seq: field_read_only'])
    expect(told(create(raw, { loads: true }))).toEqual(['thing_seq: field_read_only'])
    expect(valuesOf(create(raw, upload)).data).toMatchObject(raw)
    expect(told(update(raw, {}, upload))).toEqual(['thing_seq: field_read_only'])
  })
  it.each([
    ['none', {}, 'required'],
    ['blank', { thing_seq: '  ' }, 'required'],
    ['no text', { thing_seq: 7 }, 'wrong_type'],
    ['what nobody sees', { thing_seq: 'T-\u200b7' }, 'invisible_character'],
  ])('%s is no number', (_what, values, code) => {
    expect(told(create(values, upload))).toEqual([`thing_seq: ${code}`])
  })
  it('is no field at all to whoever does not see it', () => {
    const sees = (path: string): boolean => path !== 'thing_seq'
    expect(told(create(raw, { ...upload, sees }))).toEqual(['thing_seq: unknown_field'])
  })
})

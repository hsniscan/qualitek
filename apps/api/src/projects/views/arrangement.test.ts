// The form of a person's own arrangement of a table (decision 0021 §2): what is taken, and what of a
// saved one is told.
import { describe, expect, it } from 'vitest'
import type { ViewDefinition } from '@qualitek/engine'
import {
  ARRANGEMENT_MAX_BYTES,
  comesTooLate,
  seenArrangement,
  storedForm,
  validateArrangement,
} from './arrangement.ts'

const PERSON = '0190a000-0000-7000-8000-0000000000e1'
const NONE = { hidden: [], order: [], open: [], dense: false }
/** Of everybody: the one before, and the one there is now. */
const [BEFORE, NOW] = ['0123456789ab', '3f9a0c71be24']
const sent = (over: object = {}): Record<string, unknown> => ({
  person: PERSON,
  arrangement: { ...NONE, ...over },
})

describe('what is sent', () => {
  it('is taken for its form alone: nothing is asked about the names in it', () => {
    const over = {
      hidden: ['floor', 'no.such[2].column'],
      order: ['x', 'x'],
      open: ['rt'],
      dense: true,
    }
    expect(validateArrangement(sent(over))).toEqual({
      ok: true,
      value: { person: PERSON, arrangement: { ...over, layout: null, shown: [] } },
    })
  })

  it('says which arrangement for everybody it was made on, and what of its hidden columns is shown', () => {
    const over = { layout: BEFORE, shown: ['no_such_column', 'closed'] }
    expect(validateArrangement(sent(over))).toEqual({
      ok: true,
      value: { person: PERSON, arrangement: { ...NONE, ...over } },
    })
  })

  it.each<[string, Record<string, unknown>, object]>([
    ['nobody', { ...sent(), person: 'me' }, { field: 'person', rule: 'invalid' }],
    ['no arrangement', { person: PERSON }, { field: 'arrangement', rule: 'invalid' }],
    [
      'a part missing',
      { person: PERSON, arrangement: { hidden: [] } },
      { field: 'arrangement', rule: 'invalid' },
    ],
    ['a part nobody knows', sent({ colour: 'red' }), { field: 'arrangement', rule: 'invalid' }],
    ['an id that is none', sent({ layout: 'x' }), { field: 'arrangement', rule: 'invalid' }],
    ['a shown name that is none', sent({ shown: [''] }), { field: 'arrangement', rule: 'invalid' }],
    ['a name that is none', sent({ hidden: [1] }), { field: 'arrangement', rule: 'invalid' }],
    [
      'a name no database text holds',
      sent({ hidden: ['a\u0000'] }),
      { field: 'arrangement', rule: 'invalid' },
    ],
    [
      'a name without end',
      sent({ order: ['a'.repeat(201)] }),
      { field: 'arrangement', rule: 'invalid' },
    ],
    ['something beside it', { ...sent(), userId: PERSON }, { field: '?', rule: 'invalid' }],
  ])('%s is refused', (_name, body, problem) => {
    expect(validateArrangement(body)).toEqual({ ok: false, fields: [problem] })
  })

  it('is at most 16 KiB', () => {
    const names = (n: number): string[] => Array.from({ length: n }, () => 'a'.repeat(100))
    // {"hidden":[...]}, each name with its quotes and a comma
    const most = Math.floor((ARRANGEMENT_MAX_BYTES - 12) / 103)
    expect(validateArrangement(sent({ hidden: names(most) })).ok).toBe(true)
    expect(validateArrangement(sent({ hidden: names(most + 1) }))).toEqual({
      ok: false,
      fields: [{ field: 'arrangement', rule: 'too_long' }],
    })
  })

  it('is stored without what is as the definition has it, so going back empties it', () => {
    const none = { ...NONE, layout: null, shown: [] }
    expect(storedForm(none)).toEqual({})
    expect(storedForm({ ...none, order: ['b', 'a'], dense: true })).toEqual({
      ...{ order: ['b', 'a'], dense: true },
    })
    // which one it was made on is kept without anything else: a request that comes too late is known by it
    expect(storedForm({ ...none, layout: NOW })).toEqual({ layout: NOW })
    expect(storedForm({ ...none, layout: NOW, shown: ['a'] })).toEqual({
      ...{ layout: NOW, shown: ['a'] },
    })
  })
})

describe('what of a saved one is told', () => {
  const label = { tr: 'x' }
  const column = (path: string, top?: string): ViewDefinition['columns'][number] => ({
    ...{ path, label, name: label, type: 'text' },
    ...(top === undefined ? {} : { top: { id: top, label } }),
  })
  const view = { layout: null, columns: [column('a'), column('g.b', 'g'), column('g.c', 'g')] }

  it('is what the person has of the table, in the order it was saved', () => {
    const data = {
      hidden: ['closed', 'g.c', 'a', 'a'],
      order: ['g.c', 'closed', 'a', 'gone'],
      open: ['g', 'closed_group'],
      dense: true,
    }
    expect(seenArrangement(data, view)).toEqual({
      ...{ hidden: ['g.c', 'a'], order: ['g.c', 'a'], open: ['g'], dense: true },
    })
  })

  it.each([
    ['nothing', {}],
    ['what no server of ours wrote', { hidden: 'a', order: [1], open: null, dense: 'yes' }],
    ['no object', null],
  ])('%s: the table as the definition has it', (_name, data) => {
    expect(seenArrangement(data, view)).toEqual(NONE)
  })

  it('a part that does not fit does not take the others with it', () => {
    expect(seenArrangement({ hidden: ['a'], order: 7, later: [] }, view)).toEqual({
      ...NONE,
      hidden: ['a'],
    })
  })

  describe('on an arrangement for everybody', () => {
    const shared = {
      layout: NOW,
      columns: [
        column('a'),
        { ...column('b'), hidden: true as const },
        { ...column('c'), hidden: true as const },
        column('d'),
      ],
    }

    it('is what starts hidden, less what the person shows, and what they hide besides', () => {
      expect(seenArrangement({}, shared)).toEqual({ ...NONE, hidden: ['b', 'c'] })
      const own = {
        layout: NOW,
        hidden: ['d', 'closed'],
        shown: ['c', 'closed'],
        order: ['d', 'a'],
      }
      expect(seenArrangement(own, shared)).toEqual({
        ...{ ...NONE, hidden: ['b', 'd'], order: ['d', 'a'] },
      })
      expect(seenArrangement({ layout: NOW, shown: ['c', 'b'] }, shared)).toEqual(NONE)
    })

    it.each([
      ['another one', { layout: BEFORE }],
      ['none', {}],
    ])('does not hold when it was made on %s; open groups and low rows do', (_name, on) => {
      const kept = { open: ['g'], dense: true }
      const table = { ...shared, columns: [...shared.columns, column('g.e', 'g')] }
      const asEver = { ...NONE, ...kept, hidden: ['b', 'c'] }
      for (const own of [{ hidden: ['a'] }, { shown: ['b'] }, { order: ['d', 'a'] }]) {
        expect(seenArrangement({ ...on, ...own, ...kept }, table)).toEqual({
          ...asEver,
          wasReset: true,
        })
      }
      // nothing of theirs went, as far as they see: nothing is said
      expect(seenArrangement({ ...on, ...kept }, table)).toEqual(asEver)
      const unseen = { hidden: ['closed'], shown: ['closed'], order: ['gone'] }
      expect(seenArrangement({ ...on, ...unseen, ...kept }, table)).toEqual(asEver)
    })

    it('holds again when that arrangement is back, also the one before anybody made one', () => {
      const own = { layout: BEFORE, hidden: ['a'], shown: ['c'] }
      expect(seenArrangement(own, { ...shared, layout: BEFORE })).toEqual({
        ...{ ...NONE, hidden: ['b', 'a'] },
      })
      expect(seenArrangement({ hidden: ['a'] }, view)).toEqual({ ...NONE, hidden: ['a'] })
      expect(seenArrangement({ layout: NOW, hidden: ['a'] }, view)).toEqual({
        ...{ ...NONE, wasReset: true },
      })
    })

    it('hides nothing where nothing would be left: the screen shows such a table whole', () => {
      const [, b, c, d] = shared.columns
      if (b === undefined || c === undefined || d === undefined) throw new Error('no columns')
      expect(seenArrangement({}, { layout: NOW, columns: [b, c] })).toEqual(NONE)
      const own = { layout: NOW, hidden: ['d'] }
      expect(seenArrangement(own, { layout: NOW, columns: [b, d] })).toEqual(NONE)
      // a frozen one is always there
      const frozen = { ...column('no'), frozen: true as const }
      expect(seenArrangement({}, { layout: NOW, columns: [frozen, b, c] })).toEqual({
        ...{ ...NONE, hidden: ['b', 'c'] },
      })
    })
  })
})

it('comes too late only when it was made on another one than what is kept, which is of today', () => {
  const made = (layout: string | null): Parameters<typeof comesTooLate>[0] => ({
    ...{ ...NONE, layout, shown: [] },
  })
  const now = { layout: NOW }
  expect(comesTooLate(made(BEFORE), { layout: NOW }, now)).toBe(true)
  expect(comesTooLate(made(null), { layout: NOW }, now)).toBe(true)
  expect(comesTooLate(made(NOW), { layout: NOW }, now)).toBe(false)
  // nothing of today is kept yet: it is taken as it is, and counts for nothing until that one is back
  expect(comesTooLate(made(BEFORE), { layout: BEFORE }, now)).toBe(false)
  expect(comesTooLate(made(BEFORE), {}, now)).toBe(false)
  // the first one was taken back: what is kept without an id is of today again
  expect(comesTooLate(made(BEFORE), { hidden: ['a'] }, { layout: null })).toBe(true)
})

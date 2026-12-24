// The form of a person's own arrangement of a table (decision 0021 §2): what is taken, and what of a
// saved one is told.
import { describe, expect, it } from 'vitest'
import type { ViewDefinition } from '@qualitek/engine'
import {
  ARRANGEMENT_MAX_BYTES,
  seenArrangement,
  storedForm,
  validateArrangement,
} from './arrangement.ts'

const PERSON = '0190a000-0000-7000-8000-0000000000e1'
const NONE = { hidden: [], order: [], open: [], dense: false }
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
      value: { person: PERSON, arrangement: over },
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
    expect(storedForm(NONE)).toEqual({})
    expect(storedForm({ ...NONE, order: ['b', 'a'], dense: true })).toEqual({
      ...{ order: ['b', 'a'], dense: true },
    })
  })
})

describe('what of a saved one is told', () => {
  const label = { tr: 'x' }
  const column = (path: string, top?: string): ViewDefinition['columns'][number] => ({
    ...{ path, label, name: label, type: 'text' },
    ...(top === undefined ? {} : { top: { id: top, label } }),
  })
  const view = { columns: [column('a'), column('g.b', 'g'), column('g.c', 'g')] }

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
})

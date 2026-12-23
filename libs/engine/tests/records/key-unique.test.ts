// Two different records never get one key (decision 0019 §3): a key is kept for ever and nothing in it says where one
// part ends. Definitions where that could happen are not written; of the others every pair of small records is tried.
import { describe, expect, it } from 'vitest'
import { buildKey, compileRecords, showKey } from '../../src/index.ts'
import type { CompiledRecords, RecordModel } from '../../src/index.ts'
import { change, readRealDefinition } from '../support.ts'
import { f, modelOf, RECORDS } from './made-up.ts'
import { pick, randomFrom } from './random.ts'

const label = { tr: 'x', en: 'x' }
type Shape = Readonly<Record<string, readonly string[]>>
/** Types by their key: 'a' is a text of its own, '>box' a link to 'box'. */
const compile = (shape: Shape): CompiledRecords =>
  compileRecords(
    change(
      RECORDS,
      ...Object.entries(shape).map(([type, key]) => {
        const fields = key.map((part, i) => [
          `k${String(i)}`,
          part.startsWith('>') ? f('link', { to: part.slice(1) }) : f('text'),
        ])
        const set = {
          label,
          module: 'jobs',
          key: fields.map(([name]) => name),
          fields: Object.fromEntries(fields) as object,
        }
        return { at: ['record_types', type], set }
      }),
    ),
  )
const problemsOf = (shape: Shape, type: string): string[] =>
  compile(shape)
    .problems.filter((p) => p.type === type)
    .map(({ reason }) => reason)

/** Every record of a type with texts of 'x', 'y' or none, up to a depth: what it is, and its key. */
function records({ types }: CompiledRecords, model: RecordModel): ReadonlyMap<string, string> {
  const choices = model.key.map(({ field }) => {
    const own = model.fields.get(field)
    if (own?.type !== 'link') return ['', 'x', 'y'].map((text) => [text, text] as const)
    const target = types.get(own.to)
    if (target === undefined) throw new Error(own.to)
    return [['none', null] as const, ...records({ types } as CompiledRecords, target)]
  })
  const all = choices.reduce<readonly (readonly (readonly [string, string | null])[])[]>(
    (rows, next) => rows.flatMap((row) => next.map((one) => [...row, one])),
    [[]],
  )
  const made = new Map<string, string>()
  for (const row of all) {
    const at = (field: string): string | null =>
      row[model.key.findIndex((part) => part.field === field)]?.[1] ?? null
    const built = buildKey(model, {
      value: (field) => at(field) || undefined,
      partyKey: String,
      targetKey: at,
    })
    if ('key' in built) made.set(JSON.stringify(row.map(([what]) => what)), built.key)
  }
  return made
}
/** How many records the search above would go through. */
function countOf({ types }: CompiledRecords, model: RecordModel): number {
  return model.key.reduce((n, { field }) => {
    const own = model.fields.get(field)
    const target = own?.type === 'link' ? types.get(own.to) : undefined
    return n * (target === undefined ? 3 : 1 + countOf({ types } as CompiledRecords, target))
  }, 1)
}
const clashes = (all: CompiledRecords, type: string): number => {
  const keys = [...records(all, modelOf(type, all)).values()]
  return keys.length - new Set(keys).size
}

const BASE = { p: ['a'], q: ['>p', 'a'] }
const SHAPES: readonly (readonly [string, Shape])[] = [
  ['the same head written once', { ...BASE, t: ['>p', '>q', 'a'] }],
  ['a link alone', { ...BASE, t: ['>q', 'a'] }],
  ['a link last', { ...BASE, t: ['a', '>q'] }],
  ['two links without a head in common', { ...BASE, t: ['>q', '>q', 'a'] }],
  ['two links after one head', { ...BASE, t: ['>p', '>q', '>q', 'a'] }],
  ['a link to a type with two forms', { ...BASE, s: ['>p', '>q', 'a'], t: ['>s', 'a'] }],
  ['two of them', { ...BASE, s: ['>p', '>q', 'a'], t: ['>s', '>s'] }],
  ['one beside a head', { ...BASE, s: ['>p', '>q', 'a'], t: ['>p', '>s'] }],
  ['a head of two parts', { ...BASE, s: ['>q', 'a'], t: ['>q', '>s', 'a'] }],
  ['a type that is only a link', { ...BASE, s: ['>p'], t: ['>p', '>s', 'a'] }],
  ['two texts at the end of the target', { ...BASE, s: ['>p', 'a', 'a'], t: ['>p', '>s', 'a'] }],
]

describe('two records of one type', () => {
  it.each(SHAPES)('%s: no two get one key, or the type is not written', (_name, shape) => {
    const all = compile(shape)
    const model = modelOf('t', all)
    if (model.ready) expect(clashes(all, 't')).toBe(0)
    else expect(problemsOf(shape, 't')).toEqual(['key_ambiguous'])
  })

  it('what can be told apart is written, the rest is not', () => {
    const ready = SHAPES.filter(([, shape]) => modelOf('t', compile(shape)).ready).map(([n]) => n)
    // only two links that each give now more parts, now fewer, cannot be read back
    expect(SHAPES.map(([n]) => n).filter((n) => !ready.includes(n))).toEqual(['two of them'])
  })
})

describe('types made at random', () => {
  it('those that are written never give two small records one key', () => {
    const random = randomFrom(9)
    let [written, closed] = [0, 0]
    for (let i = 0; i < 400; i++) {
      const names = ['p', 'q', 's', 't', 'u']
      const shape = Object.fromEntries(
        names.map((name, n) => {
          const before = names.slice(0, n).map((one) => `>${one}`)
          const key = Array.from({ length: 1 + Math.floor(random() * 3) }, () =>
            random() < 0.6 && before.length > 0 ? pick(random, before) : 'a',
          )
          return [name, key]
        }),
      )
      const all = compile(shape)
      for (const name of names) {
        const model = modelOf(name, all)
        if (!model.ready) closed += 1
        else if (countOf(all, model) <= 3000) {
          written += 1
          expect(clashes(all, name), JSON.stringify([name, shape])).toBe(0)
        }
      }
    }
    // a type that is closed needs two links to a type that varies itself: few are
    expect(written).toBeGreaterThan(500)
    expect(closed).toBeGreaterThan(0)
  })
})

describe('a joint between two parts of one drawing', () => {
  it('writes the drawing before the first part once and the second part whole', () => {
    const all = compile({ p: ['a'], q: ['>p', 'a'], t: ['>p', '>q', '>q', 'a'] })
    const links: Record<string, string | null> = { k0: 'ISO-1', k1: 'ISO-1|SP01', k2: 'ISO-1|SP02' }
    const key = (more: Record<string, string | null> = {}): string => {
      const built = buildKey(modelOf('t', all), {
        value: () => 'J1',
        partyKey: String,
        targetKey: (field) => ({ ...links, ...more })[field] ?? null,
      })
      return 'key' in built ? built.key : built.code
    }
    expect(key()).toBe('ISO-1|SP01|ISO-1|SP02|J1')
    expect(key({ k2: null })).toBe('ISO-1|SP01|||J1')
    expect(key({ k1: null })).toBe('ISO-1||ISO-1|SP02|J1')
    expect(key({ k1: 'ISO-2|SP01', k2: 'ISO-1|SP02' })).not.toBe(
      key({ k1: 'ISO-2|ISO-1', k2: 'SP01|SP02' }),
    )
  })
})

describe('the ready packages', () => {
  const real = compileRecords(readRealDefinition())

  it('every type can be told apart, and the numbers are shown as before', () => {
    expect(real.problems).toEqual([])
    const shown = (type: string, values: object, links: object): string => {
      const at = (from: object, field: string): string | undefined =>
        (from as Record<string, string>)[field]
      const built = buildKey(modelOf(type, real), {
        value: (field) => at(values, field),
        partyKey: String,
        targetKey: (field) => at(links, field) ?? null,
      })
      return 'key' in built ? `${built.key} = ${showKey(built.key, String)}` : built.code
    }
    const no = { weld_no: 'W01' }
    expect(shown('weld', no, { iso: 'ISO-1', spool: 'ISO-1|SP01' })).toBe(
      'ISO-1|SP01|W01 = ISO-1 / SP01 / W01',
    )
    expect(shown('weld', no, { iso: 'ISO-1' })).toBe('ISO-1||W01 = ISO-1 / W01')
    expect(shown('weld', no, { iso: 'ISO-1', spool: 'ISO-2|SP01' })).toBe(
      'ISO-1|ISO-2|SP01|W01 = ISO-1 / ISO-2 / SP01 / W01',
    )
    expect(shown('spool', { spool_no: 'SP01' }, { iso: 'ISO-1' })).toBe('ISO-1|SP01 = ISO-1 / SP01')
  })

  it('only a weld leaves a head out, and no other type writes more than one part for a field', () => {
    const plans = [...real.types.values()].flatMap(({ id, key }) =>
      key.flatMap(({ field, repeats, empties }) =>
        repeats === null && empties === 1
          ? []
          : [`${id}.${field}: ${String(repeats)}, ${String(empties)}`],
      ),
    )
    expect(plans).toEqual(['weld.spool: 0, 1'])
    expect(real.types.size).toBe(27)
  })

  it('no two small welds or spools get one key', () => {
    expect([clashes(real, 'weld'), clashes(real, 'spool')]).toEqual([0, 0])
  })
})

// From two definitions to the patch between them, and back (decision 0006, 0014 §13), and setIn. Made-up documents; the
// install patch, which is the same diff from an empty base, has its own tests.
import { describe, expect, it } from 'vitest'
import { deepFreeze } from '../json/freeze.ts'
import { parseJson } from '../json/parse.ts'
import type { JsonObject } from '../json/value.ts'
import { writeJson } from '../json/write.ts'
import { definitionPatch } from './diff.ts'
import { applyOps } from './ops.ts'
import { setIn } from './set-in.ts'

const BASE = deepFreeze(
  parseJson(`{
    "roles": {"a": {"n": 1.0}, "b": {"n": 2}, "c": {"n": 3}},
    "flows": {
      "one": {"steps": [{"id": "s1", "who": ["a", "b"]}, {"id": "s2", "who": ["b"]}]},
      "mixed": {"steps": ["x", {"id": "s1", "who": ["a", "b"]}]},
      "plain": {"do": [{"who": ["a"]}, {"who": ["b"]}]}
    }
  }`) as JsonObject,
)

/** The paths of the patch; both directions give the same bytes. */
function between(from: JsonObject, to: JsonObject): string[] {
  for (const [x, y] of [
    [from, to],
    [to, from],
  ] as const) {
    const done = applyOps(x, definitionPatch(x, y).ops)
    expect(done.ok && writeJson(done.value)).toBe(writeJson(y))
  }
  return definitionPatch(from, to).ops.map(({ op, path }) => `${op} ${path}`)
}

describe('definitionPatch', () => {
  it('writes nothing between equal documents', () => {
    expect(between(BASE, structuredCloneOf(BASE))).toEqual([])
  })

  it('goes into elements that have an id, and no further than it can address', () => {
    const at = (flow: string, i: number): JsonObject =>
      setIn(BASE, ['flows', flow, flow === 'plain' ? 'do' : 'steps', i, 'who'], ['z'])
    expect(between(BASE, at('one', 1))).toEqual(['replace /flows/one/steps/s2/who'])
    expect(between(BASE, at('mixed', 1))).toEqual(['replace /flows/mixed/steps'])
    expect(between(BASE, at('plain', 1))).toEqual(['replace /flows/plain/do'])
  })

  it('takes a key out and brings it back to its place', () => {
    const without = setIn(BASE, ['roles', 'b'], undefined)
    expect(between(BASE, without)).toEqual(['remove /roles/b'])
    expect(between(without, BASE)).toEqual(['replace /roles'])
    expect(between(BASE, setIn(BASE, ['roles', 'd'], { n: 4 }))).toEqual(['add /roles/d'])
  })

  it.each<[string, unknown[]]>([
    ['another order', [{ id: 's2' }, { id: 's1' }]],
    ['another element', [{ id: 's1' }, { id: 's3' }]],
    ['one more', [{ id: 's1' }, { id: 's2' }, { id: 's3' }]],
    ['one less', [{ id: 's1' }]],
    ['the same id twice', [{ id: 's1' }, { id: 's1' }]],
  ])('replaces an array with %s', (_name, steps) => {
    const to = setIn(BASE, ['flows', 'one', 'steps'], steps as never)
    expect(between(BASE, to)).toEqual(['replace /flows/one/steps'])
  })

  it('replaces an array with an element called like the sign that appends', () => {
    const from = setIn(BASE, ['flows', 'one', 'steps'], [{ id: '-', who: ['a'] }, { id: 's2' }])
    const to = setIn(from, ['flows', 'one', 'steps', 0, 'who'], ['b'])
    expect(between(from, to)).toEqual(['replace /flows/one/steps'])
  })

  it('does not heed the order of keys when it is told so', () => {
    const { a, b, c } = BASE['roles'] as JsonObject
    const other = { flows: BASE['flows'], roles: { c, a, b } } as JsonObject
    expect(definitionPatch(BASE, other, { order: 'any' }).ops).toEqual([])
    const without = setIn(BASE, ['roles', 'b'], undefined)
    const back = definitionPatch(without, BASE, { order: 'any' })
    expect(back.ops.map(({ op, path }) => `${op} ${path}`)).toEqual(['add /roles/b'])
    const done = applyOps(without, back.ops)
    expect(done.ok && done.value).toEqual(BASE)
    // how a number is written still counts
    const written = setIn(BASE, ['roles', 'a'], { n: 1 })
    expect(definitionPatch(BASE, written, { order: 'any' }).ops).toHaveLength(1)
  })

  it('cannot put the root in another order', () => {
    const { roles, flows } = BASE
    expect(() => definitionPatch(BASE, { flows, roles } as JsonObject)).toThrow(RangeError)
  })
})

const structuredCloneOf = (d: JsonObject): JsonObject => parseJson(writeJson(d)) as JsonObject

describe('setIn', () => {
  it('changes one place and shares the rest', () => {
    const to = setIn(BASE, ['flows', 'one', 'steps', 0, 'who'], ['a'])
    expect(writeJson(to)).toBe(writeJson(BASE).replace(/"a",\s*"b"/u, '"a"'))
    expect(to['roles']).toBe(BASE['roles'])
  })

  it('keeps how a number beside it was written', () => {
    expect(writeJson(setIn(BASE, ['roles', 'a', 'm'], 2))).toMatch(/"n": 1\.0/u)
  })

  it.each<[string, (string | number)[]]>([
    ['a missing key', ['roles', 'z', 'n']],
    ['a missing element', ['flows', 'one', 'steps', 7, 'who']],
    ['a key of an array', ['flows', 'one', 'steps', 's1', 'who']],
    ['an index of an object', ['roles', 0]],
    ['a part of a value', ['roles', 'a', 'n', 'm']],
    ['a key of the prototype', ['roles', 'constructor', 'name']],
  ])('refuses %s', (_name, place) => {
    expect(() => setIn(BASE, place, 1)).toThrow(RangeError)
  })

  it('refuses to take an element out of an array', () => {
    expect(() => setIn(BASE, ['flows', 'one', 'steps', 0], undefined)).toThrow(RangeError)
  })
})

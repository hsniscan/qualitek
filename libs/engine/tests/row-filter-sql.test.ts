// The writing rules of decision 0014 §8, in the text of the statements: each was chosen because another form took
// seconds on 100,000 records, and none of them changes an answer, so no other test would notice one that is gone.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { queryPath, rowFilter, valueQuery } from '../src/index.ts'
import type { Access } from '../src/index.ts'
import { RecordGrant } from '../src/access/grant.ts'
import { access, TYPES } from './db/definition.ts'
import type { TypeName } from './db/definition.ts'
import { STORE } from './db/reader.ts'
import { textOf } from './db/world.ts'
import { sourceWords } from './source-words.ts'
import { ROOT, US } from './support.ts'

const AT = { projectId: '00000000-0000-4000-8000-0000000000ff' }
const PEOPLE: readonly (readonly [string, Access])[] = [
  ['own', access(['near'])],
  ['assigned', access(['far'])],
  ['both', access(['near', 'nearer', 'far'])],
  ['all', access(['all'])],
]

const filterOf = (who: Access, type: string): ReturnType<typeof rowFilter> => {
  const grant = who.record(type, 'read')
  if (grant === null) throw new Error('no grant')
  return rowFilter(grant, AT)
}
const flat = (text: string): string => text.replaceAll(/\s+/gu, ' ').trim()
const covers = (who: Access, type: TypeName): string =>
  flat(textOf(filterOf(who, type).covers('r')).text)
const own = access(['near'])

describe('the condition of a list', () => {
  it('looks the row up in one union of sets, "is true", and joins no way with "or"', () => {
    for (const [name, who] of PEOPLE.slice(0, 3))
      for (const type of TYPES) {
        const text = covers(who, type)
        const label = `${name}, ${type}: ${text}`
        const start =
          /^"r"."project_id" = \$1::uuid and "r"."type" = \$2 and "r"."deleted_at" is null and \("r"."id" in \(/u
        expect(text, label).toMatch(start)
        expect(text, label).toMatch(/\)\) is true$/u)
        expect(text.match(/"r"\./gu), label).toHaveLength(4)
      }
    expect(covers(own, 'sheet').match(/ union /gu)).toHaveLength(2)
    // two roles of one scope open by the same ways: one set each, not two
    expect(covers(access(['near', 'nearer']), 'sheet')).toBe(covers(own, 'sheet'))
  })

  it('asks for no id when everything is covered, and gives nothing when no way is there yet', () => {
    const all =
      '"r"."project_id" = $1::uuid and "r"."type" = $2 and "r"."deleted_at" is null and true'
    for (const type of TYPES) expect(covers(access(['all']), type)).toBe(all)
    // beside a permit for all records a narrow one adds none
    expect(covers(access(['all', 'near']), 'job')).toBe(all)
  })

  it('walks two steps in sets of their own, never in one join of two links', () => {
    const text = covers(own, 'proof')
    expect(text.match(/= any \(array\(/gu)).toHaveLength(2)
    expect(text).toContain('select distinct')
    for (const [, who] of PEOPLE)
      for (const type of TYPES)
        for (const select of covers(who, type).split('select '))
          expect(select.match(/record_link/gu)?.length ?? 0, select).toBeLessThan(2)
  })

  it('never looks for a party in the data', () => {
    for (const [, who] of PEOPLE)
      for (const type of TYPES) {
        const filter = filterOf(who, type)
        for (const part of [filter.covers('r'), filter.marks('r')])
          expect(textOf(part).text).not.toMatch(/data|->/u)
      }
  })

  it('hands every name of the definition over as a parameter', () => {
    const names = /\b(?:job|call|sheet|person|card|proof|spot|jobs|crew|proofs|main_contractor)\b/u
    for (const [, who] of PEOPLE)
      for (const type of TYPES) {
        const filter = filterOf(who, type)
        for (const part of [filter.covers('r'), filter.marks('r')])
          expect(textOf(part).text).not.toMatch(names)
      }
    expect(textOf(filterOf(own, 'proof').covers('r')).values).toEqual(
      expect.arrayContaining(['proof', 'doc', 'job', 'proofs', US, AT.projectId]),
    )
  })
})

describe('a person without a party', () => {
  it('has no grant for a narrow role, and one that had would open nothing, shared records neither', () => {
    expect(access(['near'], { partyId: null }).record('doc', 'read')).toBeNull()
    const permits = own.record('doc', 'read')?.permits.map((p) => ({ ...p, partyId: null })) ?? []
    expect(permits).toHaveLength(1)
    const filter = rowFilter(new RecordGrant('doc', 'read', permits), AT)
    expect(textOf(filter.covers('r')).text).toMatch(/ and false$/u)
    expect(textOf(filter.marks('r')).text).toMatch(/then array\[false\]::boolean\[\] end$/u)
  })
})

describe('the marks read back', () => {
  it('must be those of the filter', () => {
    const { marksOf } = filterOf(own, 'sheet')
    for (const value of [undefined, true, [], [true], [true, null, 'x'], [true, null, null, null]])
      expect(() => marksOf(value), JSON.stringify(value)).toThrow('not the marks of this filter')
    const grant = own.record('sheet', 'read')
    if (grant === null) throw new Error('no grant')
    expect(marksOf([null, false, true]).of(grant)).toEqual([
      [
        { way: 1, whole: false },
        { way: 2, whole: true },
      ],
    ])
    expect(marksOf(null).of(grant)).toEqual([false])
  })
})

describe('a value read through links', () => {
  const query = (path: string): ReturnType<typeof valueQuery> => {
    const grant = own.record('job', 'read')
    const steps = grant && queryPath(own, grant, path)
    if (steps === null) throw new Error('unknown field')
    return valueQuery(steps, AT, STORE)
  }

  it('is looked up in a set, asked of no row on its own', () => {
    const { some, empty, value } = query('crew[1].name')
    for (const part of [some('r', (v) => v as never), empty('r'), value('r')]) {
      const text = flat(textOf(part).text)
      expect(text.match(/"r"\./gu), text).toHaveLength(1)
    }
    expect(flat(textOf(some('r', (v) => v as never)).text)).toMatch(
      /^\("r"."id" in \(.*\)\) is true$/u,
    )
    expect(flat(textOf(value('r')).text)).toMatch(/^\( select jsonb_object_agg/u)
  })

  it('the place in a list is worked out for all records at once', () => {
    const text = textOf(query('crew[1].name').empty('r')).text
    expect(text).toContain('array_agg')
    expect(text).not.toMatch(/count\(/u)
  })
})

describe('the party columns', () => {
  const PARTY_COLUMNS = ['second_party_id', 'created_party_id']

  it('are named only by the row filter and by the one function that writes them', () => {
    const files = (...folder: string[]): string[] =>
      readdirSync(join(ROOT, ...folder), { recursive: true, encoding: 'utf8' })
        .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
        .map((f) => [...folder, f.replaceAll('\\', '/')].join('/'))
    const naming = [...files('libs', 'engine', 'src'), ...files('apps', 'api', 'src')].filter((f) =>
      sourceWords(readFileSync(join(ROOT, f), 'utf8')).some((word) => PARTY_COLUMNS.includes(word)),
    )
    expect(naming.sort()).toEqual([
      'libs/engine/src/access/sql-parts.ts',
      'libs/engine/src/access/way-sets.ts',
      'libs/engine/src/records/party-columns.ts',
    ])
  })
})

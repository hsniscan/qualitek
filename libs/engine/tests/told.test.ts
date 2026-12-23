// What stands in an answer in the place of an id (decision 0019 §7). The compiler cannot tell an id from a text among
// the values of a record, so it is kept by who can make a Told, and by who may read a raw row at all.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { Told } from '../src/access/told.ts'
import { ROOT, US } from './support.ts'

describe('a Told', () => {
  it('opens to what it says, and nothing else opens', () => {
    const named = { id: US, name: 'Us' }
    expect(Told.valueOf(new Told(named))).toEqual(named)
    expect(Told.valueOf(new Told({ other: true }))).toEqual({ other: true })
    for (const value of [US, named, { other: true }, null, undefined, 1, [], [new Told(named)]])
      expect(Told.valueOf(value)).toBeNull()
  })

  it('says nothing as JSON, and a copy of one is none', () => {
    const told = new Told({ id: US, name: 'Us' })
    expect(JSON.stringify({ told })).toBe('{"told":{}}')
    expect(Told.valueOf(Object.assign({}, told))).toBeNull()
    expect(Told.valueOf(structuredClone(told))).toBeNull()
  })
})

const FOLDERS = ['db/src', 'libs/definition/src', 'libs/engine/src', 'apps/api/src']
const sources = FOLDERS.flatMap((folder) =>
  readdirSync(join(ROOT, folder), { recursive: true, encoding: 'utf8' })
    .map((file) => `${folder}/${file.replaceAll('\\', '/')}`)
    .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts') && !f.includes('/test-support/')),
).map((file) => ({ file, text: readFileSync(join(ROOT, file), 'utf8') }))
const filesWith = (find: RegExp): readonly string[] =>
  sources
    .filter(({ text }) => find.test(text))
    .map(({ file }) => file)
    .toSorted()

describe('in the source', () => {
  it('two files make one: people after the decision, parties by their name', () => {
    expect(filesWith(/\bnew Told\(/u)).toEqual([
      'libs/engine/src/access/people-of-records.ts',
      'libs/engine/src/records/read/read-records.ts',
    ])
  })

  it('the id of a person who may be named is read where the name is', () => {
    expect(filesWith(/\bnameableId\b/u)).toEqual([
      'libs/engine/src/access/actor.ts',
      'libs/engine/src/access/people-of-records.ts',
      'libs/engine/src/access/person-names.ts',
    ])
  })

  /** The tables whose rows belong to a record. */
  const RECORD_TABLES =
    /\b(?:from|join|into|update)\s+(?:only\s+)?(?:public\.)?"?record(?:_(?:link|row|change|assignment|key_history))?"?(?![\w".])/iu

  /** Not a sentence about records: libs/definition sends no statement. */
  const statements = (): readonly string[] =>
    filesWith(RECORD_TABLES).filter((file) => !file.startsWith('libs/definition/src/'))

  it('no statement on the rows of records stands outside the engine', () => {
    const inside = statements().filter((file) => file.startsWith('libs/engine/src/'))
    expect(statements()).toEqual(inside)
    expect(inside.every((file) => /\/src\/(?:access|records)\//u.test(file))).toBe(true)
    expect(inside.length).toBeGreaterThan(5)
  })

  it.each([
    ['select * from record r', true],
    ['join public.record_link l on', true],
    ['INSERT INTO "record" (id)', true],
    ['update record_row set', true],
    ['from recorder', false],
    ['from record_type_list', false],
  ])('the search looks at %s', (text, found) => {
    expect(RECORD_TABLES.test(text)).toBe(found)
  })
})

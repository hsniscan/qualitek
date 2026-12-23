// The writing rules of decision 0014 §8, in the text of the statements: each was chosen because another form took
// seconds on 100,000 records, and none of them changes an answer, so no other test would notice one that is gone.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { queryPath, rowFilter, valueQuery } from '../src/index.ts'
import type { Access, RowFilter } from '../src/index.ts'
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
/** The first parameter of the column. */
const stampOf = (filter: RowFilter): unknown => textOf(filter.marks('r')).values[0]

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
    expect(textOf(filter.marks('r')).text).toMatch(/then array\[false\]::boolean\[\] end\)$/u)
  })
})

describe('the marks read back', () => {
  const grant = own.record('sheet', 'read')
  if (grant === null) throw new Error('no grant')
  /** What the database sends for the column of a filter: its stamp, then the answers. */
  const sent = (filter: RowFilter, answers: unknown): unknown => [stampOf(filter), answers]

  it('must be those of the filter', () => {
    const filter = rowFilter(grant, AT)
    const wrong = [undefined, true, [], [true], [true, null, 'x'], [true, null, null, null]]
    for (const value of [...wrong, null, [true, null, null]])
      expect(() => filter.marksOf(value), JSON.stringify(value)).toThrow(
        'not the marks of this filter',
      )
    for (const answers of [...wrong, 'x'])
      expect(() => filter.marksOf(sent(filter, answers)), JSON.stringify(answers)).toThrow(
        'not the marks of this filter',
      )
    expect(filter.marksOf(sent(filter, [null, false, true])).of(grant)).toEqual([
      [
        { way: 1, whole: false },
        { way: 2, whole: true },
      ],
    ])
    expect(filter.marksOf(sent(filter, null)).of(grant)).toEqual([false])
  })

  it('carry the stamp of their filter, also those of one made with the same grant', () => {
    const [one, other] = [rowFilter(grant, AT), rowFilter(grant, AT)]
    expect(stampOf(one)).not.toBe(stampOf(other))
    expect(() => one.marksOf(sent(other, [true, null, null]))).toThrow('not the marks')
    // a parameter: the text of the statement stays the same for every request
    expect(textOf(one.marks('r')).text).toBe(textOf(other.marks('r')).text)
    // every column of one filter carries the same
    expect(stampOf(one)).toBe(stampOf(one))
  })

  it('of a row that is not there cover nothing, whatever the permits', () => {
    const all = access(['all']).record('sheet', 'read')
    if (all === null) throw new Error('no grant')
    const filter = rowFilter(all, AT)
    expect(filter.marksOf(sent(filter, null)).of(all)).toEqual([false])
    expect(filter.marksOf(sent(filter, [])).of(all)).toEqual([true])
  })
})

describe('a grant made by hand', () => {
  it('is no grant when it runs either', () => {
    const real = own.record('job', 'read')
    const permit = { role: null, reach: 'all', partyId: null, visible: new Set(['note']) }
    const forged = { type: 'job', action: 'read', permits: [{ ...permit, writable: new Set() }] }
    for (const grant of [forged, Object.assign({}, real, forged), Object.create(real), null])
      expect(() => rowFilter(grant as RecordGrant, AT)).toThrow('not a grant')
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
  const COLUMNS = ['second_party_id', 'created_party_id']
  /** Other tables have a column of this name too; `partyId` is a name of the language and says nothing. */
  const SHARED = 'party_id'
  const FOLDERS = [...['db/src', 'libs/definition/src', 'libs/engine/src'], ...['apps/api/src']]
  const WRITER = 'libs/engine/src/records/party-columns.ts'

  const sources = FOLDERS.flatMap((folder) =>
    readdirSync(join(ROOT, folder), { recursive: true, encoding: 'utf8' })
      .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
      .map((f) => `${folder}/${f.replaceAll('\\', '/')}`),
  ).map((file) => ({ file, text: readFileSync(join(ROOT, file), 'utf8') }))
  const naming = (find: (text: string) => boolean): string[] =>
    sources.filter(({ text }) => find(text)).map(({ file }) => file)
  /** The helpers of the tests of the server add members and invitations. */
  const isRunning = (file: string): boolean => !file.includes('/test-support/')

  const namesColumn = (text: string): boolean =>
    sourceWords(text).some((word) => COLUMNS.includes(word))
  const namesShared = (text: string): boolean =>
    sourceWords(text, { camelCase: false }).includes(SHARED)
  /** In the text of a statement or by the query builder, and with the table of the records handed over by name. */
  const writesRecords = (text: string): boolean =>
    /\b(?:update|into)\s+(?:only\s+)?(?:public\.)?"?record"?(?![\w"])/iu.test(text) ||
    /\b(?:updateTable|insertInto|replaceInto|mergeInto)\(\s*['"`](?:public\.)?record\b/u.test(text)

  it('are looked for in every folder that sends statements', () => {
    for (const folder of FOLDERS)
      expect(sources.filter(({ file }) => file.startsWith(folder)).length).toBeGreaterThan(3)
  })

  it('are named only by the row filter and by the one function that writes them', () => {
    expect(naming(namesColumn).sort()).toEqual([
      'libs/engine/src/access/sql-parts.ts',
      'libs/engine/src/access/way-sets.ts',
      WRITER,
    ])
  })

  it('the first one as well, but for the files that read the party of a member', () => {
    expect(naming(namesShared).filter(isRunning).sort()).toEqual([
      'apps/api/src/people/project-people-sql.ts',
      'apps/api/src/people/views.ts',
      // the party of the person who changes a role, asked again under the lock
      'apps/api/src/projects/roles/change-sql.ts',
      'db/src/scope.ts',
      'libs/engine/src/access/sql-parts.ts',
      'libs/engine/src/access/way-sets.ts',
      WRITER,
    ])
  })

  it('no other file that names one of them writes a record', () => {
    const both = naming((text) => (namesColumn(text) || namesShared(text)) && writesRecords(text))
    expect(both).toEqual([WRITER])
  })

  it.each([
    ['sql`update record set party_id = ${x} where id = ${y}`', true, true],
    ['sql`UPDATE public.record r\n set data = $1`', false, true],
    ["db.updateTable('record').set({ party_id: x })", true, true],
    ["db.insertInto('record').values({ id })", false, true],
    ['sql`insert into "record" (id, party_id) values ($1, $2)`', true, true],
    ['sql`insert into record_link (id) values ($1)`', false, false],
    ['// update record set party_id\nconst x = member.partyId', false, null],
  ] as const)('the search finds it in %s', (text, named, written) => {
    expect(namesShared(text)).toBe(named)
    // a comment about it is found as well; only a file that also names a column counts
    if (written !== null) expect(writesRecords(text)).toBe(written)
  })
})

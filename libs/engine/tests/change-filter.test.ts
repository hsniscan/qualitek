// The writing rules of the filter of changes (decision 0019 §8), in the text of the statements and in the sources. The
// answers are held against rules written by hand in db/operation-random.db.test.ts, the plans in db/plans.db.test.ts.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { sql } from '@qualitek/db/query'
import * as engine from '../src/index.ts'
import { armsOf, changeFilter } from '../src/access/change-filter.ts'
import { LIMITS } from '../src/access/operation-list.ts'
import { operationSets } from '../src/access/operation-sets.ts'
import { counted, isTold, toldKeys } from '../src/access/operation-sql.ts'
import { coversAny } from '../src/access/row-filter.ts'
import type { Access } from '../src/index.ts'
import type { RecordGrant } from '../src/access/grant.ts'
import type { Fragment } from '../src/access/sql-parts.ts'
import { access, TYPES } from './db/definition.ts'
import type { TypeName } from './db/definition.ts'
import { textOf } from './db/world.ts'
import { NO_DOUBTS, ROOT } from './support.ts'

const { doubts: NONE } = NO_DOUBTS
const AT = { projectId: '00000000-0000-4000-8000-0000000000ff' }
const PEOPLE = ['near', 'far', 'all', 'near_writes', 'far_few'].map((role) => access([role]))

const flat = (part: Fragment): string => textOf(part).text.replaceAll(/\s+/gu, ' ').trim()
const readOf = (who: Access, type: TypeName): RecordGrant<'read'> => {
  const grant = who.record(type, 'read')
  if (grant === null) throw new Error('no grant')
  return grant
}

/** What stands behind each place the changes are read, up to the end of the select that reads them. */
const readings = (text: string): string[] =>
  text
    .split('from record_change c')
    .slice(1)
    .map((rest) => rest.slice(0, rest.indexOf(') c') + 3))

describe('the changes are read in a select of their own that ends with "offset 0"', () => {
  const setsOf = (who: Access): NonNullable<ReturnType<typeof operationSets>> => {
    const sets = operationSets(who, { keys: toldKeys(who, NONE), doubts: NONE, limits: LIMITS }, AT)
    if (sets === null) throw new Error('no sets')
    return sets
  }

  it('to fetch them, to ask an operation and to count its records', () => {
    for (const who of PEOPLE) {
      const { queries, stage } = setsOf(who)
      const mine = queries.at(-1) ?? sql``
      const page = sql`select null::uuid as id`
      const viewer = { access: who, people: null, models: NO_DOUBTS, userId: 'x' }
      for (const [part, times] of [
        [mine, 1],
        [isTold(stage, sql`o.id`), 1],
        // to count, whether the operation that was undone is shown, and whether this one can be undone
        [counted(page, viewer, stage, AT), 3],
      ] as const) {
        const read = readings(flat(part))
        expect(read, flat(part)).toHaveLength(times)
        for (const text of read) {
          expect(text).toMatch(/ offset 0\) c$/u)
          // only what is asked of the change itself: no record, no link
          expect(text).not.toMatch(
            /\b(?:exists|join|record_link|record_assignment)\b|record [xr]\b/u,
          )
        }
      }
      // around the question itself it was a matter of minutes
      expect(flat(isTold(stage, sql`o.id`))).not.toMatch(/offset 0\)$/u)
    }
  })

  it('and the changes of records are asked for with one array, which row level security lets the index use', () => {
    for (const who of PEOPLE) {
      const mine = flat(setsOf(who).queries.at(-1) ?? sql``)
      expect(mine).toMatch(/^"mine" as materialized \( select \* from \( select /u)
      expect(mine).toMatch(
        / c\.record_id = any \(array\(select unnest\(s\.ids\) from "seen_0" s\b[^|]*\)\) and "c"\./u,
      )
    }
  })

  it('and a set is looked up "is true", worked out once', () => {
    for (const who of PEOPLE) {
      const { queries, stage } = setsOf(who)
      const text = flat(isTold(stage, sql`o.id`))
      const looked = text.match(
        /\(c\.record_id in \(select unnest\(s\.ids\) from "seen_\d+" s\)\)/gu,
      )
      expect(looked?.length ?? 0, text).toBeGreaterThan(0)
      expect(text.match(/from "seen_\d+" s\)\) is true/gu)).toHaveLength(looked?.length ?? 0)
      const made = queries.map(flat).filter((query) => query.startsWith('"seen_'))
      for (const query of made)
        expect(query).toMatch(/^"seen_\d+" as materialized \(select array\(/u)
    }
  })
})

describe('coversAny, which says that a deleted record is there', () => {
  const FOLDERS = ['db/src', 'libs/definition/src', 'libs/engine/src', 'apps/api/src']
  const callers = (name: RegExp): string[] =>
    FOLDERS.flatMap((folder) =>
      readdirSync(join(ROOT, folder), { recursive: true, encoding: 'utf8' })
        .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'))
        .map((file) => `${folder}/${file.replaceAll('\\', '/')}`),
    ).filter((file) => name.test(readFileSync(join(ROOT, file), 'utf8')))

  it('is asked by the filter of changes and its sets, and is given to nobody else', () => {
    expect(callers(/\bcoversAny\b/u).sort()).toEqual([
      'libs/engine/src/access/change-filter.ts',
      'libs/engine/src/access/operation-sets.ts',
      'libs/engine/src/access/row-filter.ts',
    ])
    // the same as marks: of the records of one operation, for whoever undoes it
    expect(callers(/\banyFilter\b/u).sort()).toEqual([
      'libs/engine/src/access/row-filter.ts',
      'libs/engine/src/access/write-rows.ts',
    ])
    expect(callers(/\browsToUndo\b/u).sort()).toEqual([
      'libs/engine/src/access/write-rows.ts',
      'libs/engine/src/records/undo/world.ts',
    ])
    // the targets of links, deleted or not: for the same, and for the history of a record
    expect(callers(/(?:seenAsTarget|changeFilter)\([^)]*'any'/u).sort()).toEqual([
      'libs/engine/src/records/read/record-history.ts',
      'libs/engine/src/records/undo/members.ts',
    ])
    for (const name of ['coversAny', 'anyFilter', 'rowsToUndo', 'seenAsTarget'])
      expect(Object.keys(engine)).not.toContain(name)
  })

  it('lets the record asked for be deleted and nothing on the way to it', () => {
    let ways = 0
    for (const role of ['near', 'far'])
      for (const type of TYPES) {
        const text = flat(coversAny(readOf(access([role]), type), 'x', AT))
        expect(text, text).toMatch(/^"x"\."project_id" = \$1::uuid and "x"\."type" = \$2 and /u)
        expect(text).not.toContain('"x"."deleted_at"')
        // every record and every link a way goes through, and every assignment
        const passed =
          text.match(/(?<!\.)"?\brecord(?:_link|_assignment)?"? (?:"\w+"|given\b)/gu) ?? []
        const live = text.match(/"\w+"\."deleted_at" is null/gu) ?? []
        expect(live, text).toHaveLength(passed.length)
        ways += passed.length
      }
    expect(ways).toBeGreaterThan(30)
  })
})

describe('the filter of changes', () => {
  it('takes the grant of the person it is asked for and no other', () => {
    const [near, all] = [access(['near']), access(['all'])]
    expect(() => changeFilter(near, readOf(near, 'job'), NONE, AT)).not.toThrow()
    // of a type that is assigned to companies and of one that is not: the filter of assignments asks as well
    for (const type of ['job', 'sheet'] as const)
      expect(() => changeFilter(near, readOf(all, type), NONE, AT)).toThrow(
        'a grant of another person',
      )
    expect(() => armsOf(Object.assign({}, readOf(near, 'job')), NONE)).toThrow('not a grant')
  })

  it('knows the fields by the definition: nothing for a path that is not there', () => {
    const paths = armsOf(readOf(access(['all']), 'job'), NONE).flatMap(({ open }) => open)
    expect(paths).toContain('note')
    expect(paths).toContain('crew.hours')
    // hidden from this role, and what says when the record was opened goes with created_at
    expect(paths).not.toContain('cost')
    expect(paths).toContain('@created')
    const blind = armsOf(readOf(access(['near_blind']), 'job'), NONE).flatMap(({ open }) => open)
    expect(blind).not.toContain('created_at')
    expect(blind).not.toContain('@created')
    expect(blind).toContain('@deleted')
  })

  it('hands every name of the definition over as a parameter', () => {
    const names = /\b(?:job|call|sheet|person|card|proof|spot|note|crew|scan)\b/u
    for (const who of PEOPLE)
      for (const type of TYPES) {
        const { field, target } = changeFilter(who, readOf(who, type), NONE, AT)
        for (const part of [field('c', 'x'), target(sql`c.link_id`)])
          expect(textOf(part).text).not.toMatch(names)
      }
  })
})

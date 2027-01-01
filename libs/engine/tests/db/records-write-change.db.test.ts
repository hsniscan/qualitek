// Changing, deleting and bringing back records (decision 0019 §2 to §5, part 5-4b): what is stored and what the history
// says of it, what is refused and how, and what hangs on a record that is renamed. Requests at random are in
// records-write-random.db.test.ts, and those that meet in records-write-races.db.test.ts.
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { readLinkedBy, readRecords } from '../../src/index.ts'
import type { LinkedBy } from '../../src/index.ts'
import { LIMITS } from '../../src/records/model/limits.ts'
import type { NewRow, RequestRow } from '../../src/records/write/index.ts'
import { change } from '../support.ts'
import { brokenRules, recordOf } from './write-checks.ts'
import {
  changed,
  erased,
  openWriteDatabase,
  opening,
  refusalsOf,
  restored,
  row,
  WRITE_DEFINITION,
  writtenOf,
} from './write-world.ts'
import type { WriteDatabase, WriteProject, Writer, Written } from './write-world.ts'

/** What one of them is called; the made-up types all have one name. */
const NAMES = { part: { tr: 'Parça', en: 'Partword' }, thing: { tr: 'Şey', en: 'Thingword' } }

let db: WriteDatabase
let at: WriteProject
let boss: Writer
beforeAll(async () => {
  const named = Object.entries(NAMES).map(([type, set]) => ({
    ...{ at: ['record_types', type, 'label'], set },
  }))
  db = await openWriteDatabase(change(WRITE_DEFINITION, ...named))
})
afterAll(() => db.close())
beforeEach(async () => {
  at = await db.project()
  boss = await db.person(at, ['opener'])
})

const write = async (rows: readonly RequestRow[], who = boss): Promise<Written> =>
  writtenOf(await db.write(at, who, opening(rows)))
async function there(...rows: readonly NewRow[]): Promise<readonly string[]> {
  expect(refusalsOf(await db.write(at, boss, opening(rows)))).toEqual([])
  return rows.map(({ id }) => id)
}
const query = async <T>(text: string, ...values: unknown[]): Promise<readonly T[]> =>
  (await db.owner.query(text, values)).rows as T[]
/** Of one record: why it is refused, or nothing. */
const told = async (one: RequestRow, who = boss): Promise<readonly string[]> =>
  refusalsOf(await write([one], who))

interface Told {
  readonly path: string
  readonly old_value: unknown
  readonly new_value: unknown
  readonly by_engine: boolean
}
/** What an operation says of a record, as '[path, old, new]'; what the engine did ends with 'engine'. */
const history = async (id: string, operationId: string | null): Promise<readonly unknown[]> =>
  (
    await query<Told>(
      `select path, old_value, new_value, by_engine from record_change
        where record_id = $1 and operation_id = $2 order by seq`,
      ...[id, operationId],
    )
  ).map(({ path, old_value, new_value, by_engine }) => [
    ...[path, old_value, new_value],
    ...(by_engine ? ['engine'] : []),
  ])
const keyOf = async (id: string): Promise<string> => (await recordOf(db.owner, id)).key
const worker = (name: string, employer: string): NewRow => row('person', { name, employer })
const count = async (table: string): Promise<number> =>
  (await query(`select 1 from ${table} where project_id = $1`, at.projectId)).length

describe('a change', () => {
  it('writes what it names and nothing else, and says each thing with what was there', async () => {
    const [thing = ''] = await there(
      row('thing', {
        ...{ mark: 'W01', maker: at.us, weight: 1.5, remark: 'x', colours: ['red'] },
        ends: { left: { heat: 'H1', only_left: 3 }, right: { shade: 'red' } },
      }),
    )
    // a value of a field the definition does not have any more
    await query(`update record set data = data || '{"gone": 1}' where id = $1`, thing)
    const change = {
      ...{ weight: 2, remark: null, day: '2026-12-24', colours: ['red'], sure: false },
      ends: { left: { heat: 'H2', only_left: null } },
    }
    const { operationId, versions, warnings } = await write([changed('thing', thing, 1, change)])
    const stored = await recordOf(db.owner, thing)
    expect(stored.data).toEqual({
      ...{ mark: 'W01', maker: at.us, weight: 2, day: '2026-12-24', colours: ['red'], gone: 1 },
      ...{ sure: false, size: 'medium', thing_seq: 'T-001' },
      ends: { left: { heat: 'H2' }, right: { shade: 'red' } },
    })
    expect([stored.version, versions.get(thing), warnings]).toEqual([2, 2, []])
    expect((await history(thing, operationId)).toSorted()).toEqual([
      ['day', null, '2026-12-24'],
      ['ends.heat', 'H1', 'H2'],
      ['ends.only_left', 3, null],
      ['remark', 'x', null],
      ['weight', 1.5, 2],
    ])
    const [operation] = await query(
      `select kind, record_count, actor_id, actor_party_id, definition_version_id from operation where id = $1`,
      operationId,
    )
    expect(operation).toEqual({
      ...{ kind: 'edit', record_count: 1, actor_id: boss.userId, actor_party_id: at.us },
      definition_version_id: at.versionId,
    })
  })

  it('and what changes it says who did it last', async () => {
    const [box = ''] = await there(row('box', { box_no: '1' }))
    const by = async (): Promise<unknown> =>
      (await query<{ updated_by: string }>('select updated_by from record where id = $1', box))[0]
        ?.updated_by
    const [second, third] = [await db.person(at, ['opener']), await db.person(at, ['opener'])]
    await write([changed('box', box, 1, { box_no: '2' })], second)
    expect(await by()).toBe(second.userId)
    await write([erased('box', box, 2)], third)
    expect(await by()).toBe(third.userId)
    await write([restored('box', box)], second)
    expect(await by()).toBe(second.userId)
  })

  it('that changes nothing writes nothing, and is no refusal; beside others it is named', async () => {
    const [a = '', b = ''] = await there(row('box', { box_no: '1' }), row('box', { box_no: '2' }))
    const before = [await count('operation'), await count('record_change')]
    const same = changed('box', a, 1, { box_no: ' 1 ', holder: null })
    expect(await write([same])).toMatchObject({
      ...{ operationId: null, written: [], refused: [], unchanged: [a] },
      versions: new Map([[a, 1]]),
    })
    expect(await write([changed('box', a, 1, {})])).toMatchObject({ operationId: null })
    expect([await count('operation'), await count('record_change')]).toEqual(before)
    const some = await write([same, changed('box', b, 1, { box_no: '3' })])
    expect([some.written, some.unchanged]).toEqual([[b], [a]])
    expect((await recordOf(db.owner, a)).version).toBe(1)
  })

  it('of somebody who has not seen the last one is refused, whichever comes first', async () => {
    const [box = ''] = await there(row('box', { box_no: '1' }))
    await write([changed('box', box, 1, { box_no: '2' })])
    for (const version of [1, 3])
      expect(await told(changed('box', box, version, { box_no: '3' }))).toEqual([
        'version_conflict',
      ])
    expect(await told(erased('box', box, 1))).toEqual(['version_conflict'])
    // the version is told before anything of the values
    expect(await told(changed('box', box, 1, { nobody: 1 }))).toEqual(['version_conflict'])
    expect(await keyOf(box)).toBe('2')
  })

  it('names a field nobody knows, one that is closed and a wrong value, and empties no required one', async () => {
    const [thing = ''] = await there(row('thing', { mark: 'W01' }))
    const wrong = changed('thing', thing, 1, { nobody: 1, thing_seq: 'T', weight: 'x', mark: null })
    expect(await told(wrong)).toEqual([
      'validation_failed nobody:unknown_field,thing_seq:field_read_only,weight:wrong_type,mark:required',
    ])
    expect((await recordOf(db.owner, thing)).version).toBe(1)
  })

  it('by somebody who does not see the record is answered like one of no record', async () => {
    const [theirs = '', ours = ''] = await there(
      row('box', { box_no: '1', holder: at.them }),
      row('box', { box_no: '2', holder: at.us }),
    )
    const near = await db.person(at, ['near_opener'])
    const elsewhere = randomUUID()
    for (const id of [theirs, elsewhere]) {
      expect(await told(changed('box', id, 1, { box_no: '3' }), near)).toEqual(['not_found'])
      expect(await told(erased('box', id, 1), near)).toEqual(['not_found'])
      expect(await told(restored('box', id), near)).toEqual(['not_found'])
    }
    // the type in the request is that of the record, or there is no such record
    expect(await told(changed('thing', ours, 1, { remark: 'x' }))).toEqual(['not_found'])
    // a record is not given away
    expect(await told(changed('box', ours, 1, { holder: at.them }), near)).toEqual([
      'field_read_only holder:field_read_only',
    ])
    const onlooker = await db.person(at, ['onlooker'])
    const [thing = ''] = await there(row('thing', { mark: 'A' }))
    expect(await told(changed('thing', thing, 1, { remark: 'x' }), onlooker)).toEqual(['forbidden'])
    expect(await told(erased('thing', thing, 1), onlooker)).toEqual(['forbidden'])
  })

  it('of a field that is hidden is answered as one of a field that is not there, though the value stands', async () => {
    const [thing = ''] = await there(row('thing', { mark: 'A', remark: 'secret' }))
    const blind = await db.person(at, ['blind_opener'])
    for (const remark of ['secret', 'other'])
      expect(await told(changed('thing', thing, 1, { remark }), blind)).toEqual([
        'validation_failed remark:unknown_field',
      ])
    expect(await told(changed('thing', thing, 1, { nothing: 'x' }), blind)).toEqual([
      'validation_failed nothing:unknown_field',
    ])
  })

  it('of a field that is called like something every object has', async () => {
    const [scrap = ''] = await there(row('scrap', { words: 'x' }))
    const { operationId } = await write([changed('scrap', scrap, 1, { constructor: 'y' })])
    expect(await history(scrap, operationId)).toEqual([['constructor', null, 'y']])
    expect(await brokenRules(db.owner, at)).toEqual([])
  })

  it('warns when it takes the party away, and not of what was missing before', async () => {
    const [thing = ''] = await there(row('thing', { mark: 'A', maker: at.us }))
    const [first, second] = [
      await write([changed('thing', thing, 1, { maker: null })]),
      await write([changed('thing', thing, 2, { remark: 'x' })]),
    ]
    expect(first.warnings).toEqual([{ id: thing, code: 'party_missing', path: 'maker' }])
    expect(second.warnings).toEqual([])
    expect((await recordOf(db.owner, thing)).party_id).toBeNull()
  })
})

describe('the links of a record', () => {
  let [ann, ben, cem, dan] = ['', '', '', '']
  let near: Writer
  beforeEach(async () => {
    ;[ann = '', ben = '', cem = '', dan = ''] = await there(
      worker('A', at.us),
      worker('B', at.them),
      worker('C', at.us),
      worker('D', at.us),
    )
    near = await db.person(at, ['near_opener'])
  })
  const linksOf = async (id: string, field: string): Promise<readonly unknown[]> =>
    (await recordOf(db.owner, id)).links
      .filter((l) => l.field === field)
      .map((l) => [l.to_id, l.position, ...(l.through === null ? [] : [l.through])])
  const linkIds = async (id: string, field: string): Promise<readonly string[]> =>
    (await recordOf(db.owner, id)).links.filter((l) => l.field === field).map((l) => l.id)

  it('a new list keeps the row of whoever stays, and leaves those that are not seen where they are', async () => {
    const [thing = ''] = await there(
      row('thing', {
        ...{ mark: 'A', maker: at.us },
        friends: { replace: [{ id: ann }, { id: ben }, { id: cem }] },
      }),
    )
    const before = await linkIds(thing, 'friends')
    const friends = { replace: [{ id: cem }, { id: dan }] }
    const { operationId } = await write([changed('thing', thing, 1, { friends })], near)
    // ben stands in place 1, and near does not see that
    expect(await linksOf(thing, 'friends')).toEqual([
      [cem, 0],
      [ben, 1],
      [dan, 2],
    ])
    const after = await linkIds(thing, 'friends')
    expect([after[0], after[1]]).toEqual([before[2], before[1]])
    expect(await history(thing, operationId)).toEqual([
      ['friends', { id: ann, position: 0 }, null],
      ['friends', { id: cem, position: 2 }, { id: cem, position: 0 }],
      ['friends', null, { id: dan, position: 2 }],
    ])
    const more = { replace: [{ id: cem }, { id: dan }, { id: ann }] }
    expect(await told(changed('thing', thing, 2, { friends: more }), near)).toEqual([
      'validation_failed friends:too_many',
    ])
    expect(await brokenRules(db.owner, at)).toEqual([])
  })

  it('one by one: added, moved, changed and taken away, each by its own row', async () => {
    const [thing = ''] = await there(
      row('thing', {
        mark: 'A',
        crew: {
          add: [
            { id: ann, through: { hours: 4 } },
            { id: ann, through: { hours: 2, shade: 'red' } },
            { id: ben, through: { hours: 1 } },
          ],
        },
      }),
    )
    const [first, second, third] = await linkIds(thing, 'crew')
    const crew = {
      add: [{ id: cem, through: { hours: 9 } }],
      update: [
        { link: first, position: 5 },
        { link: second, through: { hours: 3, shade: null } },
      ],
      remove: [third],
    }
    const { operationId } = await write([changed('thing', thing, 1, { crew })])
    expect(await linksOf(thing, 'crew')).toEqual([
      [ann, 1, { hours: 3, note: 'none' }],
      [ann, 5, { hours: 4, note: 'none' }],
      [cem, 6, { hours: 9, note: 'none' }],
    ])
    expect(await history(thing, operationId)).toEqual([
      ['crew', { id: ben, position: 2 }, null],
      ['crew', { id: ann, position: 0 }, { id: ann, position: 5 }],
      ['crew.hours', 2, 3],
      ['crew.shade', 'red', null],
      ['crew', null, { id: cem, position: 6 }],
      ['crew.note', null, 'none', 'engine'],
      ['crew.hours', null, 9],
    ])
    // nobody's link, and one of another record
    const [other = ''] = await there(
      row('thing', { mark: 'B', friends: { replace: [{ id: ann }] } }),
    )
    const [strange] = await linkIds(other, 'friends')
    for (const link of [randomUUID(), strange])
      expect(await told(changed('thing', thing, 2, { crew: { remove: [link] } }))).toEqual([
        'validation_failed crew:link_not_found',
      ])
  })

  it('numbered places: one that is not named stays, one that is emptied stays empty', async () => {
    const set = [
      { slot: 0, id: ann },
      { slot: 1, id: ben },
      { slot: 2, id: ann },
    ]
    const [thing = ''] = await there(row('thing', { mark: 'A', maker: at.us, places: { set } }))
    const before = await linkIds(thing, 'places')
    const change = {
      set: [
        { slot: 0, id: null },
        { slot: 2, id: ann },
        { slot: 3, id: cem },
      ],
    }
    await write([changed('thing', thing, 1, { places: change })], near)
    expect(await linksOf(thing, 'places')).toEqual([
      [ben, 1],
      [ann, 2],
      [cem, 3],
    ])
    expect((await linkIds(thing, 'places')).slice(0, 2)).toEqual(before.slice(1))
    // who stands there and is not seen is replaced all the same (§2, "Sıralı yer")
    await write([changed('thing', thing, 2, { places: { set: [{ slot: 1, id: dan }] } })], near)
    expect(await linksOf(thing, 'places')).toEqual([
      [dan, 1],
      [ann, 2],
      [cem, 3],
    ])
    expect(await brokenRules(db.owner, at)).toEqual([])
  })

  it('a link that turns out to be new needs what a new one needs; one that stands does not', async () => {
    const [thing = ''] = await there(
      row('thing', { mark: 'A', crew: { add: [{ id: ann, through: { hours: 4 } }] } }),
    )
    const again = (...ids: readonly string[]): RequestRow =>
      changed('thing', thing, 1, { crew: { replace: ids.map((id) => ({ id })) } })
    expect(await told(again(ann, cem))).toEqual(['validation_failed crew.hours:required'])
    expect(await told(again(ann, ann))).toEqual(['validation_failed crew.hours:required'])
    expect(await write([again(ann)])).toMatchObject({ unchanged: [thing] })
    expect(await linksOf(thing, 'crew')).toEqual([[ann, 0, { hours: 4, note: 'none' }]])
  })

  it('a record is linked once, and never to itself', async () => {
    const [thing = ''] = await there(
      row('thing', { mark: 'A', friends: { replace: [{ id: ann }] } }),
    )
    const adding = (id: string): RequestRow =>
      changed('thing', thing, 1, { friends: { add: [{ id }] } })
    expect(await told(adding(ann))).toEqual(['validation_failed friends:duplicate'])
    expect(await told(changed('thing', thing, 1, { twin: { id: thing } }))).toEqual([
      'validation_failed twin:link_not_found',
    ])
  })
})

describe('the rows of its tables', () => {
  it('are added, changed and taken out by their ids', async () => {
    const [thing = ''] = await there(
      row('thing', {
        ...{ mark: 'A', readings: { add: [{ point: 'p1', value: 1 }, { point: 'p2' }] } },
        limits: { set: { left: { top: 1 } } },
      }),
    )
    const rowsOf = async (): Promise<readonly unknown[]> =>
      (await recordOf(db.owner, thing)).rows.map((r) => [r.field, r.position, r.row_key, r.data])
    const [, first, second] = (await recordOf(db.owner, thing)).rows.map(({ row_key }) => row_key)
    const change = {
      readings: {
        ...{ add: [{ point: 'p3' }], remove: [second] },
        update: [{ row: first, values: { value: null, unit: 'cm' } }],
      },
      limits: { set: { left: { top: 2 }, right: { top: 5 } } },
    }
    const { operationId } = await write([changed('thing', thing, 1, change)])
    expect(await rowsOf()).toEqual([
      ['limits', 0, 'left', { top: 2 }],
      ['limits', 1, 'right', { top: 5 }],
      ['readings', 0, first, { point: 'p1', unit: 'cm' }],
      ['readings', 2, expect.any(String), { point: 'p3', unit: 'mm' }],
    ])
    const paths = (await history(thing, operationId)).map((one) => (one as unknown[])[0])
    // what is taken out, what changes, what is new; of a row that goes its cells are not told
    expect(paths).toEqual([
      ...['readings', 'readings.unit', 'readings.value', 'limits.top'],
      ...['readings', 'readings.unit', 'readings.point', 'limits', 'limits.top'],
    ])
    expect(await told(changed('thing', thing, 2, { readings: { remove: [second] } }))).toEqual([
      'validation_failed readings:unknown_field',
    ])
    expect(await brokenRules(db.owner, at)).toEqual([])
  })
})

describe('a record that is renamed', () => {
  interface Old {
    readonly record_id: string
    readonly old_key: string
  }
  const oldKeys = (operationId: string | null): Promise<readonly Old[]> =>
    query<Old>(
      'select record_id, old_key from record_key_history where operation_id = $1 order by old_key',
      operationId,
    )

  it('renames all that hang on it, however far, and nothing else of them changes', async () => {
    const [box = ''] = await there(row('box', { box_no: 'B1' }))
    const [part = ''] = await there(row('part', { part_no: 'P1', box: { id: box } }))
    const [thing = '', loose = ''] = await there(
      row('thing', { mark: 'M1', part: { id: part } }),
      row('thing', { mark: 'M2' }),
    )
    const other = await db.person(at, ['opener'])
    const before = await recordOf(db.owner, thing)
    const { operationId, written } = await write([changed('box', box, 1, { box_no: 'B9' })], other)
    expect(written).toEqual([box])
    const keys = ['B9', 'B9|P1', '|B9|P1|M1', '||M2']
    expect(await Promise.all([box, part, thing, loose].map(keyOf))).toEqual(keys)
    // whoever edits what hangs on it meets no conflict: nobody has edited that
    expect(await recordOf(db.owner, thing)).toEqual({
      ...before,
      ...{ key: '|B9|P1|M1', key_match: '|b9|p1|m1' },
    })
    expect((await oldKeys(operationId)).map(({ record_id }) => record_id).toSorted()).toEqual(
      [box, part, thing].toSorted(),
    )
    expect(await query('select 1 from record_change where record_id = $1', part)).toHaveLength(3)
    const [{ n } = { n: 0 }] = await query<{ n: number }>(
      'select record_count as n from operation where id = $1',
      operationId,
    )
    expect(n).toBe(1)
    expect(await brokenRules(db.owner, at)).toEqual([])
  })

  it('that only changes its letters keeps its number, and says the old one', async () => {
    const [box = ''] = await there(row('box', { box_no: 'w01' }))
    const { operationId } = await write([changed('box', box, 1, { box_no: 'W01' })])
    expect(await keyOf(box)).toBe('W01')
    expect(await oldKeys(operationId)).toEqual([{ record_id: box, old_key: 'w01' }])
  })

  it('and others: numbers go round, move up, and are given to a new one, all in one request', async () => {
    const [a = '', b = '', c = '', d = ''] = await there(
      ...['1', '2', '3', '4'].map((box_no) => row('box', { box_no })),
    )
    const to = (id: string, box_no: string, version = 1): RequestRow =>
      changed('box', id, version, { box_no })
    const fresh = row('box', { box_no: '4' })
    expect((await write([to(a, '2'), to(b, '1'), to(c, '5'), to(d, '3'), fresh])).refused).toEqual(
      [],
    )
    expect(await Promise.all([a, b, c, d, fresh.id].map(keyOf))).toEqual(['2', '1', '5', '3', '4'])
    const next = row('box', { box_no: '3' })
    expect((await write([next, erased('box', d, 2)])).refused).toEqual([])
    expect(await brokenRules(db.owner, at)).toEqual([])
  })

  it('to a number that is taken is refused with the fields it named, and who has it when that one is seen', async () => {
    const [ours = '', theirs = '', part = '', twin = ''] = await there(
      row('box', { box_no: '1', holder: at.us }),
      row('box', { box_no: '2', holder: at.them }),
      row('part', { part_no: 'P1' }),
      row('part', { part_no: 'P2' }),
    )
    const near = await db.person(at, ['near_opener'])
    const [hidden] = (await write([changed('box', ours, 1, { box_no: '2' })], near)).refused
    expect([hidden?.code, hidden?.takenBy, JSON.stringify(hidden)]).toEqual([
      ...['key_taken', null],
      expect.not.stringContaining(theirs),
    ])
    const [seen] = (await write([changed('part', part, 1, { part_no: 'p2' })])).refused
    expect(seen).toMatchObject({
      ...{ code: 'key_taken', takenBy: twin },
      fields: [{ path: 'part_no', code: 'duplicate' }],
    })
  })

  it('is refused when what hangs on it cannot follow, and nothing is said of that', async () => {
    const [box = '', part = ''] = await there(
      row('box', { box_no: 'B1' }),
      row('part', { part_no: 'L'.repeat(300) }),
    )
    await write([changed('part', part, 1, { box: { id: box } })])
    const [thing = ''] = await there(row('thing', { mark: 'M'.repeat(190), part: { id: part } }))
    const [refused] = (await write([changed('box', box, 1, { box_no: 'B'.repeat(50) })])).refused
    expect(refused).toMatchObject({
      ...{ code: 'validation_failed', takenBy: null },
      fields: [{ path: 'box_no', code: 'key_too_long' }],
    })
    expect(JSON.stringify(refused)).not.toContain(thing)
    expect(await keyOf(box)).toBe('B1')
  })

  it('three deep: one between that keeps its number follows, and so does what hangs on it', async () => {
    const [box = ''] = await there(row('box', { box_no: 'c' }))
    const [part = ''] = await there(row('part', { part_no: 'p', box: { id: box } }))
    const [thing = '', loose = ''] = await there(
      row('thing', { mark: 'm', box: { id: box }, part: { id: part } }),
      row('thing', { mark: 'm', part: { id: part } }),
    )
    const { refused } = await write([
      changed('box', box, 1, { box_no: 'a' }),
      // too long for a key, which is known only when all keys are worked out
      changed('part', part, 1, { part_no: 'L'.repeat(LIMITS.key) }),
    ])
    expect(refused.map(({ id, fields }) => [id, fields[0]?.code])).toEqual([[part, 'key_too_long']])
    const keys = [await keyOf(part), await keyOf(thing), await keyOf(loose)]
    expect(keys).toEqual(['a|p', 'a|p|m', '|a|p|m'])
    expect(await brokenRules(db.owner, at)).toEqual([])
  })

  it('moves only when those that stand on both come along', async () => {
    const [one = '', two = ''] = await there(
      row('box', { box_no: '1' }),
      row('box', { box_no: '2' }),
    )
    const [part = ''] = await there(row('part', { part_no: 'P', box: { id: one } }))
    const [thing = ''] = await there(
      row('thing', { mark: 'M', box: { id: one }, part: { id: part } }),
    )
    const move = changed('part', part, 1, { box: { id: two } })
    const left = await write([move])
    expect(left.refused.map(({ code, fields }) => [code, fields])).toEqual([
      ['validation_failed', [{ path: 'box', code: 'link_mismatch' }]],
    ])
    // the same to somebody who does not see the thing, and not a word about it
    expect(JSON.stringify(left)).not.toContain(thing)
    expect(await told(changed('thing', thing, 1, { box: { id: two } }))).toEqual([
      'validation_failed part:link_mismatch,box:link_mismatch',
    ])
    const before = await count('operation')
    const both = await write([move, changed('thing', thing, 1, { box: { id: two } })])
    expect([both.refused, both.written]).toEqual([[], [part, thing]])
    expect([await keyOf(thing), await count('operation')]).toEqual(['2|P|M', before + 1])
    expect(await brokenRules(db.owner, at)).toEqual([])
    // what did not fit from before on does not keep the rest from being written
    await query(
      'update record_link set deleted_at = now(), deleted_by = $2 where from_id = $1',
      part,
      boss.userId,
    )
    await query(
      `insert into record_link (account_id, project_id, from_id, field, to_id, created_by)
       values ($1, $2, $3, 'box', $4, $5)`,
      ...[at.accountId, at.projectId, part, one, boss.userId],
    )
    expect(
      await told(changed('thing', thing, 2, { remark: 'x', friends: { replace: [] } })),
    ).toEqual([])
    expect(await told(changed('thing', thing, 3, { box: { id: two }, twin: null }))).toEqual([])
  })

  it('and so do those whose number has nothing to do with it', async () => {
    const [one = '', two = ''] = await there(
      row('box', { box_no: '1' }),
      row('box', { box_no: '2' }),
    )
    const [thing = ''] = await there(row('thing', { mark: 'M', box: { id: one } }))
    const [ticket = ''] = await there(
      row('ticket', { title: 't', about: { id: thing }, shelf: { id: one } }),
    )
    const move = changed('thing', thing, 1, { box: { id: two } })
    expect(await told(move)).toEqual(['validation_failed box:link_mismatch'])
    const along = changed('ticket', ticket, 1, { shelf: { id: two } })
    expect((await write([along, move])).refused).toEqual([])
    // empty says nothing, on either side
    expect(await told(changed('thing', thing, 2, { box: null }))).toEqual([])
    expect(await told(changed('ticket', ticket, 2, { shelf: { id: one } }))).toEqual([])
    expect(await told(changed('thing', thing, 3, { box: { id: one } }))).toEqual([])
  })

  it('is refused for what hangs on it, and not told which record of the request is in the way', async () => {
    const [one = '', two = ''] = await there(
      row('box', { box_no: '1' }),
      row('box', { box_no: '2' }),
    )
    const parts = [one, two].map((box) => row('part', { part_no: 'p', box: { id: box } }))
    const [, other = ''] = await there(...parts)
    // the part of box 2 comes to box 1, where the other one hangs that would have the same number
    const { refused } = await write([
      changed('part', other, 1, { box: { id: one } }),
      ...[changed('box', one, 1, { box_no: '7' }), changed('box', two, 1, { box_no: '8' })],
    ])
    expect(refused.map(({ id, code, takenBy }) => [id, code, takenBy])).toEqual([
      [other, 'key_taken', parts[0]?.id],
      [one, 'key_taken', null],
    ])
  })

  it('takes a number another one of the request wanted that is not written after all', async () => {
    const [box = ''] = await there(row('box', { box_no: '1' }))
    const twice = row('box', { box_no: '1' })
    const lost = row('part', { part_no: 'p', box: { id: twice.id } })
    const own = row('part', { part_no: 'p', box: { id: box } })
    const { written, refused } = await write([twice, lost, own])
    expect(refused.map(({ id, code }) => [id, code])).toEqual([
      [twice.id, 'key_taken'],
      [lost.id, 'validation_failed'],
    ])
    expect([written, await keyOf(own.id)]).toEqual([[own.id], '1|p'])
  })

  it('is refused when too many hang on it; without a new name it is written', async () => {
    const [box = ''] = await there(row('box', { box_no: 'B' }))
    await query(
      `with p as (insert into record (id, account_id, project_id, type, key, data, definition_version_id, created_by, updated_by)
                  select gen_random_uuid(), $1, $2, 'part', 'B|P' || n, jsonb_build_object('part_no', 'P' || n), $3, $4, $4
                    from generate_series(1, 10001) n returning id)
       insert into record_link (account_id, project_id, from_id, field, to_id, created_by)
       select $1, $2, p.id, 'box', $5, $4 from p`,
      ...[at.accountId, at.projectId, at.versionId, boss.userId, box],
    )
    await db.owner.query('analyze record, record_link')
    expect(await told(changed('box', box, 1, { box_no: 'C' }))).toEqual(['too_many_dependents'])
    expect(await told(changed('box', box, 1, { box_no: 'B', holder: at.us }))).toEqual([])
    const [one] = await query<{ id: string }>(
      `select id from record where key = 'B|P1' and project_id = $1`,
      at.projectId,
    )
    await query(
      'update record_link set deleted_at = now(), deleted_by = $2 where from_id = $1',
      one?.id,
      boss.userId,
    )
    const { written } = await write([changed('box', box, 2, { box_no: 'C' })])
    expect(written).toEqual([box])
    const left = await query(
      `select 1 from record where project_id = $1 and key like 'C|%'`,
      at.projectId,
    )
    expect(left).toHaveLength(10_000)
  })
})

describe('a record that is deleted', () => {
  it('goes into the bin with its links, and comes back with them', async () => {
    const [box = '', ann = '', ben = ''] = await there(
      row('box', { box_no: 'B1' }),
      worker('A', at.us),
      worker('B', at.us),
    )
    const [thing = ''] = await there(
      row('thing', {
        ...{ mark: 'M', box: { id: box }, friends: { replace: [{ id: ann }, { id: ben }] } },
        crew: { add: [{ id: ann, through: { hours: 4 } }] },
        readings: { add: [{ point: 'p' }] },
      }),
    )
    const before = await recordOf(db.owner, thing)
    // one that was taken away before does not come back
    await write([changed('thing', thing, 1, { friends: { replace: [{ id: ben }] } })])
    const gone = await write([erased('thing', thing, 2)])
    expect(gone.versions.get(thing)).toBe(3)
    const said = await history(thing, gone.operationId)
    expect(said[0]).toEqual(['@deleted', false, true])
    expect(said.slice(1)).toEqual([
      ['box', { id: box, position: 0 }, null, 'engine'],
      ['crew', { id: ann, position: 0 }, null, 'engine'],
      ['friends', { id: ben, position: 0 }, null, 'engine'],
    ])
    expect(await told(changed('thing', thing, 3, { mark: 'x' }))).toEqual(['record_deleted'])
    expect(await told(erased('thing', thing, 3))).toEqual(['record_deleted'])
    // the number is free, and so is what it was linked to
    const [taker = ''] = await there(row('thing', { mark: 'M', box: { id: box } }))
    expect(await told(restored('thing', thing))).toEqual([
      'key_taken box:duplicate,part:duplicate,mark:duplicate',
    ])
    await write([
      changed('thing', taker, 1, { mark: 'N' }),
      changed('box', box, 1, { box_no: 'B2' }),
    ])
    const back = await write([restored('thing', thing)])
    expect([back.versions.get(thing), back.notRestored]).toEqual([4, []])
    const after = await recordOf(db.owner, thing)
    expect([after.key, after.data, after.rows]).toEqual(['B2||M', before.data, before.rows])
    expect(after.links.map(({ field, to_id, through }) => [field, to_id, through])).toEqual([
      ['box', box, null],
      ['crew', ann, { hours: 4, note: 'none' }],
      ['friends', ben, null],
    ])
    expect(await history(thing, back.operationId)).toEqual([
      ['@deleted', true, false],
      ['box', null, { id: box, position: 0 }, 'engine'],
      ['crew', null, { id: ann, position: 0 }, 'engine'],
      ['friends', null, { id: ben, position: 0 }, 'engine'],
    ])
    expect(await told(restored('thing', thing))).toEqual(['not_deleted'])
    expect(await brokenRules(db.owner, at)).toEqual([])
  })

  it('twice comes back as it was the second time', async () => {
    const [ann = '', ben = ''] = await there(worker('A', at.us), worker('B', at.us))
    const [thing = ''] = await there(
      row('thing', { mark: 'M', friends: { replace: [{ id: ann }] } }),
    )
    await write([erased('thing', thing, 1)])
    await write([restored('thing', thing)])
    await write([changed('thing', thing, 3, { friends: { replace: [{ id: ben }] } })])
    await write([erased('thing', thing, 4)])
    await write([restored('thing', thing)])
    const { links, version } = await recordOf(db.owner, thing)
    expect([links.map(({ to_id }) => to_id), version]).toEqual([[ben], 6])
    expect(await brokenRules(db.owner, at)).toEqual([])
  })

  it('is refused while another one points to it, unless that one goes as well', async () => {
    const [box = ''] = await there(row('box', { box_no: 'B1' }))
    const [part = '', thing = ''] = await there(
      row('part', { part_no: 'P', box: { id: box } }),
      row('thing', { mark: 'M', box: { id: box } }),
    )
    expect(await told(erased('box', box, 1))).toEqual(['record_linked'])
    const half = await write([erased('box', box, 1), erased('part', part, 1)])
    expect([half.written, half.refused.map(({ id, code }) => [id, code])]).toEqual([
      [part],
      [[box, 'record_linked']],
    ])
    // one of them does not go, and so neither does the box
    const wrong = await write([erased('box', box, 1), erased('thing', thing, 7)])
    expect(wrong.refused.map(({ code }) => code)).toEqual(['record_linked', 'version_conflict'])
    expect((await write([erased('box', box, 1), erased('thing', thing, 1)])).refused).toEqual([])
    expect(await brokenRules(db.owner, at)).toEqual([])
  })

  it('stays while one that points to it stays, though that one was to go as well', async () => {
    const [a = ''] = await there(row('thing', { mark: 'A' }))
    const [b = ''] = await there(row('thing', { mark: 'B', twin: { id: a } }))
    await there(row('thing', { mark: 'C', twin: { id: b } }))
    const { operationId, refused } = await write([erased('thing', a, 1), erased('thing', b, 1)])
    expect(refused.map(({ code }) => code)).toEqual(['record_linked', 'record_linked'])
    expect(operationId).toBeNull()
  })

  it('that comes back with another number is still found by the one it had', async () => {
    const [box = ''] = await there(row('box', { box_no: '1' }))
    const [part = ''] = await there(row('part', { part_no: 'p', box: { id: box } }))
    await write([erased('part', part, 1)])
    await write([changed('box', box, 1, { box_no: '2' })])
    const { operationId } = await write([restored('part', part)])
    expect(await keyOf(part)).toBe('2|p')
    const old = 'select record_id, old_key from record_key_history where operation_id = $1'
    expect(await query(old, operationId)).toEqual([{ record_id: part, old_key: '1|p' }])
  })

  it('needs the right to delete it, to go and to come back', async () => {
    // reads every thing, and deletes those of its own company
    const mixed = await db.person(at, ['near_opener', 'onlooker'])
    const [theirs = '', ours = ''] = await there(
      row('thing', { mark: 'T', maker: at.them }),
      row('thing', { mark: 'U', maker: at.us }),
    )
    expect(await told(erased('thing', theirs, 1), mixed)).toEqual(['forbidden'])
    expect(await told(erased('thing', ours, 1), mixed)).toEqual([])
    // of this type the role may change records and not delete them
    expect(await told(restored('scrap', randomUUID()))).toEqual(['forbidden'])
  })

  it('does not come back without what its number stands on; without another link it does, and says so', async () => {
    const [box = '', ann = ''] = await there(row('box', { box_no: 'B1' }), worker('A', at.us))
    const [thing = '', loose = ''] = await there(
      row('thing', { mark: 'M', box: { id: box } }),
      row('thing', { mark: 'N', friends: { replace: [{ id: ann }] } }),
    )
    await write([erased('thing', thing, 1), erased('thing', loose, 1)])
    await write([erased('box', box, 1)])
    await write([erased('person', ann, 1)])
    expect(await told(restored('thing', thing))).toEqual(['target_deleted'])
    const back = await write([restored('thing', loose)])
    expect(back.notRestored).toEqual([{ id: loose, path: 'friends' }])
    expect((await recordOf(db.owner, loose)).links).toEqual([])
    // the box first, then what stands in it
    await write([restored('box', box)])
    expect(await told(restored('thing', thing))).toEqual([])
    expect(await brokenRules(db.owner, at)).toEqual([])
  })

  it('does not come back between links that no longer say the same', async () => {
    const [one = '', two = ''] = await there(
      row('box', { box_no: '1' }),
      row('box', { box_no: '2' }),
    )
    const [part = ''] = await there(row('part', { part_no: 'P', box: { id: one } }))
    const [thing = ''] = await there(
      row('thing', { mark: 'M', box: { id: one }, part: { id: part } }),
    )
    await write([erased('thing', thing, 1)])
    await write([changed('part', part, 1, { box: { id: two } })])
    expect(await told(restored('thing', thing))).toEqual([
      'validation_failed part:link_mismatch,box:link_mismatch',
    ])
  })

  it('is told to be in the bin only to whoever may delete it', async () => {
    const [thing = ''] = await there(row('thing', { mark: 'M', maker: at.us }))
    await write([erased('thing', thing, 1)])
    const near = await db.person(at, ['near_opener'], at.them)
    expect(await told(changed('thing', thing, 2, { mark: 'x' }), near)).toEqual(['not_found'])
    expect(await told(restored('thing', thing), near)).toEqual(['not_found'])
    const own = await db.person(at, ['near_opener'])
    expect(await told(changed('thing', thing, 2, { mark: 'x' }), own)).toEqual(['record_deleted'])
    expect(await told(restored('thing', thing), own)).toEqual([])
  })
})

describe('the same request again', () => {
  it('is answered with what it did, whatever it was', async () => {
    const [a = '', b = ''] = await there(row('box', { box_no: '1' }), row('box', { box_no: '2' }))
    const rows = [
      changed('box', a, 1, { box_no: '9' }),
      erased('box', b, 1),
      changed('box', randomUUID(), 1, {}),
    ]
    const requestId = randomUUID()
    const first = writtenOf(await db.write(at, boss, opening(rows, { requestId })))
    expect(await db.write(at, boss, opening(rows, { requestId }))).toEqual({
      ...{ outcome: 'replayed', operationId: first.operationId, written: [a, b] },
      ...{ notWritten: [rows[2]?.id], proposed: [] },
    })
    expect((await recordOf(db.owner, a)).version).toBe(2)
  })

  it('with other work for the same record is not taken for the one that was done', async () => {
    const [a = '', b = ''] = await there(row('box', { box_no: '1' }), row('box', { box_no: '2' }))
    const all = (id: string): Record<string, RequestRow> => ({
      create: row('box', { box_no: '1' }, id),
      update: changed('box', id, 1, { box_no: '9' }),
      delete: erased('box', id, 1),
      restore: restored('box', id),
    })
    const done: Record<string, readonly [string, RequestRow]> = {}
    const send = async (name: string, one: RequestRow): Promise<void> => {
      const requestId = randomUUID()
      expect((await db.write(at, boss, opening([one], { requestId }))).outcome).toBe('written')
      done[name] = [requestId, one]
    }
    await send('create', row('box', { box_no: '3' }))
    await send('update', changed('box', a, 1, { box_no: '4' }))
    await send('delete', erased('box', b, 1))
    await send('restore', restored('box', b))
    for (const [name, [requestId, { id }]] of Object.entries(done))
      for (const [other, one] of Object.entries(all(id))) {
        const [written, notWritten] = name === other ? [[id], []] : [[], [id]]
        const again = await db.write(at, boss, opening([one], { requestId }))
        expect(again, `${name}, then ${other}`).toMatchObject({
          ...{ outcome: 'replayed', written, notWritten },
        })
      }
    const [requestId, one] = done['update'] ?? ['', changed('box', a, 1, {})]
    const elsewhere = await db.write(at, boss, opening([{ ...one, type: 'part' }], { requestId }))
    expect(elsewhere, 'the same work, of another type').toMatchObject({
      ...{ outcome: 'replayed', written: [], notWritten: [a] },
    })
  })
})

describe('who is in the way of a deletion', () => {
  const linkedBy = (id: string, who: Writer): Promise<LinkedBy> =>
    db.write(at, who, (tx, { access, models, at: project, userId }) =>
      readLinkedBy(tx, { access, models, userId, at: project }, id),
    )

  it('is named as far as the person sees it, and its field', async () => {
    const [box = ''] = await there(row('box', { box_no: 'B', holder: at.us }))
    const [part = '', ours = '', theirs = ''] = await there(
      row('part', { part_no: 'P', box: { id: box } }),
      row('thing', { mark: 'M1', box: { id: box }, maker: at.us }),
      row('thing', { mark: 'M2', box: { id: box }, maker: at.them }),
    )
    const all = [
      { type: 'part', label: NAMES.part, id: part, key: 'B / P' },
      { type: 'thing', label: NAMES.thing, id: ours, key: 'B / M1' },
      { type: 'thing', label: NAMES.thing, id: theirs, key: 'B / M2' },
    ]
    expect(NAMES.part).not.toEqual(NAMES.thing)
    expect(await linkedBy(box, boss)).toEqual({ records: all, hasHidden: false })
    const near = await db.person(at, ['near_opener'])
    const told = await linkedBy(box, near)
    expect(told).toEqual({ records: [all[1]], hasHidden: true })
    // not even what kind of record it is
    expect(JSON.stringify(told)).not.toMatch(
      new RegExp(`${part}|${theirs}|"part"|${NAMES.part.en}`, 'u'),
    )
    // the thing is seen, and that it names this person is not
    const [ann = ''] = await there(worker('A', at.us))
    await there(row('thing', { mark: 'M3', friends: { replace: [{ id: ann }] } }))
    const friendless = await db.person(at, ['friendless'])
    expect(await linkedBy(ann, friendless)).toEqual({ records: [], hasHidden: true })
    expect((await linkedBy(ann, boss)).records).toHaveLength(1)
    expect(await linkedBy(theirs, boss)).toEqual({ records: [], hasHidden: false })
  })

  it('at most twenty of them', async () => {
    const [box = ''] = await there(row('box', { box_no: 'B' }))
    await there(
      ...Array.from({ length: 25 }, (_v, i) =>
        row('part', { part_no: `P${String(i)}`, box: { id: box } }),
      ),
    )
    const { records, hasHidden } = await linkedBy(box, boss)
    expect([records.length, hasHidden]).toEqual([20, false])
  })
})

describe('what the person may do with a record they read', () => {
  const canOf = async (type: string, id: string, who: Writer): Promise<unknown> =>
    db.write(at, who, async (tx, { access, models, at: project, userId }) => {
      const read = access.record(type, 'read')
      if (read === null) throw new Error('reads nothing')
      const reader = { access, models, userId, at: project }
      const [record] = await readRecords(tx, reader, read, [id], [])
      return record?.can
    })

  it('is said of each record, and is what a write then lets through', async () => {
    const [ours = '', theirs = ''] = await there(
      row('box', { box_no: '1', holder: at.us }),
      row('box', { box_no: '2', holder: at.them }),
    )
    const near = await db.person(at, ['near_opener'])
    expect(await canOf('box', ours, near)).toEqual({
      ...{ delete: true, assign: false, writable: ['box_no'] },
    })
    expect(await canOf('box', theirs, near)).toBeUndefined()
    // the right to delete is asked of the record, not only of the type
    const mixed = await db.person(at, ['near_opener', 'onlooker'])
    const [mark = ''] = await there(row('thing', { mark: 'T', maker: at.them }))
    expect(await canOf('thing', mark, mixed)).toMatchObject({ delete: false, writable: [] })
    expect(await canOf('box', theirs, boss)).toEqual({
      ...{ delete: true, assign: false, writable: ['box_no', 'holder'] },
    })
    const [thing = ''] = await there(row('thing', { mark: 'M' }))
    const nothing = { delete: false, assign: false, writable: [] }
    expect(await canOf('thing', thing, await db.person(at, ['onlooker']))).toEqual(nothing)
    const { writable } = (await canOf('thing', thing, boss)) as { writable: readonly string[] }
    expect(writable).toEqual(
      expect.arrayContaining(['mark', 'ends.heat', 'crew.hours', 'readings']),
    )
    // what the engine writes, and a file while none can be sent
    for (const path of ['thing_seq', 'counted', 'plan', 'picture'])
      expect(writable).not.toContain(path)
    const blind = await db.person(at, ['blind_opener'])
    const seen = (await canOf('thing', thing, blind)) as { writable: readonly string[] }
    expect(seen.writable).not.toContain('remark')
  })

  it('is not said of one in the bin', async () => {
    const [box = ''] = await there(row('box', { box_no: '1' }))
    await write([erased('box', box, 1)])
    const [record] = await db.write(at, boss, (tx, { access, models, at: project, userId }) => {
      const [read, bin] = [access.record('box', 'read'), access.record('box', 'delete')]
      if (read === null || bin === null) throw new Error('no right')
      return readRecords(tx, { access, models, userId, at: project }, read, [box], 'all', bin)
    })
    expect(record).toMatchObject({ id: box, key: '1' })
    expect(record).not.toHaveProperty('can')
  })
})

describe('a new version of the definition', () => {
  it('is that of every record and operation written after it, and of no other', async () => {
    const [box = '', gone = ''] = await there(
      row('box', { box_no: '1' }),
      row('box', { box_no: '2' }),
    )
    const [part = ''] = await there(row('part', { part_no: 'P', box: { id: box } }))
    const [next] = await query<{ id: string }>(
      `insert into definition_version (account_id, project_id, version_no, schema_version, document, parent_id,
                                       source, created_by)
       select account_id, project_id, 2, schema_version, document, id, 'screen', created_by
         from definition_version where id = $1 returning id`,
      at.versionId,
    )
    await query(
      'update project set current_definition_id = $1 where id = $2',
      next?.id,
      at.projectId,
    )
    const { operationId } = await write([
      changed('box', box, 1, { box_no: '3' }),
      erased('box', gone, 1),
    ])
    const versions = await query<{ version: string }>(
      `select definition_version_id as version from record where id = any ($1)
        union all select definition_version_id from operation where id = $2`,
      [box, gone],
      operationId,
    )
    expect(versions.map(({ version }) => version)).toEqual([next?.id, next?.id, next?.id])
    // nobody has written the part: its number only follows
    const [follows] = await query(
      'select key, definition_version_id as v from record where id = $1',
      part,
    )
    expect(follows).toEqual({ key: '3|P', v: at.versionId })
  })
})

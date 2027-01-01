// Undoing an operation (decision 0019 §6, part 5-5): everything goes back as it was and can be done again, what was
// changed since stays and is told, and who may not do it writes nothing. Requests at random are in
// records-undo-random.db.test.ts, the rights in records-undo-rights.db.test.ts.
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Undid } from '../../src/index.ts'
import { LIMITS } from '../../src/records/model/limits.ts'
import type { NewRow, RequestRow } from '../../src/records/write/index.ts'
import { brokenRules, recordOf } from './write-checks.ts'
import {
  changed,
  erased,
  openWriteDatabase,
  opening,
  refusalsOf,
  restored,
  row,
  undoing,
  writtenOf,
} from './write-world.ts'
import type { WriteDatabase, WriteProject, Writer } from './write-world.ts'

let db: WriteDatabase
let at: WriteProject
let boss: Writer
beforeAll(async () => {
  db = await openWriteDatabase()
})
afterAll(() => db.close())
beforeEach(async () => {
  at = await db.project()
  boss = await db.person(at, ['opener'])
})

const query = async <T>(text: string, ...values: unknown[]): Promise<readonly T[]> =>
  (await db.owner.query(text, values)).rows as T[]
/** Writes them all and gives the operation. */
async function did(rows: readonly RequestRow[], who = boss): Promise<string> {
  const wrote = await db.write(at, who, opening(rows))
  expect(refusalsOf(wrote)).toEqual([])
  return writtenOf(wrote).operationId ?? ''
}
const one = async (what: NewRow): Promise<string> => {
  await did([what])
  return what.id
}
type Reverted = Extract<Undid, { readonly outcome: 'reverted' }>
async function undo(operation: string | null, who = boss): Promise<Reverted> {
  const undid = await db.write(at, who, undoing(operation))
  if (undid.outcome !== 'reverted') throw new Error(`not undone: ${undid.outcome}`)
  return undid
}
/** 'code path[item]' of everything that stays as it is. */
const stays = ({ skipped }: Reverted): readonly string[] =>
  skipped.map(({ code, fields }) =>
    [code, fields.map(({ path }) => path).join(',')].join(' ').trim(),
  )
/** The whole record without what every write changes. */
async function stateOf(id: string): Promise<object> {
  const { key, data, links, rows } = await recordOf(db.owner, id)
  return {
    ...{ key, data },
    links: links
      .map((l) => ({ id: l.id, field: l.field, to: l.to_id, position: l.position, by: l.through }))
      .sort((a, b) => (a.id < b.id ? -1 : 1)),
    rows: rows
      .map((r) => ({ id: r.id, field: r.field, key: r.row_key, data: r.data }))
      .sort((a, b) => (a.id < b.id ? -1 : 1)),
  }
}
const versionOf = async (id: string): Promise<number> =>
  (await query<{ version: number }>('select version from record where id = $1', id))[0]?.version ??
  0
const isDeleted = async (id: string): Promise<boolean> =>
  (
    await query<{ gone: boolean }>(
      'select deleted_at is not null as gone from record where id = $1',
      id,
    )
  )[0]?.gone === true
const change = async (type: string, id: string, changes: object, who = boss): Promise<string> =>
  did([changed(type, id, await versionOf(id), changes)], who)
const linksOf = async (id: string, field: string): Promise<readonly string[]> =>
  (await recordOf(db.owner, id)).links.filter((l) => l.field === field).map((l) => l.id)
const people = async (count: number): Promise<readonly string[]> => {
  const rows = Array.from({ length: count }, (_v, i) =>
    row('person', { name: `P${String(i)}`, employer: at.us }),
  )
  await did(rows)
  return rows.map(({ id }) => id)
}

describe('what one operation changed', () => {
  it('goes back in every kind of field, comes again, and goes back once more', async () => {
    const box = await one(row('box', { box_no: 'B1' }))
    const other = await one(row('box', { box_no: 'B2' }))
    const [ann = '', bob = '', eve = ''] = await people(3)
    const thing = await one(
      row('thing', {
        ...{ box: { id: box }, mark: 'M1', weight: 5, colours: ['red'], maker: at.us },
        ends: { left: { heat: 'H1' }, right: { heat: 'H2' } },
        friends: { replace: [{ id: ann }, { id: bob }] },
        crew: {
          add: [
            { id: ann, through: { hours: 3 } },
            { id: bob, through: { hours: 4 } },
          ],
        },
        places: { set: [{ slot: 1, id: ann }] },
        readings: {
          add: [
            { point: 'a', value: 1 },
            { point: 'b', value: 2 },
          ],
        },
        limits: { set: { left: { top: 1 } } },
      }),
    )
    const [first = '', second = ''] = await linksOf(thing, 'crew')
    const rows = (await recordOf(db.owner, thing)).rows.filter((r) => r.field === 'readings')
    const before = await stateOf(thing)
    const operation = await change('thing', thing, {
      ...{ box: { id: other }, mark: 'M9', weight: null, colours: ['red', 'blue'], maker: at.them },
      ...{ day: '2026-12-24', sure: true, reason: 'why not' },
      ends: { left: { heat: 'H3' }, right: { heat: null } },
      friends: { replace: [{ id: eve }, { id: ann }] },
      crew: {
        add: [{ id: eve, through: { hours: 1 } }],
        remove: [first],
        update: [{ link: second, position: 7, through: { hours: 9, note: null } }],
      },
      places: {
        set: [
          { slot: 1, id: bob },
          { slot: 3, id: ann },
        ],
      },
      readings: {
        add: [{ point: 'c' }],
        remove: [rows[0]?.row_key],
        update: [{ row: rows[1]?.row_key, values: { value: 7, unit: null } }],
      },
      limits: { set: { left: { top: 2 }, right: { top: 3 } } },
    })
    const after = await stateOf(thing)
    expect(after).not.toEqual(before)
    const back = await undo(operation)
    expect(back).toMatchObject({ records: 1, skipped: [] })
    expect(await stateOf(thing)).toEqual(before)
    const again = await undo(back.operationId)
    expect(again).toMatchObject({ records: 1, skipped: [] })
    expect(await stateOf(thing)).toEqual(after)
    expect(await undo(again.operationId)).toMatchObject({ records: 1, skipped: [] })
    expect(await stateOf(thing)).toEqual(before)
    expect(await versionOf(thing)).toBe(5)
    expect(await brokenRules(db.owner, at)).toEqual([])
  })

  it('is one operation on many records, of several types', async () => {
    const box = await one(row('box', { box_no: 'B1' }))
    const things = Array.from({ length: 30 }, (_v, i) =>
      row('thing', { box: { id: box }, mark: `M${String(i)}`, weight: i }),
    )
    await did(things)
    const states = await Promise.all(things.map(({ id }) => stateOf(id)))
    const operation = await did([
      changed('box', box, 1, { box_no: 'B9' }),
      ...things.map(({ id }, i) =>
        changed('thing', id, 1, { mark: `M${String((i + 1) % 30)}`, weight: null }),
      ),
    ])
    const back = await undo(operation)
    expect(back).toMatchObject({ records: 31, skipped: [] })
    // the numbers had moved along by one, so each was somebody else's
    expect(await Promise.all(things.map(({ id }) => stateOf(id)))).toEqual(states)
    expect(
      await query(
        `select kind, record_count, reverts_operation_id as reverts, definition_version_id as version,
                actor_party_id as party from operation where id = $1`,
        back.operationId,
      ),
    ).toEqual([
      { kind: 'revert', record_count: 31, reverts: operation, version: at.versionId, party: at.us },
    ])
    expect(await brokenRules(db.owner, at)).toEqual([])
  })

  it('renames what hangs on a record back, and leaves those as they are but for their number', async () => {
    const box = await one(row('box', { box_no: 'B1' }))
    const part = await one(row('part', { box: { id: box }, part_no: 'P1' }))
    const thing = await one(row('thing', { box: { id: box }, part: { id: part }, mark: 'M1' }))
    const operation = await change('box', box, { box_no: 'B7' })
    expect((await recordOf(db.owner, thing)).key).toBe('B7|P1|M1')
    await undo(operation)
    expect((await recordOf(db.owner, thing)).key).toBe('B1|P1|M1')
    expect(await versionOf(thing)).toBe(1)
    expect(await brokenRules(db.owner, at)).toEqual([])
  })

  it('a value somebody changed since stays, and is told; one that was put back goes', async () => {
    const thing = await one(row('thing', { mark: 'M1', weight: 1, remark: 'a', size: 's' }))
    const operation = await change('thing', thing, {
      ...{ weight: 2, remark: 'b', size: 'm', ends: { left: { heat: 'H1' } } },
    })
    const other = await db.person(at, ['opener'])
    await change('thing', thing, { weight: 3, remark: 'c', ends: { left: { heat: 'H2' } } }, other)
    await change('thing', thing, { remark: 'b' }, other)
    const undid = await undo(operation)
    expect(undid.skipped).toEqual([
      {
        ...{ type: 'thing', id: thing, code: 'changed', whole: false },
        fields: [{ path: 'weight' }, { path: 'ends.heat', item: 'left' }],
      },
    ])
    const { data } = await recordOf(db.owner, thing)
    expect(data).toMatchObject({
      weight: 3,
      remark: 'a',
      size: 's',
      ends: { left: { heat: 'H2' } },
    })
    // it was undone, although not all of it
    expect((await db.write(at, boss, undoing(operation))).outcome).toBe('already_reverted')
    expect(await brokenRules(db.owner, at)).toEqual([])
  })

  it('when nothing is left to undo, nothing is written and it can still be undone', async () => {
    const box = await one(row('box', { box_no: 'B1' }))
    const operation = await change('box', box, { box_no: 'B2' })
    const later = await change('box', box, { box_no: 'B3' })
    expect(await undo(operation)).toMatchObject({ operationId: null, records: 0 })
    expect(stays(await undo(operation))).toEqual(['changed box_no'])
    expect(await versionOf(box)).toBe(3)
    await undo(later)
    expect(await undo(operation)).toMatchObject({ records: 1, skipped: [] })
    expect((await recordOf(db.owner, box)).key).toBe('B1')
  })

  it('a number that is taken by now: the record stays with everything it has', async () => {
    const box = await one(row('box', { box_no: 'B1' }))
    const [a, b] = [
      await one(row('thing', { box: { id: box }, mark: 'M1', weight: 1 })),
      await one(row('thing', { box: { id: box }, mark: 'M2', weight: 1 })),
    ]
    const operation = await did([
      changed('thing', a, 1, { mark: 'M8', weight: 2 }),
      changed('thing', b, 1, { mark: 'M9', weight: 2 }),
    ])
    await one(row('thing', { box: { id: box }, mark: 'm1' }))
    const undid = await undo(operation)
    expect(undid).toMatchObject({
      records: 1,
      skipped: [{ id: a, code: 'key_taken', whole: true }],
    })
    expect((await recordOf(db.owner, a)).data).toMatchObject({ mark: 'M8', weight: 2 })
    expect((await recordOf(db.owner, b)).data).toMatchObject({ mark: 'M2', weight: 1 })
    expect(await brokenRules(db.owner, at)).toEqual([])
  })

  it('links that would not say the same any more: the record stays as a whole, and that is told', async () => {
    const [b1, b2] = [
      await one(row('box', { box_no: 'B1' })),
      await one(row('box', { box_no: 'B2' })),
    ]
    const part = await one(row('part', { part_no: 'P', box: { id: b1 } }))
    const thing = await one(row('thing', { mark: 'M', part: { id: part }, box: { id: b1 } }))
    const operation = await did([
      changed('part', part, 1, { box: { id: b2 } }),
      changed('thing', thing, 1, { box: { id: b2 }, weight: 5 }),
    ])
    await one(row('thing', { mark: 'N', part: { id: part }, box: { id: b2 } }))
    const undid = await undo(operation)
    expect(undid.records).toBe(0)
    expect(undid.skipped).toEqual([
      { type: 'part', id: part, code: 'invalid', whole: true, fields: [{ path: 'box' }] },
      {
        ...{ type: 'thing', id: thing, code: 'invalid', whole: true },
        fields: [{ path: 'part' }, { path: 'box' }],
      },
    ])
    // which is not among the fields
    expect((await recordOf(db.owner, thing)).data).toMatchObject({ weight: 5 })
    expect(await brokenRules(db.owner, at)).toEqual([])
  })

  it('a link that only comes back has to say the same as the others too', async () => {
    const [b1, b2] = [
      await one(row('box', { box_no: 'B1' })),
      await one(row('box', { box_no: 'B2' })),
    ]
    const part = await one(row('part', { part_no: 'P', box: { id: b1 } }))
    const thing = await one(row('thing', { mark: 'M', part: { id: part }, box: { id: b1 } }))
    const operation = await change('thing', thing, { box: null })
    await change('part', part, { box: { id: b2 } })
    const undid = await undo(operation)
    expect(undid).toMatchObject({ records: 0, skipped: [{ id: thing, whole: true }] })
    expect(stays(undid)).toEqual(['invalid part,box'])
    expect(await brokenRules(db.owner, at)).toEqual([])
  })

  it('a value the operation itself put back is none of its changes, whoever wrote there since', async () => {
    const thing = await one(row('thing', { mark: 'M1', weight: 1, remark: 'a' }))
    const operation = await change('thing', thing, { weight: 2, remark: 'b' })
    // as an import may, which writes one place twice
    await query(
      `insert into record_change (account_id, project_id, operation_id, record_id, record_type, path,
                                  old_value, new_value, created_by)
       values ($1, $2, $3, $4, 'thing', 'weight', '2', '1', $5)`,
      ...[at.accountId, at.projectId, operation, thing, boss.userId],
    )
    await query(`update record set data = data || '{"weight": 1}' where id = $1`, thing)
    await change('thing', thing, { weight: 9 })
    expect(await undo(operation)).toMatchObject({ records: 1, skipped: [] })
    expect((await recordOf(db.owner, thing)).data).toMatchObject({ weight: 9, remark: 'a' })
  })

  it('a record on whose number too many hang by now stays as a whole', async () => {
    const box = await one(row('box', { box_no: 'B' }))
    const operation = await change('box', box, { box_no: 'C', holder: at.us })
    await query(
      `with p as (insert into record (id, account_id, project_id, type, key, data, definition_version_id,
                                      created_by, updated_by)
                  select gen_random_uuid(), $1, $2, 'part', 'C|P' || n, jsonb_build_object('part_no', 'P' || n),
                         $3, $4, $4
                    from generate_series(1, 10001) n returning id)
       insert into record_link (account_id, project_id, from_id, field, to_id, created_by)
       select $1, $2, p.id, 'box', $5, $4 from p`,
      ...[at.accountId, at.projectId, at.versionId, boss.userId, box],
    )
    await query('analyze record, record_link')
    expect(await undo(operation)).toMatchObject({
      records: 0,
      skipped: [{ id: box, code: 'too_many_dependents', whole: true, fields: [] }],
    })
    expect((await recordOf(db.owner, box)).key).toBe('C')
  })

  it('a field that was empty and is needed by now, or has to have another form, stays', async () => {
    const thing = await one(row('thing', { mark: 'M1' }))
    const operation = await change('thing', thing, { sure: true, reason: 'r' })
    await change('thing', thing, { sure: false })
    await change('thing', thing, { sure: true })
    // `sure` would go back to no and with it the reason is not needed; alone it is
    expect(stays(await undo(operation))).toEqual([])
    const again = await change('thing', thing, { sure: true, reason: 'r' })
    await change('thing', thing, { sure: false })
    const undid = await undo(again)
    expect(stays(undid)).toEqual(['changed sure'])
    expect((await recordOf(db.owner, thing)).data).toMatchObject({ sure: false })
  })
})

describe('links and rows', () => {
  it('the only link of a field goes back as a whole, or stays', async () => {
    const [a, b, c] = [
      await one(row('box', { box_no: 'A' })),
      await one(row('box', { box_no: 'B' })),
      await one(row('box', { box_no: 'C' })),
    ]
    const thing = await one(row('thing', { box: { id: a }, mark: 'M1' }))
    const operation = await change('thing', thing, { box: { id: b } })
    const later = await change('thing', thing, { box: { id: c } })
    expect(stays(await undo(operation))).toEqual(['changed box'])
    await undo(later)
    await undo(operation)
    expect((await recordOf(db.owner, thing)).key).toBe('A||M1')
    const away = await change('thing', thing, { box: null, weight: 3 })
    await did([erased('box', a, 1)])
    expect(stays(await undo(away))).toEqual(['target_deleted box'])
    expect(await brokenRules(db.owner, at)).toEqual([])
  })

  it('in a list each link by itself: what was changed beside it, linked again, or is one too many', async () => {
    const [ann = '', bob = '', eve = '', max = ''] = await people(4)
    const thing = await one(row('thing', { mark: 'M1', friends: { replace: [{ id: ann }] } }))
    const [toAnn = ''] = await linksOf(thing, 'friends')
    const away = await change('thing', thing, { friends: { remove: [toAnn] } })
    await change('thing', thing, { friends: { add: [{ id: ann }] } })
    expect(stays(await undo(away))).toEqual(['duplicate friends'])
    const [again = ''] = await linksOf(thing, 'friends')
    const third = await change('thing', thing, { friends: { remove: [again] } })
    await change('thing', thing, { friends: { add: [bob, eve, max].map((id) => ({ id })) } })
    expect(stays(await undo(third))).toEqual(['too_many friends'])

    const added = await change('thing', thing, {
      crew: { add: [ann, bob].map((id) => ({ id, through: { hours: 1 } })) },
    })
    const [first = '', second = ''] = await linksOf(thing, 'crew')
    const more = await change('thing', thing, {
      crew: { update: [{ link: first, through: { hours: 2 } }] },
    })
    const undid = await undo(added)
    expect(undid.skipped).toEqual([
      {
        ...{ type: 'thing', id: thing, code: 'changed', whole: false },
        fields: [{ path: 'crew', item: first }],
      },
    ])
    expect(await linksOf(thing, 'crew')).toEqual([first])
    // what came back is asked for what was written beside it since as well
    const redone = await undo(undid.operationId)
    expect(await linksOf(thing, 'crew')).toEqual([first, second])
    await change('thing', thing, { crew: { update: [{ link: second, through: { note: 'n' } }] } })
    expect(stays(await undo(redone.operationId))).toEqual(['changed crew'])
    await undo(more)
    expect(await brokenRules(db.owner, at)).toEqual([])
  })

  it('what was changed beside a link and changed back is as the operation left it', async () => {
    const [ann = ''] = await people(1)
    const thing = await one(row('thing', { mark: 'M1' }))
    const added = await change('thing', thing, {
      crew: { add: [{ id: ann, through: { hours: 1 } }] },
    })
    const [link = ''] = await linksOf(thing, 'crew')
    for (const hours of [2, 1])
      await change('thing', thing, { crew: { update: [{ link, through: { hours } }] } })
    expect(await undo(added)).toMatchObject({ records: 1, skipped: [] })
    expect(await linksOf(thing, 'crew')).toEqual([])
  })

  it('a numbered place is one thing, and the others are not touched', async () => {
    const [ann = '', bob = '', eve = ''] = await people(3)
    const thing = await one(
      row('thing', { mark: 'M1', places: { set: [0, 1].map((slot) => ({ slot, id: ann })) } }),
    )
    const operation = await change('thing', thing, {
      places: { set: [0, 1].map((slot) => ({ slot, id: bob })) },
    })
    await change('thing', thing, { places: { set: [{ slot: 1, id: eve }] } })
    expect(stays(await undo(operation))).toEqual(['changed places'])
    const { links } = await recordOf(db.owner, thing)
    expect(links.map((l) => [l.position, l.to_id])).toEqual([
      [0, ann],
      [1, eve],
    ])
  })

  it('a row of a table with what was written into it since stays; one for an option there is once', async () => {
    const thing = await one(row('thing', { mark: 'M1' }))
    const added = await change('thing', thing, {
      readings: { add: [{ point: 'a' }, { point: 'b' }] },
      limits: { set: { left: { top: 1 } } },
    })
    const rows = (await recordOf(db.owner, thing)).rows
    const a = rows.find((r) => r.data['point'] === 'a')?.row_key
    await change('thing', thing, { readings: { update: [{ row: a, values: { value: 5 } }] } })
    const undid = await undo(added)
    expect(undid.skipped).toEqual([
      {
        ...{ type: 'thing', id: thing, code: 'changed', whole: false },
        fields: [{ path: 'readings', item: a }],
      },
    ])
    expect((await recordOf(db.owner, thing)).rows.map((r) => r.row_key)).toEqual([a])
    await change('thing', thing, { limits: { set: { left: { top: 9 } } } })
    const redone = await undo(undid.operationId)
    expect(redone.skipped).toEqual([
      {
        ...{ type: 'thing', id: thing, code: 'duplicate', whole: false },
        fields: [{ path: 'limits', item: 'left' }],
      },
    ])
    expect(await brokenRules(db.owner, at)).toEqual([])
  })
})

it('a row does not come back into a table that is full by now', async () => {
  const add = Array.from({ length: LIMITS.rows }, (_v, i) => ({ point: String(i) }))
  const thing = await one(row('thing', { mark: 'M1', readings: { add } }))
  const [first] = (await recordOf(db.owner, thing)).rows
  const operation = await change('thing', thing, { readings: { remove: [first?.row_key] } })
  await change('thing', thing, { readings: { add: [{ point: 'new' }] } })
  expect(stays(await undo(operation))).toEqual(['too_many readings'])
  expect((await recordOf(db.owner, thing)).rows).toHaveLength(LIMITS.rows)
})

describe('what an operation opened, deleted or brought back', () => {
  it('goes to the bin, comes back, and goes again', async () => {
    const rows = [row('box', { box_no: 'B1' }), row('ticket', { title: 't' })]
    const [box = '', ticket = ''] = rows.map(({ id }) => id)
    const thing = row('thing', { box: { id: box }, mark: 'M1' })
    const operation = await did([...rows, thing])
    const before = await stateOf(thing.id)
    const back = await undo(operation)
    expect(back).toMatchObject({ records: 3, skipped: [] })
    for (const id of [box, ticket, thing.id]) expect(await isDeleted(id)).toBe(true)
    const again = await undo(back.operationId)
    expect(await stateOf(thing.id)).toEqual(before)
    await undo(again.operationId)
    expect(await isDeleted(thing.id)).toBe(true)
    // a number is never given twice
    const next = row('ticket', { title: 'u' })
    await did([next])
    expect((await recordOf(db.owner, next.id)).key).toBe('TK-002')
    expect(await brokenRules(db.owner, at)).toEqual([])
  })

  it('a deleted record comes back with its links, and what somebody took away before stays away', async () => {
    const box = await one(row('box', { box_no: 'B1' }))
    const [ann = '', bob = ''] = await people(2)
    const thing = await one(
      row('thing', {
        box: { id: box },
        mark: 'M1',
        friends: { replace: [{ id: ann }, { id: bob }] },
      }),
    )
    const [toAnn = ''] = await linksOf(thing, 'friends')
    await change('thing', thing, { friends: { remove: [toAnn] } })
    const before = await stateOf(thing)
    const operation = await did([erased('thing', thing, 2)])
    const back = await undo(operation)
    expect(await stateOf(thing)).toEqual(before)
    const engine = await query<{ by_engine: boolean }>(
      'select by_engine from record_change where operation_id = $1 and link_id is not null',
      back.operationId,
    )
    expect(engine).toEqual([{ by_engine: true }, { by_engine: true }])
    await undo(back.operationId)
    expect(await isDeleted(thing)).toBe(true)
    expect(await brokenRules(db.owner, at)).toEqual([])
  })

  it('bringing back is undone as well, but not over what somebody wrote since', async () => {
    const [a, b] = [await one(row('box', { box_no: 'A' })), await one(row('box', { box_no: 'B' }))]
    await did([erased('box', a, 1), erased('box', b, 1)])
    const operation = await did([restored('box', a), restored('box', b)])
    const other = await db.person(at, ['opener'])
    await change('box', b, { box_no: 'BB' }, other)
    const undid = await undo(operation)
    expect(undid).toMatchObject({ records: 1, skipped: [{ id: b, code: 'changed', fields: [] }] })
    expect([await isDeleted(a), await isDeleted(b)]).toEqual([true, false])
  })

  it('only the last deletion of a record is undone', async () => {
    const box = await one(row('box', { box_no: 'A' }))
    const [ann = ''] = await people(1)
    const thing = await one(row('thing', { mark: 'M1', friends: { replace: [{ id: ann }] } }))
    const first = await did([erased('thing', thing, 1)])
    await did([restored('thing', thing)])
    await change('thing', thing, { friends: { replace: [] }, box: { id: box } })
    const last = await did([erased('thing', thing, 4)])
    expect(stays(await undo(first))).toEqual(['changed'])
    await undo(last)
    const { links } = await recordOf(db.owner, thing)
    expect(links.map((l) => l.field)).toEqual(['box'])
  })

  it('stays when somebody points to it, and with it what it stands on', async () => {
    const [box, part, spare] = [
      row('box', { box_no: 'B1' }),
      row('part', { part_no: 'P1' }),
      row('box', { box_no: 'B2' }),
    ]
    const own = { ...part, values: { part_no: 'P1', box: { id: box.id } } }
    const operation = await did([box, own, spare])
    await one(row('thing', { mark: 'M1', part: { id: part.id } }))
    const undid = await undo(operation)
    expect(undid.records).toBe(1)
    expect(undid.skipped.map(({ id, code }) => [id, code])).toEqual([
      [box.id, 'linked'],
      [part.id, 'linked'],
    ])
    expect(await isDeleted(spare.id)).toBe(true)
    expect(await brokenRules(db.owner, at)).toEqual([])
  })

  it('goes when the operation itself had linked it, unless that link stays', async () => {
    const thing = await one(row('thing', { mark: 'M1' }))
    const [a, b] = [row('box', { box_no: 'A' }), row('box', { box_no: 'B' })]
    const first = await did([a, changed('thing', thing, 1, { box: { id: a.id } })])
    expect(await undo(first)).toMatchObject({ records: 2, skipped: [] })
    const second = await did([b, changed('thing', thing, 3, { box: { id: b.id }, mark: 'M2' })])
    // the number the thing had is taken, so it stays with its link, and the box with it
    await one(row('thing', { mark: 'M1' }))
    expect(stays(await undo(second))).toEqual(['linked', 'key_taken box,mark'])
    expect(await isDeleted(b.id)).toBe(false)
    expect(await brokenRules(db.owner, at)).toEqual([])
  })

  it('what does not come back takes those with it that need it, and the links to it', async () => {
    const [box, lid] = [row('box', { box_no: 'B1' }), row('box', { box_no: 'L1' })]
    const part = row('part', { part_no: 'P1', box: { id: box.id } })
    const [ticket, thing] = [
      row('ticket', { title: 't', shelf: { id: box.id } }),
      row('thing', { mark: 'M1', box: { id: lid.id } }),
    ]
    const deep = row('thing', { mark: 'M2', part: { id: part.id } })
    await did([box, lid, part, ticket, thing, deep])
    const operation = await did(
      [deep, part, ticket, thing, box, lid].map(({ type, id }) => erased(type, id, 1)),
    )
    await one(row('box', { box_no: 'B1' }))
    const undid = await undo(operation)
    expect(undid.skipped.map(({ id, code, fields }) => [id, code, fields])).toEqual([
      // it needs the part, which needs the box
      [deep.id, 'target_deleted', []],
      [part.id, 'target_deleted', []],
      // the shelf is no part of its number, and it does without
      [ticket.id, 'target_deleted', [{ path: 'shelf' }]],
      [box.id, 'key_taken', [{ path: 'box_no' }]],
    ])
    expect(undid.records).toBe(3)
    expect((await recordOf(db.owner, thing.id)).key).toBe('L1||M1')
    expect(await brokenRules(db.owner, at)).toEqual([])
  })

  it('the number of a record that is opened again in its place: it stays in the bin', async () => {
    const box = await one(row('box', { box_no: 'B1' }))
    const next = row('box', { box_no: 'B1' })
    const operation = await did([erased('box', box, 1), next])
    expect(await undo(operation)).toMatchObject({ records: 2, skipped: [] })
    expect([await isDeleted(box), await isDeleted(next.id)]).toEqual([false, true])
    expect(await brokenRules(db.owner, at)).toEqual([])
  })

  it('a record that was thrown away since stays there', async () => {
    const [a, b] = [await one(row('box', { box_no: 'A' })), await one(row('box', { box_no: 'B' }))]
    const operation = await did([
      changed('box', a, 1, { box_no: 'AA' }),
      changed('box', b, 1, { box_no: 'BB' }),
    ])
    await did([erased('box', a, 2)])
    const undid = await undo(operation)
    expect(undid).toMatchObject({ records: 1, skipped: [{ id: a, code: 'record_deleted' }] })
    expect((await recordOf(db.owner, b)).key).toBe('B')
  })

  it('a step, or a state it was moved to, keeps it; one it had before it was deleted does not', async () => {
    const [a, b] = [row('box', { box_no: 'A' }), row('box', { box_no: 'B' })]
    const operation = await did([a, b])
    const step = (id: string): Promise<unknown> =>
      db.owner.query(
        `insert into step_instance (account_id, project_id, record_id, workflow, step, submitted_by, created_by)
         values ($1, $2, $3, 'w', 's', $4, $4)`,
        [at.accountId, at.projectId, id, boss.userId],
      )
    const moved = (id: string, from: string | null): Promise<unknown> =>
      db.owner.query(
        `insert into state_history (account_id, project_id, record_id, workflow, from_state, to_state,
                                    changed_by, created_by)
         values ($1, $2, $3, 'w', $4, 'done', $5, $5)`,
        [at.accountId, at.projectId, id, from, boss.userId],
      )
    await step(a.id)
    await moved(b.id, null)
    expect(await undo(operation)).toMatchObject({
      records: 1,
      skipped: [{ id: a.id, code: 'changed' }],
    })
    await did([erased('box', a.id, 1)])
    const back = await did([restored('box', a.id), restored('box', b.id)])
    await moved(b.id, 'open')
    const undid = await undo(back)
    expect(undid).toMatchObject({ records: 1, skipped: [{ id: b.id, code: 'changed' }] })
    expect(await isDeleted(a.id)).toBe(true)
  })
})

describe('the request', () => {
  it('sent again is answered and not done twice; its id for another operation is refused', async () => {
    const box = await one(row('box', { box_no: 'B1' }))
    const [first, second] = [
      await change('box', box, { box_no: 'B2' }),
      await change('box', box, { box_no: 'B3' }),
    ]
    const requestId = randomUUID()
    const undid = await db.write(at, boss, undoing(second, { requestId }))
    if (undid.outcome !== 'reverted') throw new Error(undid.outcome)
    expect(await db.write(at, boss, undoing(second, { requestId }))).toEqual({
      ...{ outcome: 'replayed', operationId: undid.operationId, records: 1 },
    })
    const taken = async (operation: string): Promise<string> =>
      (await db.write(at, boss, undoing(operation, { requestId }))).outcome
    expect(await taken(first)).toBe('request_taken')
    // nor was a write with its id done, although the undoing changed the same record
    const other = changed('box', box, 4, { box_no: 'B9' })
    expect(await db.write(at, boss, opening([other], { requestId }))).toEqual({
      ...{ outcome: 'replayed', operationId: undid.operationId, written: [], notWritten: [box] },
      proposed: [],
    })
    expect((await recordOf(db.owner, box)).key).toBe('B2')
  })

  it('of another person, or for nothing that is there', async () => {
    const operation = await did([row('box', { box_no: 'B1' })])
    const outcome = async (id: string, more = {}, who = boss): Promise<string> =>
      (await db.write(at, who, undoing(id, more))).outcome
    expect(await outcome(operation, { person: randomUUID() })).toBe('person_changed')
    expect(await outcome(randomUUID())).toBe('not_found')
    const elsewhere = await db.project()
    const stranger = await db.person(elsewhere, ['opener'])
    expect((await db.write(elsewhere, stranger, undoing(operation))).outcome).toBe('not_found')
    await undo(operation)
    expect(await outcome(operation)).toBe('already_reverted')
    await db.owner.query('update operation set record_count = 10001 where id = $1', [operation])
    const large = await did([row('box', { box_no: 'B5' })])
    await db.owner.query('update operation set record_count = 10001 where id = $1', [large])
    expect(await outcome(large)).toBe('not_revertible')
  })
})

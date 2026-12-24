// Opening records (decision 0019 §4, part 5-4a): what is stored, what the history says, what is refused and that the
// others are written all the same. Who else writes at the moment is in records-write-races.db.test.ts.
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { IdTakenError } from '../../src/records/write/index.ts'
import type { Wrote, NewRow } from '../../src/records/write/index.ts'
import { brokenRules, recordOf } from './write-checks.ts'
import { openWriteDatabase, opening, refusalsOf, row, writtenOf } from './write-world.ts'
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

const open = (rows: readonly NewRow[], who = boss): Promise<Wrote> =>
  db.write(at, who, opening(rows))
/** Records that are there from the beginning, by their ids. */
async function there(...rows: readonly NewRow[]): Promise<readonly string[]> {
  expect(refusalsOf(await open(rows))).toEqual([])
  return rows.map(({ id }) => id)
}
const query = async <T>(text: string, ...values: unknown[]): Promise<readonly T[]> =>
  (await db.owner.query(text, values)).rows as T[]
const count = async (table: string): Promise<number> =>
  (await query(`select 1 from ${table} where project_id = $1`, at.projectId)).length
const TAKEN = 'key_taken box:duplicate,part:duplicate,mark:duplicate'

const worker = (name: string, employer: string): NewRow => row('person', { name, employer })

describe('a record with a value of every type', () => {
  it('is stored, and its history alone tells the same', async () => {
    const [box = '', part = '', ann = '', ben = ''] = await there(
      row('box', { box_no: 'B|1' }),
      row('part', { part_no: 'P1' }),
      worker('A', at.us),
      worker('B', at.them),
    )
    const thing = row('thing', {
      ...{ box: { id: box }, part: { id: part }, mark: ' W01 ', remark: 'one\ntwo', weight: 1.5 },
      ...{ day: '2026-12-23', moment: '2026-12-23T12:15:00+03:00', sure: true, reason: 'because' },
      ...{ colour: 'red', colours: ['blue', 'red'], maker: at.us, span: { from: 1, to: 2 } },
      ends: { left: { heat: 'H1', only_left: 3 }, right: { shade: 'red' } },
      friends: { replace: [{ id: ann }, { id: ben }] },
      crew: {
        add: [
          { id: ann, through: { hours: 4 } },
          { id: ann, position: 7, through: { hours: 2, note: 'x' } },
        ],
      },
      places: {
        set: [
          { slot: 0, id: ann },
          { slot: 2, id: ann },
          { slot: 1, id: null },
        ],
      },
      readings: {
        add: [
          { point: 'p1', value: 0.5 },
          { point: 'p2', unit: 'cm' },
        ],
      },
      limits: { set: { right: { top: 9 } } },
    })
    const created = writtenOf(await open([thing]))
    expect(created).toMatchObject({ written: [thing.id], refused: [], warnings: [] })
    const stored = await recordOf(db.owner, thing.id)
    expect(stored).toMatchObject({
      ...{ type: 'thing', version: 1, key: 'B\\|1||P1|W01' },
      ...{ party_id: at.us, created_party_id: at.us, definition_version_id: at.versionId },
      ...{ created_by: boss.userId, updated_by: boss.userId },
      data: {
        ...{ mark: 'W01', remark: 'one\ntwo', weight: 1.5, day: '2026-12-23', sure: true },
        ...{ moment: '2026-12-23T09:15:00.000Z', size: 'medium', thing_seq: 'T-001', maker: at.us },
        ends: { left: { heat: 'H1', only_left: 3 }, right: { shade: 'red' } },
      },
    })
    const links = (field: string): unknown =>
      stored.links.filter((l) => l.field === field).map((l) => [l.to_id, l.position, l.through])
    expect(links('friends')).toEqual([
      [ann, 0, null],
      [ben, 1, null],
    ])
    expect(links('crew')).toEqual([
      [ann, 7, { hours: 2, note: 'x' }],
      [ann, 8, { hours: 4, note: 'none' }],
    ])
    expect(links('places')).toEqual([
      [ann, 0, null],
      [ann, 2, null],
    ])
    expect(stored.rows.map((r) => [r.field, r.position, r.data])).toEqual([
      ['limits', 0, { top: 9 }],
      ['readings', 0, { point: 'p1', unit: 'mm', value: 0.5 }],
      ['readings', 1, { point: 'p2', unit: 'cm' }],
    ])
    expect(stored.rows[0]).toMatchObject({ row_key: 'right' })
    expect(await brokenRules(db.owner, at)).toEqual([])
  })

  it('and what the engine wrote is told apart from what the person did', async () => {
    const [ann = ''] = await there(worker('A', at.us))
    const near = await db.person(at, ['near_opener'])
    const thing = row('thing', { mark: 'M', sure: null, readings: { add: [{ point: 'p' }] } })
    expect(refusalsOf(await open([thing], near))).toEqual([])
    const crewed = row('thing', { mark: 'N', crew: { add: [{ id: ann, through: { hours: 1 } }] } })
    await there(crewed)
    const engine = async (id: string): Promise<readonly string[]> =>
      (
        await query<{ path: string }>(
          'select path from record_change where record_id = $1 and by_engine order by path collate "C"',
          id,
        )
      ).map(({ path }) => path)
    // the default the request emptied is not written; the party is that of the person
    expect(await engine(thing.id)).toEqual(['maker', 'readings.unit', 'size', 'thing_seq'])
    expect(await engine(crewed.id)).toEqual(['crew.note', 'size', 'sure', 'thing_seq'])
    expect((await recordOf(db.owner, thing.id)).data).not.toHaveProperty('sure')
  })
})

describe('the operation', () => {
  it('is one for the request, with who, for whom and by which version', async () => {
    const rows = [row('box', { box_no: '1' }), row('box', { box_no: '2' })]
    const { operationId } = writtenOf(await open(rows))
    const [first] = await query(
      `select kind, actor_id, actor_party_id, definition_version_id, record_count,
              (select count(*)::int from record_change c
                where c.operation_id = o.id and c.path = '@created') as opened
         from operation o where id = $1`,
      operationId,
    )
    expect(first).toEqual({
      ...{ kind: 'bulk_edit', actor_id: boss.userId, actor_party_id: at.us },
      ...{ definition_version_id: at.versionId, record_count: 2, opened: 2 },
    })
    const alone = writtenOf(await open([row('box', { box_no: '3' })]))
    const kind = await query('select kind from operation where id = $1', alone.operationId)
    expect(kind).toEqual([{ kind: 'edit' }])
  })

  it('and its records say the version the project has now, not the one it began with', async () => {
    const old = await there(row('box', { box_no: '1' }))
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
    const { written, operationId } = writtenOf(await open([row('box', { box_no: '2' })]))
    const [asked] = await query(
      `select (select definition_version_id from operation where id = $1) as operation,
              (select definition_version_id from record where id = $2) as record,
              (select definition_version_id from record where id = $3) as before`,
      ...[operationId, written[0], old[0]],
    )
    expect(asked).toEqual({ operation: next?.id, record: next?.id, before: at.versionId })
  })

  it('is not there when nothing is written, and no number is spent', async () => {
    const created = await open([row('ticket', {}), row('ticket', { title: 'x', nobody: 1 })])
    expect(created).toMatchObject({ operationId: null, written: [], warnings: [] })
    expect(await count('operation')).toBe(0)
    const [first = ''] = await there(row('ticket', { title: 'first' }))
    expect((await recordOf(db.owner, first)).key).toBe('TK-001')
  })
})

describe('one wrong record does not stop the others', () => {
  it('each says what is wrong with it, in the order of the request', async () => {
    const good = row('thing', { mark: 'M1' })
    const created = await open([
      row('thing', { mark: 'M2', weight: 'heavy' }),
      good,
      row('thing', {}),
      row('nothing', { mark: 'M3' }),
      row('call', { call_no: 'C' }),
      row('thing', { mark: 'M4', box: { id: randomUUID() }, maker: randomUUID() }),
      row('thing', { mark: 'M5', by: boss.userId }),
      row('thing', { mark: 'm1' }),
    ])
    expect(writtenOf(created).written).toEqual([good.id])
    expect(refusalsOf(created)).toEqual([
      'validation_failed weight:wrong_type',
      'validation_failed mark:required',
      'not_found',
      'not_found',
      'validation_failed maker:party_unknown,box:link_not_found',
      'validation_failed by:user_unknown',
      TAKEN,
    ])
    // what was refused left nothing behind
    expect(await count('record')).toBe(1)
    const changed = 'select distinct record_id from record_change where project_id = $1'
    expect(await query(changed, at.projectId)).toEqual([{ record_id: good.id }])
    expect(await brokenRules(db.owner, at)).toEqual([])
  })

  it('who only looks opens nothing', async () => {
    const onlooker = await db.person(at, ['onlooker'])
    expect(refusalsOf(await open([row('thing', { mark: 'M' })], onlooker))).toEqual(['forbidden'])
  })
})

describe('the key', () => {
  it('is taken whatever its letters look like, and who has it is named only to who sees that one', async () => {
    const [ours = '', theirs = ''] = await there(
      row('box', { box_no: 'Isı-1', holder: at.us }),
      row('box', { box_no: 'x2', holder: at.them }),
    )
    const near = await db.person(at, ['near_opener'])
    const created = await open(
      [row('box', { box_no: 'ISI\u20111' }), row('box', { box_no: 'X2' })],
      near,
    )
    expect(writtenOf(created).refused.map(({ code, takenBy }) => [code, takenBy])).toEqual([
      ['key_taken', ours],
      ['key_taken', null],
    ])
    expect(JSON.stringify(created)).not.toContain(theirs)
  })

  it('goes through records of the same request, in whatever order they come', async () => {
    const [box, part] = [row('box', { box_no: 'B1' }), row('part', { part_no: 'P1' })]
    const inBox = row('part', { box: { id: box.id }, part_no: 'P2' })
    const things = [
      row('thing', { box: { id: box.id }, part: { id: inBox.id }, mark: 'M1' }),
      row('thing', { part: { id: part.id }, mark: 'M2' }),
    ]
    await there(...things, inBox, part, box)
    const keys = await Promise.all(things.map(async ({ id }) => (await recordOf(db.owner, id)).key))
    expect(keys).toEqual(['B1|P2|M1', '|P1|M2'])
    expect(await brokenRules(db.owner, at)).toEqual([])
  })

  it('too long is refused, and a type without one goes by its id', async () => {
    const [scrap = ''] = await there(row('scrap', { words: 'x' }))
    expect((await recordOf(db.owner, scrap)).key).toBe(scrap)
    const [part = ''] = await there(row('part', { part_no: 'L'.repeat(400) }))
    const thing = row('thing', { part: { id: part }, mark: 'L'.repeat(200) })
    expect(refusalsOf(await open([thing]))).toEqual(['validation_failed box:key_too_long'])
  })
})

describe('a record that goes takes with it who points to it', () => {
  it('and gives its number to the next one: none is left out', async () => {
    await there(row('thing', { mark: 'M1' }))
    const taken = row('thing', { mark: 'M1' })
    const about = row('ticket', { title: 'a', about: { id: taken.id } })
    const after = row('ticket', { title: 'b', after: { id: about.id } })
    const free = row('ticket', { title: 'c' })
    expect(refusalsOf(await open([taken, after, about, free]))).toEqual([
      TAKEN,
      'validation_failed after:link_not_found',
      'validation_failed about:link_not_found',
    ])
    const { key, data } = await recordOf(db.owner, free.id)
    expect([key, data['ticket_no']]).toEqual(['TK-001', 'TK-001'])
    const [next = ''] = await there(row('ticket', { title: 'd' }))
    expect((await recordOf(db.owner, next)).key).toBe('TK-002')
  })
})

describe('whom and what a record may name', () => {
  it('a person: active, with the role, and for a narrow role of its own company', async () => {
    const near = await db.person(at, ['near_opener'])
    const [ours, theirs] = [await db.person(at, ['boss']), await db.person(at, ['boss'], at.them)]
    const by = (who: Writer, mark: string): NewRow => row('thing', { mark, by: who.userId })
    const created = await open([by(ours, 'A'), by(theirs, 'B'), by(near, 'C')], near)
    expect(writtenOf(created).written).toHaveLength(1)
    expect(refusalsOf(created)).toEqual([
      'validation_failed by:user_unknown',
      'validation_failed by:user_unknown',
    ])
    await there(by(theirs, 'D'))
    await query('update project_member set active = false where user_id = $1', ours.userId)
    expect(refusalsOf(await open([by(ours, 'E')]))).toEqual(['validation_failed by:user_unknown'])
  })

  it('a record that is not seen, deleted or of another type is answered like none', async () => {
    const [theirs = '', gone = '', part = '', seen = ''] = await there(
      row('box', { box_no: '1', holder: at.them }),
      row('box', { box_no: '2', holder: at.us }),
      row('part', { part_no: '3' }),
      row('box', { box_no: '4', holder: at.us }),
    )
    const remove = 'update record set deleted_at = now(), deleted_by = $2 where id = $1'
    await query(remove, gone, boss.userId)
    const near = await db.person(at, ['near_opener'])
    const inBox = (box: string, i: number): NewRow =>
      row('thing', { mark: `M${String(i)}`, box: { id: box } })
    const created = await open([theirs, gone, part, randomUUID(), seen].map(inBox), near)
    const { refused, written } = writtenOf(created)
    expect(written).toHaveLength(1)
    expect(refused.map(({ code, fields, takenBy }) => ({ code, fields, takenBy }))).toEqual(
      Array.from({ length: 4 }, () => ({
        ...{ code: 'validation_failed', takenBy: null },
        fields: [{ path: 'box', code: 'link_not_found' }],
      })),
    )
  })

  it('a record of another type is no target, though the person sees it or opens it beside', async () => {
    const [part = ''] = await there(row('part', { part_no: '1' }))
    const beside = row('part', { part_no: '2' })
    const things = [part, beside.id].map((id, i) =>
      row('thing', { mark: `M${String(i)}`, box: { id } }),
    )
    const created = await open([beside, ...things])
    expect(writtenOf(created).written).toEqual([beside.id])
    expect(refusalsOf(created)).toEqual([
      'validation_failed box:link_not_found',
      'validation_failed box:link_not_found',
    ])
  })

  it('a narrow role opens for its own company, and is told so when it names another', async () => {
    const near = await db.person(at, ['near_opener'])
    const own = row('thing', { mark: 'A' })
    const created = await open([own, row('thing', { mark: 'B', maker: at.them })], near)
    expect(refusalsOf(created)).toEqual(['party_not_allowed maker:party_not_allowed'])
    const { party_id, data } = await recordOf(db.owner, own.id)
    expect([party_id, data['maker']]).toEqual([at.us, at.us])
  })

  it('without a company the record is written, with a warning', async () => {
    const thing = row('thing', { mark: 'A' })
    expect(writtenOf(await open([thing])).warnings).toEqual([
      { id: thing.id, code: 'party_missing', path: 'maker' },
    ])
  })
})

describe('links that have to say the same', () => {
  it('a part of one box is not put on a thing of another', async () => {
    const [one = '', two = ''] = await there(
      row('box', { box_no: '1' }),
      row('box', { box_no: '2' }),
    )
    const [inOne = '', loose = ''] = await there(
      row('part', { box: { id: one }, part_no: 'P' }),
      row('part', { part_no: 'Q' }),
    )
    const fresh = row('part', { box: { id: one }, part_no: 'R' })
    const thing = (mark: string, box: string | null, part: string): NewRow =>
      row('thing', { mark, part: { id: part }, ...(box === null ? {} : { box: { id: box } }) })
    const created = await open([
      fresh,
      thing('A', two, inOne),
      thing('B', one, inOne),
      thing('C', null, inOne),
      thing('D', two, loose),
      thing('E', two, fresh.id),
    ])
    const wrong = 'validation_failed part:link_mismatch,box:link_mismatch'
    expect(refusalsOf(created)).toEqual([wrong, wrong])
    expect(writtenOf(created).written).toHaveLength(4)
  })
})

describe('fields the person does not see', () => {
  it('are named in no answer, only for the log', async () => {
    const [ann = ''] = await there(worker('A', at.us))
    const blind = await db.person(at, ['blind_opener'])
    const crew = (through?: object): object => ({ add: [{ id: ann, ...through }] })
    const created = await open(
      [
        row('thing', { mark: 'A', sure: true }),
        row('thing', { mark: 'B', crew: crew() }),
        row('thing', { mark: 'C', crew: crew({ through: { hours: 2 } }) }),
        row('thing', { mark: 'D', remark: 'x' }),
      ],
      blind,
    )
    expect(refusalsOf(created)).toEqual([
      'validation_failed :closed_to_you',
      'validation_failed :closed_to_you',
      'validation_failed crew:link_malformed',
      'validation_failed remark:unknown_field',
    ])
    const { refused } = writtenOf(created)
    for (const told of [refused, refused.map((one) => Object.entries(one))])
      expect(JSON.stringify(told)).not.toMatch(/reason|hours/u)
    const logged = refused.map((one) => one.forLog().map(({ path }) => path))
    expect(logged).toEqual([['reason'], ['crew.hours'], ['crew.hours'], []])
  })
})

describe('the request as a whole', () => {
  it('is refused when it is sent for somebody else, before it is looked for', async () => {
    const [requestId, rows] = [randomUUID(), [row('box', { box_no: '1' })]]
    await db.write(at, boss, opening(rows, { requestId }))
    const other = await db.person(at, ['opener'])
    const again = opening(rows, { requestId, person: other.userId })
    expect(await db.write(at, boss, again)).toEqual({ outcome: 'person_changed' })
    expect(await db.write(at, boss, opening(rows, { requestId }))).toMatchObject({
      outcome: 'replayed',
    })
  })

  it('is refused when it is too large', async () => {
    const boxes = Array.from({ length: 1001 }, (_v, i) => row('box', { box_no: `B${String(i)}` }))
    expect(await open(boxes)).toEqual({ outcome: 'too_large' })
    const add = Array.from({ length: 200 }, () => ({ point: 'p', value: 1, unit: 'mm' }))
    const full = Array.from({ length: 41 }, (_v, i) =>
      row('thing', { mark: `M${String(i)}`, readings: { add } }),
    )
    expect(await open(full)).toEqual({ outcome: 'too_large' })
  })

  it('counts a record that is too large itself, which alone says so', async () => {
    const huge = (mark: string): NewRow =>
      row('thing', { mark, colours: Array.from({ length: 20_001 }, () => 'red') })
    expect(refusalsOf(await open([huge('M1')]))).toEqual(['validation_failed :too_many'])
    expect(await open([huge('M1'), row('box', { box_no: '1' })])).toEqual({ outcome: 'too_large' })
  })

  it('is refused when it names an id that is taken, wherever the other record is', async () => {
    const [id = ''] = await there(row('box', { box_no: '1' }))
    const taken = [row('box', { box_no: '2' }), row('box', { box_no: '3' }, id)]
    await expect(open(taken)).rejects.toBeInstanceOf(IdTakenError)
    const elsewhere = await db.project()
    const stranger = await db.person(elsewhere, ['opener'])
    let restarts = 0
    const there2 = db.write(elsewhere, stranger, opening(taken), {
      onRestart: () => (restarts += 1),
    })
    await expect(there2).rejects.toBeInstanceOf(IdTakenError)
    expect(restarts).toBe(0)
    const twice = randomUUID()
    const same = [row('box', { box_no: '6' }, twice), row('box', { box_no: '7' }, twice)]
    await expect(open(same)).rejects.toBeInstanceOf(IdTakenError)
    expect(await count('record')).toBe(1)
  })
})

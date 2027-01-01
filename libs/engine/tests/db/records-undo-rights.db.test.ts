// Who may undo an operation (decision 0019 §6, "Yetki koşulları"; 0014 §9): asked of every record of it, and one "no"
// writes nothing. Whoever may not delete takes back only what they opened themselves and nobody has touched.
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { compileAccess, effectiveAccess, listOperations, undoOperation } from '../../src/index.ts'
import type { ListedOperation } from '../../src/index.ts'
import type { RequestRow } from '../../src/records/write/index.ts'
import { NO_DOUBTS, change as withChange } from '../support.ts'
import { brokenRules, recordOf } from './write-checks.ts'
import {
  ACCESS,
  changed,
  erased,
  MODELS,
  openWriteDatabase,
  opening,
  refusalsOf,
  restored,
  row,
  undoing,
  WRITE_DEFINITION,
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
async function did(rows: readonly RequestRow[], who = boss): Promise<string> {
  const wrote = await db.write(at, who, opening(rows))
  expect(refusalsOf(wrote)).toEqual([])
  return writtenOf(wrote).operationId ?? ''
}
/** From now on these are the roles of the person, who works for us. */
const isNow = (who: Writer, roles: readonly string[]): Promise<unknown> =>
  query(
    'update project_member set role_keys = $1, party_id = $2 where project_id = $3 and user_id = $4',
    ...[[...roles], at.us, at.projectId, who.userId],
  )
/** What came of it: why not, or 'code' of each thing that stays, or 'undone'. */
async function undone(operation: string, who: Writer): Promise<string> {
  const before = await query('select id from operation')
  const undid = await db.write(at, who, undoing(operation))
  if (undid.outcome !== 'reverted') {
    expect(await query('select id from operation')).toEqual(before)
    return undid.outcome
  }
  const stays = undid.skipped.map(({ code, fields }) =>
    [code, ...fields.map(({ path }) => path)].join(' '),
  )
  return stays.length === 0 ? 'undone' : stays.join(', ')
}
const listFor = (who: Writer, roles: readonly string[]): Promise<readonly ListedOperation[]> =>
  db.write(at, who, (tx) => {
    const access = effectiveAccess(ACCESS, {
      ...{ accountOwner: false, isMember: true, roleKeys: roles, partyId: at.us, people: null },
    })
    return listOperations(
      tx,
      { access, people: null, models: NO_DOUBTS, userId: who.userId },
      { limit: 50 },
      at,
    )
  })
const offered = async (
  operation: string,
  who: Writer,
  roles: readonly string[],
): Promise<boolean | undefined> =>
  (await listFor(who, roles)).find(({ id }) => id === operation)?.canRevert

describe('of what was changed', () => {
  it('the record has to be theirs, and every one of them', async () => {
    const [ours, theirs] = [
      row('thing', { mark: 'M1', maker: at.us }),
      row('thing', { mark: 'M2', maker: at.them }),
    ]
    await did([ours, theirs])
    const near = await db.person(at, ['near_opener'])
    const both = await did([ours, theirs].map(({ id }) => changed('thing', id, 1, { weight: 2 })))
    expect(await undone(both, near)).toBe('forbidden')
    const one = await did([changed('thing', ours.id, 2, { weight: 3 })])
    expect(await undone(one, near)).toBe('undone')
    const other = await did([changed('thing', theirs.id, 2, { weight: 3 })])
    expect(await undone(other, near)).toBe('not_found')
    expect((await recordOf(db.owner, theirs.id)).data).toMatchObject({ weight: 3 })
  })

  it('the right to change it is asked as it is today, also of whoever changed it', async () => {
    const who = await db.person(at, ['starter'])
    const thing = row('thing', { mark: 'M1' })
    await did([thing])
    const operation = await did([changed('thing', thing.id, 1, { weight: 2 })], who)
    await isNow(who, ['onlooker'])
    expect(await undone(operation, who)).toBe('forbidden')
    expect(await offered(operation, who, ['onlooker'])).toBe(false)
    expect((await recordOf(db.owner, thing.id)).data).toMatchObject({ weight: 2 })
  })

  it('a field that is closed to them and that only the engine wrote goes back, and is not told of', async () => {
    const blind = await db.person(at, ['blind_opener'])
    const thing = row('thing', { mark: 'M1', weight: 1 })
    await did([thing])
    const operation = await did([changed('thing', thing.id, 1, { weight: 2, size: 's' })])
    // as a rule will, which fills in what the person does not see
    await query(
      `insert into record_change (account_id, project_id, operation_id, record_id, record_type, path,
                                  new_value, by_engine, created_by)
       values ($1, $2, $3, $4, 'thing', 'remark', '"r"', true, $5)`,
      ...[at.accountId, at.projectId, operation, thing.id, boss.userId],
    )
    await did([changed('thing', thing.id, 2, { weight: 3, remark: 'q' })])
    expect(await undone(operation, blind)).toBe('changed weight')
    expect((await recordOf(db.owner, thing.id)).data).toMatchObject({ weight: 3, remark: 'q' })
  })

  it('giving the record away is not taken back by whoever may not give one', async () => {
    const thing = row('thing', { mark: 'M1', maker: at.them })
    await did([thing])
    const operation = await did([changed('thing', thing.id, 1, { maker: at.us })])
    const near = await db.person(at, ['near_opener'])
    expect(await undone(operation, near)).toBe('forbidden')
    expect(await undone(operation, boss)).toBe('undone')
  })

  it('a field that is closed to them keeps it, one that no field has any more does not', async () => {
    const blind = await db.person(at, ['blind_opener'])
    const thing = row('thing', { mark: 'M1' })
    await did([thing])
    const hidden = await did([changed('thing', thing.id, 1, { weight: 1, remark: 'r' })])
    expect(await undone(hidden, blind)).toBe('forbidden')
    expect(await offered(hidden, blind, ['blind_opener'])).toBe(false)
    const alone = await did([changed('thing', thing.id, 2, { remark: 's' })])
    expect(await undone(alone, blind)).toBe('not_found')
    const open = await did([changed('thing', thing.id, 3, { weight: 4 })])
    expect(await offered(open, blind, ['blind_opener'])).toBe(true)
    expect(await undone(open, blind)).toBe('undone')
  })

  it('what the engine wrote is not asked, on the way back neither', async () => {
    const [ann, eve] = [
      row('person', { name: 'A', employer: at.us }),
      row('person', { name: 'E', employer: at.them }),
    ]
    const thing = row('thing', { mark: 'M1', maker: at.us, friends: { replace: [{ id: ann.id }] } })
    await did([ann, eve, thing])
    await did([changed('thing', thing.id, 1, { friends: { add: [{ id: eve.id }] } })])
    const near = await db.person(at, ['near_opener'])
    // the link to somebody of another company ends with the record, and comes back with it
    const gone = await did([erased('thing', thing.id, 2)], near)
    const back = await db.write(at, near, undoing(gone))
    expect(back).toMatchObject({ outcome: 'reverted', records: 1, skipped: [] })
    if (back.outcome !== 'reverted') return
    expect((await recordOf(db.owner, thing.id)).links).toHaveLength(2)
    expect(await undone(back.operationId ?? '', near)).toBe('undone')
  })

  it('a link to a record they do not see is not theirs to end or to bring back', async () => {
    const [ann, eve] = [
      row('person', { name: 'A', employer: at.us }),
      row('person', { name: 'E', employer: at.them }),
    ]
    const thing = row('thing', { mark: 'M1', maker: at.us })
    await did([ann, eve, thing])
    const friends = { add: [{ id: ann.id }, { id: eve.id }] }
    const operation = await did([changed('thing', thing.id, 1, { friends })])
    const near = await db.person(at, ['near_opener'])
    expect(await undone(operation, near)).toBe('forbidden')
    // what it points to was deleted since: that is no question of rights
    const away = await did([changed('thing', thing.id, 2, { weight: 1, friends: { replace: [] } })])
    await did([erased('person', ann.id, 1)])
    expect(await undone(away, boss)).toBe('target_deleted friends')
  })

  it('a record that stays as a whole is told, and not which closed field is a reason for it', async () => {
    const [b1, b2] = [row('box', { box_no: 'B1' }), row('box', { box_no: 'B2' })]
    const part = row('part', { part_no: 'P', box: { id: b1.id } })
    const thing = row('thing', { mark: 'M', part: { id: part.id }, box: { id: b1.id } })
    await did([b1, b2, part, thing])
    const operation = await did([changed('thing', thing.id, 1, { box: null, weight: 5 })])
    await did([changed('part', part.id, 1, { box: { id: b2.id } })])
    const definition = withChange(WRITE_DEFINITION, {
      at: ['roles', 'opener', 'hidden_fields'],
      set: { thing: ['part'] },
    })
    const undid = await db.write(at, boss, (tx, writer) =>
      undoing(operation)(tx, {
        ...writer,
        access: effectiveAccess(compileAccess(definition), {
          ...{ accountOwner: false, isMember: true, roleKeys: ['opener'], partyId: at.us },
          people: null,
        }),
      }),
    )
    expect(undid).toMatchObject({
      records: 0,
      skipped: [{ id: thing.id, code: 'invalid', whole: true, fields: [{ path: 'box' }] }],
    })
    expect(JSON.stringify(undid)).not.toContain('part')
  })

  it('a record that was thrown away since is left out, and only its bin says so', async () => {
    const [a, b] = [
      row('thing', { mark: 'M1', maker: at.us }),
      row('thing', { mark: 'M2', maker: at.us }),
    ]
    await did([a, b])
    const starter = await db.person(at, ['starter'])
    const change = (version: number): readonly RequestRow[] =>
      [a, b].map(({ id }) => changed('thing', id, version, { weight: version }))
    const [first, second] = [await did(change(1)), await did(change(2))]
    await did([erased('thing', a.id, 3)])
    expect(await undone(second, starter)).toBe('not_found')
    expect(await undone(first, boss)).toBe('record_deleted')
    expect(await brokenRules(db.owner, at)).toEqual([])
  })
})

describe('of what was opened, by somebody who may not delete', () => {
  const PEOPLE = ['starter', 'only_starter'] as const
  it.each(PEOPLE)('%s: their own, as they left it', async (role) => {
    const who = await db.person(at, [role])
    const [box, thing] = [row('box', { box_no: 'B1' }), row('thing', { mark: 'M1' })]
    const operation = await did([box, thing], who)
    expect(await offered(operation, who, [role])).toBe(true)
    expect(await undone(operation, who)).toBe('undone')
    // it cannot be brought back by them: that takes the right to delete
    const [revert] = await query<{ id: string }>(
      `select id from operation where kind = 'revert' and project_id = $1`,
      at.projectId,
    )
    expect(await undone(revert?.id ?? '', who)).toBe('not_found')
    expect(await undone(revert?.id ?? '', boss)).toBe('undone')
  })

  const THEN: readonly (readonly [string, readonly string[], 'us' | 'them'])[] = [
    ['their role reaches less', ['starter'], 'us'],
    ['they work for another company', ['onlooker', 'near_starter'], 'them'],
  ]
  it.each(THEN)('not when it is no longer theirs to open: %s', async (_what, roles, company) => {
    const who = await db.person(at, roles, at[company])
    const thing = row('thing', { mark: 'M1', maker: at.them })
    const operation = await did([thing], who)
    // they still see it, as they see every other one
    const today = ['onlooker', 'near_starter']
    await isNow(who, today)
    const wrote = await db.write(at, who, opening([changed('thing', thing.id, 1, { weight: 1 })]))
    expect(refusalsOf(wrote)).toEqual(['forbidden'])
    expect(await undone(operation, who)).toBe('forbidden')
    // that is said of the one record: the list only knows what their roles say of every record
    expect(await offered(operation, who, today)).toBe(true)
    const own = await did([row('thing', { mark: 'M2' })], who)
    expect(await undone(own, who)).toBe('undone')
  })

  it('it is theirs by the company of the record, and not by the one that opened it', async () => {
    const who = await db.person(at, ['starter'], at.them)
    const mine = await did([row('thing', { mark: 'M1', maker: at.us })], who)
    // a type without a company of its own: by the one that helps
    const helped = await did([row('favor', { favor_no: 'F1', helper: at.us })], who)
    const other = await did([row('favor', { favor_no: 'F2', helper: at.them })], who)
    await isNow(who, ['near_starter'])
    expect(await undone(mine, who)).toBe('undone')
    expect(await undone(helped, who)).toBe('undone')
    expect(await undone(other, who)).toBe('not_found')
  })

  it('what they opened for others goes as long as they work for the company that opened it', async () => {
    const who = await db.person(at, ['sent_starter'], at.them)
    const errands = ['1', '2'].map((no) => row('errand', { errand_no: no, sender: at.us }))
    const first = await did(errands.slice(0, 1), who)
    const second = await did(errands.slice(1), who)
    expect(await undone(first, who)).toBe('undone')
    await isNow(who, ['sent_starter'])
    expect(await undone(second, who)).toBe('forbidden')
  })

  it('not that of somebody else, nor what somebody else has changed; they themselves may', async () => {
    const who = await db.person(at, ['starter'])
    const theirs = await did([row('box', { box_no: 'B0' })])
    expect(await offered(theirs, who, ['starter'])).toBe(false)
    expect(await undone(theirs, who)).toBe('forbidden')
    const [a, b] = [row('box', { box_no: 'B1' }), row('box', { box_no: 'B2' })]
    const operation = await did([a, b], who)
    await did([changed('box', a.id, 1, { box_no: 'B7' })], who)
    await did([changed('box', b.id, 1, { box_no: 'B8' })])
    expect(await undone(operation, who)).toBe('forbidden')
    // who may delete throws away what they changed themselves, and not what somebody else has
    expect(await undone(operation, boss)).toBe('changed')
    expect((await recordOf(db.owner, a.id)).key).toBe('B7')
    const alone = row('box', { box_no: 'B3' })
    const third = await did([alone], who)
    await did([changed('box', alone.id, 1, { box_no: 'B9' })], who)
    expect(await undone(third, who)).toBe('undone')
  })

  it('not what somebody points to, or what has gone on in its work', async () => {
    const who = await db.person(at, ['starter'])
    const box = row('box', { box_no: 'B1' })
    const operationRows = [box, row('box', { box_no: 'B2' })] as const
    const operation = await did(operationRows, who)
    const part = row('part', { part_no: 'P1', box: { id: box.id } })
    await did([part], who)
    expect(await undone(operation, who)).toBe('record_linked')
    // that there is one is not said to whoever does not see it, nor why it stays
    await isNow(who, ['box_starter'])
    expect(await undone(operation, who)).toBe('forbidden')
    await isNow(who, ['starter'])
    // of two things that are in the way none is named, nor where they are in the way of the same record
    await did([changed('box', box.id, 1, { box_no: 'B5' })])
    expect(await undone(operation, who)).toBe('forbidden')
    await did([changed('box', operationRows[1].id, 1, { box_no: 'B4' })])
    expect(await undone(operation, who)).toBe('forbidden')
    expect(await undone(operation, boss)).toBe('linked')
    const next = row('box', { box_no: 'B3' })
    const another = await did([next], who)
    await db.owner.query(
      `insert into step_instance (account_id, project_id, record_id, workflow, step, submitted_by, created_by)
       values ($1, $2, $3, 'w', 's', $4, $4)`,
      [at.accountId, at.projectId, next.id, who.userId],
    )
    expect(await undone(another, who)).toBe('forbidden')
    expect(await undone(another, boss)).toBe('changed')
  })

  it('nor that something they do not see points to it, whatever they opened beside it', async () => {
    const who = await db.person(at, ['part_starter'])
    const opened = async (): Promise<readonly [string, string]> => {
      const box = row('box', { box_no: randomUUID().slice(0, 8) })
      return [box.id, await did([box, row('part', { part_no: 'P', box: { id: box.id } })], who)]
    }
    const [, alone] = await opened()
    expect(await undone(alone, who)).toBe('undone')
    const [box, operation] = await opened()
    await did([row('ticket', { title: 't', shelf: { id: box } })])
    expect(await undone(operation, who)).toBe('forbidden')
    // of one that they see it is said, also with the other one there
    await did([row('part', { part_no: 'Q', box: { id: box } })])
    expect(await undone(operation, who)).toBe('record_linked')
  })

  it('one that was thrown away since is no reason against the others, and is not told of', async () => {
    const who = await db.person(at, ['starter'])
    const [a, b] = [row('box', { box_no: 'B1' }), row('box', { box_no: 'B2' })]
    const operation = await did([a, b], who)
    await did([erased('box', a.id, 1)])
    expect(await undone(operation, who)).toBe('not_found')
    expect(
      (await query('select 1 from record where id = $1 and deleted_at is null', b.id)).length,
    ).toBe(0)
  })

  it('what they left to another company is no longer theirs', async () => {
    const who = await db.person(at, ['near_starter'])
    const thing = row('thing', { mark: 'M1' })
    const operation = await did([thing, row('box', { box_no: 'B1' })], who)
    await did([changed('thing', thing.id, 1, { maker: at.them })])
    expect(await undone(operation, who)).toBe('forbidden')
  })

  it('deleting and bringing back take the right to delete', async () => {
    const who = await db.person(at, ['starter'])
    const box = row('box', { box_no: 'B1' })
    await did([box])
    await did([erased('box', box.id, 1)])
    const back = await did([restored('box', box.id)])
    expect(await undone(back, who)).toBe('forbidden')
    expect(await offered(back, who, ['starter'])).toBe(false)
    expect(await undone(back, boss)).toBe('undone')
  })
})

describe('work that is given to a party', () => {
  const errand = async (): Promise<string> => {
    const one = row('errand', { errand_no: randomUUID().slice(0, 8), sender: at.us })
    await did([one])
    return one.id
  }
  /** As the route that gives work will write it (part 5-6). */
  async function given(records: readonly string[], party: string, ends = false): Promise<string> {
    const [operation, client] = [randomUUID(), db.owner]
    await client.query(
      `insert into operation (id, account_id, project_id, kind, actor_id, actor_party_id, definition_version_id,
                              record_count, created_by)
       values ($1, $2, $3, 'bulk_edit', $4, $5, $6, $7, $4)`,
      [operation, at.accountId, at.projectId, boss.userId, at.us, at.versionId, records.length],
    )
    for (const record of records) {
      const { rows } = ends
        ? await client.query<{ id: string }>(
            `update record_assignment set deleted_at = now(), deleted_by = $3
              where record_id = $1 and party_id = $2 and deleted_at is null returning id`,
            [record, party, boss.userId],
          )
        : await client.query<{ id: string }>(
            `insert into record_assignment (account_id, project_id, record_id, party_id, created_by)
             values ($1, $2, $3, $4, $5) returning id`,
            [at.accountId, at.projectId, record, party, boss.userId],
          )
      const value = JSON.stringify(party)
      await client.query(
        `insert into record_change (account_id, project_id, operation_id, record_id, record_type, path, item,
                                    old_value, new_value, created_by)
         values ($1, $2, $3, $4, 'errand', '@assigned_party', $5, $6, $7, $8)`,
        [
          ...[at.accountId, at.projectId, operation, record, rows[0]?.id],
          ...[ends ? value : null, ends ? null : value, boss.userId],
        ],
      )
    }
    return operation
  }
  const live = async (record: string): Promise<readonly string[]> =>
    (
      await query<{ id: string }>(
        'select id from record_assignment where record_id = $1 and deleted_at is null',
        record,
      )
    ).map(({ id }) => id)

  it('is taken back, and given once more with a row of its own; the version stays', async () => {
    const records = [await errand(), await errand()]
    const operation = await given(records, at.them)
    const [first] = await live(records[0] ?? '')
    const back = await db.write(at, boss, undoing(operation))
    expect(back).toMatchObject({ outcome: 'reverted', records: 2, skipped: [] })
    expect(await live(records[0] ?? '')).toEqual([])
    if (back.outcome !== 'reverted') return
    expect(await undone(back.operationId ?? '', boss)).toBe('undone')
    const [again, ...more] = await live(records[0] ?? '')
    expect(more).toEqual([])
    expect(again).not.toBe(first)
    expect((await recordOf(db.owner, records[0] ?? '')).version).toBe(1)
    expect(await brokenRules(db.owner, at)).toEqual([])
  })

  it('the row somebody else gave since is not touched, and the same work is not given twice', async () => {
    const record = await errand()
    const first = await given([record], at.them)
    const ended = await given([record], at.them, true)
    await given([record], at.them)
    const [now] = await live(record)
    expect(await undone(first, boss)).toBe('changed')
    // the work stays, which is not all there is to say of the record
    expect(await db.write(at, boss, undoing(ended))).toMatchObject({
      skipped: [{ id: record, code: 'changed', whole: false, fields: [] }],
    })
    expect(await live(record)).toEqual([now])
  })

  it('stays given when the record stays as a whole: what is told is what was done', async () => {
    const record = await errand()
    const operation = await given([record], at.them)
    const type = MODELS.types.get('errand')
    if (type === undefined) throw new Error('no errand')
    const types = new Map(MODELS.types).set('errand', { ...type, ready: false })
    const undid = await db.write(at, boss, (tx, writer) =>
      undoing(operation)(tx, { ...writer, models: { ...MODELS, types } }),
    )
    expect(undid).toEqual({
      ...{ outcome: 'reverted', operationId: null, records: 0 },
      skipped: [{ type: 'errand', id: record, code: 'type_not_ready', whole: true, fields: [] }],
    })
    expect(await live(record)).toHaveLength(1)
  })

  it('takes the right to give it; of a deleted record nothing is given', async () => {
    const starter = await db.person(at, ['starter'])
    const [a, b] = [await errand(), await errand()]
    const operation = await given([a, b], at.them)
    expect(await undone(operation, starter)).toBe('forbidden')
    expect(await offered(operation, starter, ['starter'])).toBe(false)
    await did([erased('errand', a, 1)])
    expect(await undone(operation, boss)).toBe('record_deleted')
    expect([(await live(a)).length, (await live(b)).length]).toEqual([1, 0])
  })
})

it('an operation on people or on the definition is undone elsewhere, and whoever is told of none is told so', async () => {
  const id = randomUUID()
  await db.owner.query(
    `insert into operation (id, account_id, project_id, kind, actor_id, created_by, detail)
     values ($1, $2, $3, 'membership', $4, $4, '{}')`,
    [id, at.accountId, at.projectId, boss.userId],
  )
  expect(await undone(id, boss)).toBe('not_found')
  const asManager = await db.write(at, boss, (tx, writer) =>
    undoOperation(tx, writer, {
      ...{ operationId: id, requestId: randomUUID(), person: writer.userId, people: 'manager' },
    }),
  )
  expect(asManager.outcome).toBe('not_revertible')
})

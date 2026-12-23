// The three parts of the writer apart (decision 0019 §4, "Yazıcının üç parçası"): an import writes into one operation from
// several transactions, and how many statements a write takes does not hang on how much it writes.
import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { clockAt } from '../../src/index.ts'
import {
  openOperation,
  prepareRows,
  resumeOperation,
  writeRows,
} from '../../src/records/write/index.ts'
import type {
  NewRow,
  OpenedOperation,
  RecordWriter,
  Resumed,
} from '../../src/records/write/index.ts'
import { brokenRules } from './write-checks.ts'
import { MODELS, openWriteDatabase, opening, row, writtenOf } from './write-world.ts'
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

const CLOCK = clockAt(new Date(), 'Europe/Istanbul')
const boxes = (from: number, n: number): readonly NewRow[] =>
  Array.from({ length: n }, (_v, i) => row('box', { box_no: `B${String(from + i)}` }))

/** The first transaction of an import. */
const begin = (rows: readonly NewRow[], kind: 'import' | 'bulk_edit' = 'import'): Promise<string> =>
  db.write(at, boss, async (tx, writer) => {
    const prepared = await prepareRows(tx, writer, rows, CLOCK)
    const operation = await openOperation(tx, writer, {
      kind,
      requestId: null,
      sourceRef: 'a list',
    })
    await writeRows(tx, writer, operation, prepared)
    return operation.id
  })

/** Each of those after it. */
const goOn = (
  id: string,
  rows: readonly NewRow[],
  { who = boss, as = (w: RecordWriter) => w } = {},
): Promise<Resumed['ok'] | string> =>
  db.write(at, who, async (tx, found) => {
    const writer = as(found)
    const resumed = await resumeOperation(tx, writer, id)
    if (!resumed.ok) return resumed.code
    await writeRows(tx, writer, resumed.operation, await prepareRows(tx, writer, rows, CLOCK))
    return true
  })

describe('an operation that is written from several transactions', () => {
  it('counts the records of all of them, and the history of each is whole', async () => {
    const id = await begin(boxes(0, 3))
    expect(await goOn(id, boxes(3, 2))).toBe(true)
    // one of these is there already: the others are written
    expect(await goOn(id, boxes(4, 3))).toBe(true)
    const { rows } = await db.owner.query(
      `select kind, source_ref, record_count,
              (select count(distinct record_id)::int from record_change where operation_id = o.id) as changed
         from operation o where project_id = $1`,
      [at.projectId],
    )
    expect(rows).toEqual([{ kind: 'import', source_ref: 'a list', record_count: 7, changed: 7 }])
    expect(await brokenRules(db.owner, at)).toEqual([])
  })

  it('is gone on with by whoever began it only, and only when it is an import that stands', async () => {
    const id = await begin(boxes(0, 1))
    const other = await db.person(at, ['opener'])
    expect(await goOn(id, boxes(1, 1), { who: other })).toBe('not_resumable')
    expect(await goOn(randomUUID(), boxes(1, 1))).toBe('not_resumable')
    expect(await goOn(await begin(boxes(5, 1), 'bulk_edit'), boxes(1, 1))).toBe('not_resumable')
    await db.owner.query(
      `insert into operation (account_id, project_id, kind, actor_id, created_by, reverts_operation_id)
       values ($1, $2, 'revert', $3, $3, $4)`,
      [at.accountId, at.projectId, boss.userId, id],
    )
    expect(await goOn(id, boxes(1, 1))).toBe('not_resumable')
    const { rows } = await db.owner.query('select 1 from record where project_id = $1', [
      at.projectId,
    ])
    expect(rows).toHaveLength(2)
  })

  it('and only for the same company and by the same version', async () => {
    const id = await begin(boxes(0, 1))
    const version = { definitionVersionId: randomUUID() }
    expect(await goOn(id, boxes(1, 1), { as: (w) => ({ ...w, ...version }) })).toBe(
      'definition_changed',
    )
    await db.owner.query('update project_member set party_id = $1 where user_id = $2', [
      at.them,
      boss.userId,
    ])
    expect(await goOn(id, boxes(1, 1))).toBe('party_changed')
  })

  it('an operation is of its transaction: another one cannot write into it', async () => {
    const kept: OpenedOperation[] = []
    await db.write(at, boss, async (tx, writer) => {
      kept.push(await openOperation(tx, writer, { kind: 'import', requestId: null }))
    })
    const [operation] = kept
    if (operation === undefined) throw new Error('no operation')
    const later = db.write(at, boss, async (tx, writer) =>
      writeRows(tx, writer, operation, await prepareRows(tx, writer, boxes(0, 1), CLOCK)),
    )
    await expect(later).rejects.toThrow('an operation of another transaction')
  })
})

let chief: Writer
/** Everything a record can bring with it, each pointing to a record of its own. */
async function busyRows(n: number, name: string): Promise<readonly NewRow[]> {
  const people = Array.from({ length: n }, (_v, i) =>
    row('person', { name: `${name}${String(i)}`, employer: at.us }),
  )
  const parts = Array.from({ length: n }, (_v, i) =>
    row('part', { part_no: `${name}${String(i)}` }),
  )
  await db.write(at, boss, opening([...people, ...parts].slice(0, 1000)))
  return people.map(({ id }, i) =>
    row('thing', {
      ...{ mark: `${name}${String(i)}`, maker: at.us, by: chief.userId },
      ...{ part: { id: parts[i]?.id }, friends: { replace: [{ id }] } },
      readings: { add: [{ point: 'p' }] },
    }),
  )
}

describe('a type that is not ready', () => {
  it('is not written, whatever the request says; the others are', async () => {
    const box = MODELS.types.get('box')
    if (box === undefined) throw new Error('no box')
    const types = new Map(MODELS.types).set('box', { ...box, ready: false })
    const rows = [row('box', { nobody: 1 }), row('ticket', { title: 'x' })]
    const [refused, written] = await db.write(at, boss, async (tx, writer) => {
      const prepared = await prepareRows(
        tx,
        { ...writer, models: { ...MODELS, types } },
        rows,
        CLOCK,
      )
      return [prepared.refused, prepared.records.length]
    })
    expect(refused.map(({ code, fields }) => [code, fields])).toEqual([['type_not_ready', []]])
    expect(written).toBe(1)
  })
})

describe('the number of statements', () => {
  it('is the same for one record and for three hundred', async () => {
    chief = await db.person(at, ['boss'])
    const statements = async (rows: readonly NewRow[]): Promise<readonly string[]> => {
      const spy = vi.spyOn(pg.Client.prototype, 'query')
      try {
        const created = writtenOf(await db.write(at, boss, opening(rows)))
        expect(created.written).toHaveLength(rows.length)
        return spy.mock.calls.map(([sent]: readonly unknown[]) => {
          const text = typeof sent === 'string' ? sent : (sent as { text: string }).text
          return text.replaceAll(/\s+/gu, ' ').trim()
        })
      } finally {
        spy.mockRestore()
      }
    }
    // the first number of all begins its counter
    await db.write(at, boss, opening([row('thing', { mark: 'first' })]))
    const [one, many] = [await busyRows(1, 'a'), await busyRows(300, 'b')]
    const few = await statements(one)
    expect((await statements(many)).length).toBe(few.length)
    // begin, who asks, the turn, the row of the project, who asks again; and the end
    const own = few.filter(
      (text) => !/^(?:begin|start|commit|select pg_catalog.set_config\('app)/iu.test(text),
    )
    expect(own.length - 3).toBeLessThanOrEqual(18)
  })
})

describe('the order of the records', () => {
  it('is that of their keys, whatever the request says: two who write the same ones meet at the first', async () => {
    const names = ['c', 'B', 'ı', 'I2', 'a', 'Ç', 'b1', 'z']
    await db.write(at, boss, opening(names.map((box_no) => row('box', { box_no }))))
    // a table that rows were only added to gives them back in the order they were written in
    const { rows } = await db.owner.query<{ m: string }>(
      'select key_match as m from record where project_id = $1 order by ctid',
      [at.projectId],
    )
    expect(rows.map(({ m }) => m)).toEqual(['a', 'b', 'b1', 'c', 'i', 'i2', 'z', 'ç'])
  })
})

describe('the order of the history', () => {
  it('is that of the request, and each record begins with being opened', async () => {
    chief = await db.person(at, ['boss'])
    const rows = await busyRows(40, 'x')
    const { operationId } = writtenOf(await db.write(at, boss, opening(rows)))
    const { rows: changes } = await db.owner.query<{ record_id: string; path: string }>(
      'select record_id, path from record_change where operation_id = $1 order by seq',
      [operationId],
    )
    const starts = changes.filter((c, i) => changes[i - 1]?.record_id !== c.record_id)
    expect(starts).toEqual(rows.map(({ id }) => ({ record_id: id, path: '@created' })))
  })
})

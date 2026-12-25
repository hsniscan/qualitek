// The history of a record, the list of operations and undoing one, over HTTP on a real database and the repository's
// own packages (decision 0019 §1, §6, §8, part 5-5): what the page reads, the codes, and what a company of the project
// does not learn. What is undone and what is left is tested in the engine (records-undo.db.test.ts).
import { randomUUID } from 'node:crypto'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { ApiResult } from '../../../web/src/api/contract.ts'
import type {
  OperationPage,
  RecordHistory,
  RevertedOperation,
} from '../../../web/src/api/records-client.ts'
import { loadCatalog } from '../packages/catalog.ts'
import { packagesDeps } from '../packages/setup.ts'
import { createDbHarness, type DbHarness } from '../test-support/db-harness.ts'
import { captureLogger } from '../test-support/fakes.ts'
import { installed, ownedProject } from '../test-support/installs.ts'
import {
  newMember,
  newParty,
  personOf,
  query,
  type Person,
  type Place,
} from '../test-support/people-db.ts'

let h: DbHarness | undefined
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}
const { logger, text: logged } = captureLogger()
let app: Hono
let place: Place
let boss: Person
let builder: Person
let engineer: Person
let sub: Person
let rival: Person
let lab: Person
let [us, them, staff, ndt] = ['', '', '', '']

const member = (role: string, partyId: string): Promise<Person> =>
  newMember(app, harness().db, place, { roleKeys: [role], partyId })

beforeAll(async () => {
  h = await createDbHarness()
  app = h.app({ packages: packagesDeps(loadCatalog()), logger }).app
  const own = await ownedProject(app)
  await installed(app, own, ['core', 'welding', 'piping'])
  boss = personOf(app, own.user)
  place = { ...own, page: boss.page }
  us = await newParty(place, 'subcontractor')
  them = await newParty(place, 'subcontractor')
  staff = await newParty(place, 'main_contractor')
  ndt = await newParty(place, 'third_party')
  builder = await member('project_manager', staff)
  engineer = await member('construction_engineer', staff)
  sub = await member('subcon_quality', us)
  rival = await member('subcon_quality', them)
  lab = await member('ndt_contractor', ndt)
})
afterAll(async () => {
  await h?.close()
})

const frameOf = ({ user }: Person): { requestId: string; person: string } => ({
  requestId: randomUUID(),
  person: user.id,
})
function dataOf<T>(result: ApiResult<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.error))
  return result.data
}
const codeOf = <T>(result: ApiResult<T>): string => (result.ok ? 'ok' : result.error.code)
interface Made {
  readonly id: string
  readonly operation: string
}
async function there(type: string, values: object, who = builder): Promise<Made> {
  const id = randomUUID()
  const at = [place.projectId, type] as const
  const made = dataOf(await who.page.createRecord(...at, { ...frameOf(who), id, values }))
  return { id, operation: made.operationId ?? '' }
}
async function update(
  who: Person,
  [type, id, version, changes]: readonly [string, string, number, object],
): Promise<string> {
  const asked = { ...frameOf(who), version, changes }
  return dataOf(await who.page.updateRecord(place.projectId, type, id, asked)).operationId ?? ''
}
const undo = (who: Person, operation: string): Promise<ApiResult<RevertedOperation>> =>
  who.page.revertOperation(place.projectId, operation, frameOf(who))
const history = async (who: Person, type: string, id: string, more = {}): Promise<RecordHistory> =>
  dataOf(await who.page.recordHistory(place.projectId, type, id, more))
/** 'kind path' of every change, the newest first. */
const linesOf = ({ operations }: RecordHistory): readonly string[] =>
  operations.flatMap(({ kind, changes }) => changes.map(({ path }) => `${kind} ${path}`))

/** The last number an isometric of ours has. */
let number = 0
async function twoWelds(): Promise<readonly [ours: string, theirs: string]> {
  number += 2
  const iso = await there('isometric', {
    iso_no: `ISO-${String(number)}`,
    revision: '0',
    fabrication_company: us,
  })
  const other = await there('isometric', {
    iso_no: `ISO-${String(number + 1)}`,
    revision: '0',
    fabrication_company: them,
  })
  const weld = (company: string, id: string): Promise<Made> =>
    there('weld', { company, iso: { id }, weld_no: 'W01', weld_type: 'bw' })
  return [(await weld(us, iso.id)).id, (await weld(them, other.id)).id]
}

describe('the history of a record', () => {
  it('tells who changed what, from what to what, the newest first and page by page', async () => {
    const [ours] = await twoWelds()
    await update(builder, ['weld', ours, 1, { size_inch: 6 }])
    const last = await update(engineer, ['weld', ours, 2, { size_inch: 8, company: them }])
    const all = await history(builder, 'weld', ours)
    expect(all.next).toBeNull()
    expect(all.operations[0]).toEqual({
      ...{ operationId: last, kind: 'edit', at: expect.any(String) as string },
      actor: { id: engineer.user.id, name: expect.any(String) as string },
      changes: [
        { path: 'size_inch', old: 6, new: 8, byEngine: false },
        {
          ...{ path: 'company', byEngine: false },
          old: { id: us, name: expect.any(String) as string },
          new: { id: them, name: expect.any(String) as string },
        },
      ],
    })
    expect(linesOf(all).at(-1)).toBe('edit @created')
    const pages: string[] = []
    for (let before: string | undefined; ;) {
      const page = await history(builder, 'weld', ours, { limit: 2, before })
      pages.push(...linesOf(page))
      if (page.next === null) break
      before = page.next
    }
    expect(pages).toEqual(linesOf(all))
  })

  it('a link says what it points to, and that this was deleted since', async () => {
    const [ours] = await twoWelds()
    const spool = await there('spool', { iso: await isoOf(ours), spool_no: 'SP01' })
    await update(builder, ['weld', ours, 1, { spool: { id: spool.id } }])
    await update(builder, ['weld', ours, 2, { spool: null }])
    const at = [place.projectId, 'spool', spool.id] as const
    dataOf(await builder.page.deleteRecord(...at, { ...frameOf(builder), version: 1 }))
    const [gone, linked] = (await history(builder, 'weld', ours)).operations
    const link = { id: spool.id, key: `ISO-${String(number)} / SP01`, position: 0, deleted: true }
    expect(gone?.changes).toMatchObject([{ path: 'spool', old: link, new: null }])
    expect(linked?.changes).toMatchObject([{ path: 'spool', old: null, new: link }])
  })

  it('of a report with the welds of two companies each is told of its own, and nothing of the other', async () => {
    const [ours, theirs] = await twoWelds()
    const welds = (id: string, film: string): object => ({
      add: [{ id, through: { result: 'acc', film_no: film } }],
    })
    const report = await there('ndt_report', {
      ...{
        report_no: 'R-1',
        report_date: '2026-12-24',
        method: 'rt',
        ndt_company: ndt,
        welds: welds(ours, 'F-OURS'),
      },
    })
    const operation = await update(builder, [
      'ndt_report',
      report.id,
      1,
      { welds: welds(theirs, 'F-THEIRS') },
    ])
    const mine = await history(sub, 'ndt_report', report.id)
    const text = JSON.stringify(mine)
    for (const secret of [operation, theirs, 'F-THEIRS', them, builder.user.id])
      expect(text).not.toContain(secret)
    expect(text).toContain('F-OURS')
    // the page is as long as there is something to tell, and does not end at what was left out
    const short = await history(sub, 'ndt_report', report.id, { limit: 1 })
    expect(linesOf(short)).toEqual(linesOf(mine).slice(0, 1))
    expect(JSON.stringify(await history(rival, 'ndt_report', report.id))).toContain(operation)
    expect(linesOf(await history(builder, 'ndt_report', report.id)).length).toBeGreaterThan(
      linesOf(mine).length,
    )
    // and so it is in the list
    const list = dataOf(await sub.page.operations(place.projectId, { limit: 200 }))
    expect(JSON.stringify(list)).not.toContain(operation)
  })

  it('of a record they do not see there is none; what is no page is told', async () => {
    const [, theirs] = await twoWelds()
    const ask = (who: Person, id: string, more = {}): Promise<ApiResult<RecordHistory>> =>
      who.page.recordHistory(place.projectId, 'weld', id, more)
    expect(codeOf(await ask(sub, theirs))).toBe('not_found')
    expect(codeOf(await ask(sub, randomUUID()))).toBe('not_found')
    expect(codeOf(await ask(builder, theirs, { before: randomUUID() }))).toBe('validation_failed')
    expect(codeOf(await ask(builder, theirs, { limit: 201 }))).toBe('validation_failed')
    const other = await twoOther(theirs)
    expect(codeOf(await ask(builder, theirs, { before: other }))).toBe('validation_failed')
  })
})

/** The isometric a weld stands on, as the value of a link. */
async function isoOf(weld: string): Promise<{ readonly id: string }> {
  const [row] = await query<{ id: string }>(
    harness().db,
    `select to_id as id from record_link where from_id = $1 and field = 'iso'`,
    [weld],
  )
  return { id: row?.id ?? '' }
}
/** A change of another record. */
async function twoOther(record: string): Promise<string> {
  const [row] = await query<{ id: string }>(
    harness().db,
    'select id from record_change where project_id = $1 and record_id <> $2 limit 1',
    [place.projectId, record],
  )
  return row?.id ?? ''
}

describe('the list of operations', () => {
  it('tells what each was, who did it and whether they may undo it', async () => {
    const [ours, theirs] = await twoWelds()
    const own = await update(sub, ['weld', ours, 1, { size_inch: 6 }])
    const foreign = await update(builder, ['weld', theirs, 1, { size_inch: 6 }])
    const list = async (who: Person): Promise<OperationPage['operations']> =>
      dataOf(await who.page.operations(place.projectId, { limit: 200 })).operations
    const [newest] = await list(builder)
    expect(newest).toEqual({
      ...{ id: foreign, kind: 'edit', at: expect.any(String) as string, reverts: null },
      actor: { id: builder.user.id, name: expect.any(String) as string },
      ...{ state: 'open', canRevert: true, detail: null, records: 1 },
    })
    const seen = await list(sub)
    expect(seen.map(({ id }) => id)).not.toContain(foreign)
    expect(seen.find(({ id }) => id === own)).toMatchObject({ canRevert: true, records: 1 })
    // the weld was opened by somebody else, and they may not throw one away
    const opened = seen.filter(({ id }) => id !== own)
    expect(opened.length).toBeGreaterThan(0)
    for (const { canRevert, actor } of opened)
      expect([canRevert, actor]).toEqual([false, { other: true }])
    // the changes of people are for whoever manages them
    expect((await list(boss)).some(({ kind }) => kind === 'membership')).toBe(true)
    expect(seen.some(({ kind }) => kind === 'membership')).toBe(false)
  })

  it('goes on after the last one that was given', async () => {
    await twoWelds()
    const all = dataOf(await builder.page.operations(place.projectId, { limit: 53 })).operations
    const first = dataOf(await builder.page.operations(place.projectId, { limit: 3 }))
    expect(first.next).toBe(first.operations.at(-1)?.id)
    const second = dataOf(
      await builder.page.operations(place.projectId, { before: first.next ?? '' }),
    )
    expect([...first.operations, ...second.operations]).toEqual(all)
    expect(second.next).toBeNull()
  })
})

describe('the names in a history', () => {
  it('says what every change is about, by the names of the table and the options it has', async () => {
    const [ours] = await twoWelds()
    const welder_no = `K-${String(number)}`
    const { id: welder } = await there('welder', {
      ...{ welder_no, name: 'Deneme Kaynakçı', company: us, status: 'active' },
    })
    await update(builder, [
      ...(['weld', ours, 1] as const),
      {
        ...{ size_inch: 6, weld_type: 'fw', sides: { side_1: { heat_no: 'H-1' } } },
        welders: { set: [{ slot: 1, id: welder }] },
      },
    ])
    const { fields, lists, stamp } = await history(builder, 'weld', ours, { limit: 4 })
    const said = fields.map(({ name, position }) => [name['en'], position]).toSorted()
    expect(said).toEqual([
      ['Diameter', undefined],
      ['Root, Welder 2', 1],
      ['Side 1, Heat no', undefined],
      ['Weld type', undefined],
    ])
    expect(fields.find(({ path }) => path === 'size_inch')?.unit).toBe('in')
    const list = fields.find(({ path }) => path === 'weld_type')?.list ?? ''
    expect(Object.keys(lists)).toEqual([list])
    expect(lists[list]?.map(({ id }) => id)).toContain('fw')
    // of the rights it was read with, as the table and its rows
    const view = dataOf(await builder.page.view(place.projectId, 'weld_log_grid'))
    expect(stamp).toBe(view.stamp)
  })

  it('names nothing that is closed to the one who asks: no field, no option and no company', async () => {
    const [ours] = await twoWelds()
    await update(builder, [
      'weld',
      ours,
      1,
      { size_inch: 6, weld_date: '2026-12-20', noi_no: 'N-1' },
    ])
    await there('ndt_request', {
      ...{ method: 'rt', request_type: 'manual', request_date: '2026-12-24' },
      ...{ company: us, ndt_company: ndt, welds: { add: [{ id: ours }] } },
    })
    const told = await history(lab, 'weld', ours)
    // of the fields that were written the lab sees these; see the role in packages/piping
    const paths = [...new Set(told.fields.map(({ path }) => path))].toSorted()
    expect(paths).toEqual(['company', 'size_inch', 'weld_no', 'weld_type'])
    // that the weld belongs to somebody, and not to whom
    const changes = told.operations.flatMap((operation) => operation.changes)
    expect(changes.find(({ path }) => path === 'company')?.new).toEqual({ other: true })
    const text = JSON.stringify(told)
    for (const secret of ['weld_date', 'Weld date', 'NOI', 'N-1', us])
      expect(text).not.toContain(secret)
    expect(told.operations.map(({ actor }) => actor)).toEqual(
      told.operations.map(() => ({ other: true })),
    )
    expect(JSON.stringify(await history(builder, 'weld', ours))).toContain('Weld date')
  })
})

// karar 129, decision 0024 §10: what is not there yet is opened from the weld log
describe('the quality engineer and the drawings', () => {
  let quality: Person
  beforeAll(async () => {
    quality = await member('qc_engineer', staff)
  })
  const drawing = (company: string | null): object => {
    // the two numbers before are of twoWelds()
    number += 2
    const given = company === null ? {} : { fabrication_company: company }
    return { iso_no: `ISO-${String(number)}`, revision: '0', ...given }
  }
  const stands = async ({ id }: Made): Promise<boolean> => {
    const [row] = await query<{ gone: boolean }>(
      harness().db,
      'select deleted_at is not null as gone from record where id = $1',
      [id],
    )
    return row?.gone === false
  }

  it('opens an isometric and a spool, sees both and takes both back', async () => {
    // of nobody yet, and of a subcontractor: either way it stays in sight of who opened it
    for (const company of [null, us]) {
      const iso = await there('isometric', drawing(company), quality)
      const spool = await there('spool', { iso: { id: iso.id }, spool_no: 'SP01' }, quality)
      for (const [type, { id }] of [['isometric', iso] as const, ['spool', spool] as const])
        expect(dataOf(await quality.page.record(place.projectId, type, id)).can, type).toEqual({
          delete: false,
          assign: false,
          writable: [],
        })
      for (const { operation } of [spool, iso])
        expect(dataOf(await undo(quality, operation))).toMatchObject({ reverted: 1, skipped: [] })
      expect([await stands(spool), await stands(iso)]).toEqual([false, false])
    }
  })

  it('changes and deletes neither, not even their own, and takes back nothing of others', async () => {
    const iso = await there('isometric', drawing(us), quality)
    const spool = await there('spool', { iso: { id: iso.id }, spool_no: 'SP01' }, quality)
    for (const [type, { id }, changes] of [
      ['isometric', iso, { revision: '1' }],
      ['isometric', iso, { fabrication_company: them }],
      ['spool', spool, { spool_no: 'SP02' }],
    ] as const) {
      const at = [place.projectId, type, id] as const
      const asked = { ...frameOf(quality), version: 1 }
      expect(codeOf(await quality.page.updateRecord(...at, { ...asked, changes }))).toBe(
        'forbidden',
      )
      expect(codeOf(await quality.page.deleteRecord(...at, asked))).toBe('forbidden')
    }
    const other = await there('isometric', drawing(us))
    expect(codeOf(await undo(quality, other.operation))).toBe('forbidden')
    // nor their own, once somebody else has written into it
    await update(builder, ['isometric', iso.id, 1, { revision: '1' }])
    expect(codeOf(await undo(quality, iso.operation))).toBe('forbidden')
    expect([await stands(iso), await stands(spool), await stands(other)]).toEqual([
      ...[true, true, true],
    ])
  })

  it('the inspector and the subcontractor open neither', async () => {
    const inspector = await member('qc_inspector', staff)
    const iso = await there('isometric', drawing(us))
    for (const who of [inspector, sub])
      for (const [type, values] of [
        ['isometric', drawing(us)],
        ['spool', { iso: { id: iso.id }, spool_no: 'SP01' }],
      ] as const) {
        const asked = { ...frameOf(who), id: randomUUID(), values }
        expect(codeOf(await who.page.createRecord(place.projectId, type, asked))).toBe('forbidden')
      }
  })
})

describe('undoing', () => {
  it('is answered with what it left, is in the list, and is undone itself', async () => {
    const [ours] = await twoWelds()
    const operation = await update(builder, ['weld', ours, 1, { size_inch: 6, weld_no: 'W09' }])
    await update(builder, ['weld', ours, 2, { size_inch: 7 }])
    const undone = dataOf(await undo(builder, operation))
    expect(undone).toEqual({
      ...{ operationId: expect.any(String) as string, reverted: 1 },
      skipped: [
        {
          type: 'weld',
          id: ours,
          key: `ISO-${String(number)} / W01`,
          code: 'changed',
          whole: false,
          fields: [{ path: 'size_inch' }],
        },
      ],
    })
    const { operations } = dataOf(await builder.page.operations(place.projectId))
    expect(operations[0]).toMatchObject({
      ...{ id: undone.operationId, kind: 'revert', reverts: operation, canRevert: true },
    })
    expect(operations.find(({ id }) => id === operation)).toMatchObject({
      ...{ state: 'reverted', canRevert: false },
    })
    const again = dataOf(await undo(builder, undone.operationId ?? ''))
    expect(again).toMatchObject({ reverted: 1, skipped: [] })
    const record = dataOf(await builder.page.record(place.projectId, 'weld', ours))
    expect(record).toMatchObject({ key: `ISO-${String(number)} / W09`, values: { size_inch: 7 } })
  })

  it('a record that stays as a whole is told as one, with what keeps it', async () => {
    const [ours] = await twoWelds()
    const operation = await update(builder, ['weld', ours, 1, { size_inch: 6, weld_no: 'W09' }])
    const iso = await isoOf(ours)
    await there('weld', { company: us, iso, weld_no: 'W01', weld_type: 'bw' })
    const undone = dataOf(await undo(builder, operation))
    expect(undone).toMatchObject({
      ...{ operationId: null, reverted: 0 },
      skipped: [{ id: ours, code: 'key_taken', whole: true }],
    })
    const record = dataOf(await builder.page.record(place.projectId, 'weld', ours))
    expect(record).toMatchObject({ values: { size_inch: 6 } })
  })

  it('sent again it is done once, and two at the same time are one', async () => {
    const [ours] = await twoWelds()
    const operation = await update(builder, ['weld', ours, 1, { size_inch: 6 }])
    const frame = frameOf(builder)
    const at = [place.projectId, operation] as const
    const first = dataOf(await builder.page.revertOperation(...at, frame))
    expect(dataOf(await builder.page.revertOperation(...at, frame))).toEqual({
      ...{ operationId: first.operationId, reverted: 1, skipped: [], replayed: true },
    })
    // its id does not answer for another request
    const asked = { ...frame, version: 3, changes: { size_inch: 5 } }
    const wrote = await builder.page.updateRecord(place.projectId, 'weld', ours, asked)
    expect(codeOf(wrote)).toBe('request_taken')
    const next = await update(builder, ['weld', ours, 3, { size_inch: 9 }])
    const codes = await Promise.all(
      [builder, engineer].map(async (who) => codeOf(await undo(who, next))),
    )
    expect(codes.toSorted()).toEqual(['already_reverted', 'ok'])
  })

  it.each<[string, () => Promise<ApiResult<RevertedOperation>>, string]>([
    ['of nothing', () => undo(builder, randomUUID()), 'not_found'],
    [
      'of what they are told nothing of',
      async () => {
        const [, theirs] = await twoWelds()
        return undo(sub, await update(builder, ['weld', theirs, 1, { size_inch: 6 }]))
      },
      'not_found',
    ],
    [
      'of a record that is not theirs to undo',
      async () => {
        const [ours] = await twoWelds()
        const [opened] = await query<{ id: string }>(
          harness().db,
          `select operation_id as id from record_change where record_id = $1 and path = '@created'`,
          [ours],
        )
        return undo(sub, opened?.id ?? '')
      },
      'forbidden',
    ],
    [
      'on behalf of somebody else',
      async () => {
        const [ours] = await twoWelds()
        const operation = await update(builder, ['weld', ours, 1, { size_inch: 6 }])
        return builder.page.revertOperation(place.projectId, operation, frameOf(sub))
      },
      'person_changed',
    ],
    [
      'of a change of people',
      async () => {
        const { operations } = dataOf(await boss.page.operations(place.projectId, { limit: 200 }))
        const people = operations.find(({ kind }) => kind === 'membership')
        expect(people).toMatchObject({ state: 'not_revertible', canRevert: false })
        return undo(boss, people?.id ?? '')
      },
      'not_revertible',
    ],
  ])('%s is refused', async (_name, ask, code) => {
    const operations = async (): Promise<number> =>
      (await query(harness().db, `select 1 as n from operation where kind = 'revert'`)).length
    const before = await operations()
    expect(codeOf(await ask())).toBe(code)
    expect(await operations()).toBe(before)
  })

  it('whoever sees a record and did not open it does not take it back', async () => {
    const [ours] = await twoWelds()
    const report = await there(
      'ndt_report',
      {
        ...{ report_no: 'R-9', report_date: '2026-12-24', method: 'rt', ndt_company: ndt },
        welds: { add: [{ id: ours, through: { result: 'acc' } }] },
      },
      builder,
    )
    // the laboratory sees the report, and did not open it
    expect(codeOf(await undo(lab, report.operation))).toMatch(/^(?:forbidden|not_found)$/u)
    expect(dataOf(await undo(builder, report.operation))).toMatchObject({
      reverted: 1,
      skipped: [],
    })
  })

  it('what they opened is theirs to take back only while they may open such a one', async () => {
    const inspector = await member('qc_inspector', staff)
    const pack = await there('test_package', { tp_no: 'TP-1', company: us })
    const values = {
      ...{ test_package: { id: pack.id }, category: 'a', description: 'd' },
      ...{ raised_date: '2026-12-24', responsible_party: them },
    }
    const punch = await there('punch_item', values, inspector)
    await query(
      harness().db,
      `update project_member set role_keys = '{subcon_quality}', party_id = $1 where user_id = $2`,
      [us, inspector.user.id],
    )
    const at = [place.projectId, 'punch_item', punch.id] as const
    // it is read through our test package, and is the work of the other company
    expect(codeOf(await inspector.page.record(...at))).toBe('ok')
    expect(codeOf(await undo(inspector, punch.operation))).toBe('forbidden')
    expect(codeOf(await builder.page.record(...at))).toBe('ok')
  })

  it('the number of a record in the bin is told to whoever sees the bin', async () => {
    const [first] = await twoWelds()
    const name = `ISO-${String(number)} / W01`
    const [second] = await twoWelds()
    const change = async (version: number): Promise<string> => {
      const items = [first, second].map((id) => ({
        ...{ op: 'update' as const, id, version, changes: { size_inch: version } },
      }))
      const asked = { ...frameOf(sub), items }
      return dataOf(await sub.page.writeRecords(place.projectId, 'weld', asked)).operationId ?? ''
    }
    const [older, newer] = [await change(1), await change(2)]
    const asked = { ...frameOf(builder), version: 3 }
    dataOf(await builder.page.deleteRecord(place.projectId, 'weld', first, asked))
    const left = { type: 'weld', id: first, whole: true, fields: [] }
    expect(dataOf(await undo(sub, newer)).skipped).toEqual([
      { ...left, key: null, code: 'not_found' },
    ])
    expect(dataOf(await undo(builder, older)).skipped).toEqual([
      { ...left, key: name, code: 'record_deleted' },
    ])
  })

  it('shows the record as it is now, with the columns of the table, also when nothing was undone', async () => {
    const [ours] = await twoWelds()
    const operation = await update(builder, ['weld', ours, 1, { size_inch: 6 }])
    const columns = ['size_inch', 'weld_no', 'iso.revision', 'no_such_field']
    const frame = { ...frameOf(builder), record: { type: 'weld', id: ours, columns } }
    const revert = (of: string, asked: object = frame): Promise<ApiResult<RevertedOperation>> =>
      builder.page.revertOperation(place.projectId, of, asked as typeof frame)
    const first = dataOf(await revert(operation))
    // as a row of the table: with what is read through a link, and without what there is not
    expect(first.record).toMatchObject({ id: ours, version: 3, values: { size_inch: null } })
    const shown = {
      size_inch: null,
      weld_no: 'W01',
      iso: { items: [{ values: { revision: '0' } }] },
    }
    expect(first.record?.values).toMatchObject(shown)
    expect(Object.keys(first.record?.values ?? {})).toHaveLength(3)
    // sent once more it says how it is by now
    await update(engineer, ['weld', ours, 3, { size_inch: 9 }])
    expect(dataOf(await revert(operation))).toMatchObject({
      ...{ operationId: first.operationId, replayed: true },
      record: { version: 4, values: { size_inch: 9 } },
    })
    const changed = await update(builder, ['weld', ours, 4, { size_inch: 10 }])
    await update(engineer, ['weld', ours, 5, { size_inch: 11 }])
    expect(dataOf(await revert(changed, { ...frame, ...frameOf(builder) }))).toMatchObject({
      ...{ operationId: null, skipped: [{ code: 'changed' }] },
      record: { version: 6, values: { size_inch: 11 } },
    })
    // without the question there is no answer to it
    const last = await update(builder, ['weld', ours, 6, { size_inch: 12 }])
    expect(dataOf(await undo(builder, last))).not.toHaveProperty('record')
    for (const record of [{ type: 'weld' }, { type: 'weld', id: ours, columns: [1] }, null])
      expect(codeOf(await revert(last, { ...frameOf(builder), record }))).toBe('validation_failed')
  })

  it('shows no record and no field that the person does not see, whatever was undone', async () => {
    const [ours, theirs] = await twoWelds()
    await update(builder, ['weld', ours, 1, { weld_date: '2026-12-20', noi_no: 'N-1' }])
    await there('ndt_request', {
      ...{ method: 'rt', request_type: 'manual', request_date: '2026-12-24' },
      ...{ company: us, ndt_company: ndt, welds: { add: [{ id: ours }] } },
    })
    const report = await there(
      'ndt_report',
      {
        ...{ report_no: 'R-11', report_date: '2026-12-24', method: 'rt', ndt_company: ndt },
        welds: { add: [{ id: ours, through: { result: 'acc' } }] },
      },
      builder,
    )
    const own = async (version: number): Promise<string> =>
      update(lab, ['ndt_report', report.id, version, { report_no: `R-5${String(version)}` }])
    const undoOwn = async (
      version: number,
      type: string,
      id: string,
    ): Promise<RevertedOperation> => {
      const columns = ['weld_no', 'size_inch', 'weld_date', 'noi_no', 'company']
      const asked = { ...frameOf(lab), record: { type, id, columns } }
      const operation = await own(version)
      const undone = dataOf(await lab.page.revertOperation(place.projectId, operation, asked))
      expect(undone).toMatchObject({ reverted: 1, skipped: [] })
      const again = dataOf(await lab.page.revertOperation(place.projectId, operation, asked))
      expect(again).toMatchObject({ replayed: true })
      expect(again.record).toEqual(undone.record)
      return undone
    }
    const { record } = await undoOwn(1, 'weld', ours)
    expect(Object.keys(record?.values ?? {}).toSorted()).toEqual([
      'company',
      'size_inch',
      'weld_no',
    ])
    for (const secret of ['2026-12-20', 'N-1']) expect(JSON.stringify(record)).not.toContain(secret)
    // the same as they read elsewhere
    const { values } = dataOf(await lab.page.record(place.projectId, 'weld', ours))
    expect(values).toMatchObject(record?.values ?? {})
    // of the other company, of nobody, and of a type there is not: the same answer
    expect((await undoOwn(3, 'weld', theirs)).record).toBeNull()
    expect((await undoOwn(5, 'weld', randomUUID())).record).toBeNull()
    expect((await undoOwn(7, 'no_such_type', ours)).record).toBeNull()
  })

  it('of a record that is taken back nothing is shown', async () => {
    const [ours] = await twoWelds()
    const iso = await isoOf(ours)
    const weld = await there('weld', { company: us, iso, weld_no: 'W02', weld_type: 'bw' })
    const asked = {
      ...frameOf(builder),
      record: { type: 'weld', id: weld.id, columns: ['weld_no'] },
    }
    const undone = dataOf(
      await builder.page.revertOperation(place.projectId, weld.operation, asked),
    )
    expect(undone).toMatchObject({ reverted: 1, skipped: [], record: null })
  })

  it('in an archived project nothing is undone, and nobody is offered to', async () => {
    const [ours] = await twoWelds()
    const operation = await update(builder, ['weld', ours, 1, { size_inch: 6 }])
    await query(harness().db, `update project set status = 'archived' where id = $1`, [
      place.projectId,
    ])
    expect(codeOf(await undo(builder, operation))).toBe('project_archived')
    const { operations } = dataOf(await builder.page.operations(place.projectId))
    expect(operations.filter(({ canRevert }) => canRevert)).toEqual([])
    expect(operations.find(({ id }) => id === operation)?.state).toBe('open')
  })

  it('no number and no name of the project stands in the log', () => {
    for (const text of ['ISO-', 'W09', 'R-9', 'F-OURS']) expect(logged()).not.toContain(text)
  })
})

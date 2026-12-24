// Changing, deleting and bringing back records over HTTP, on a real database and the repository's own packages
// (decision 0019 §1, part 5-4b): the answers and their codes as the page reads them, the same request again, and what a
// company of the project does not learn. What is written is tested in the engine (records-write-change.db.test.ts).
import { randomUUID } from 'node:crypto'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { ApiResult } from '../../../web/src/api/contract.ts'
import type { RecordItem, WroteRecord } from '../../../web/src/api/records-client.ts'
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
let builder: Person
let engineer: Person
let sub: Person
let rival: Person
let [us, them, staff] = ['', '', '']

const member = (role: string, partyId: string): Promise<Person> =>
  newMember(app, harness().db, place, { roleKeys: [role], partyId })

beforeAll(async () => {
  h = await createDbHarness()
  app = h.app({ packages: packagesDeps(loadCatalog()), logger }).app
  const own = await ownedProject(app)
  await installed(app, own, ['core', 'welding', 'piping'])
  place = { ...own, page: personOf(app, own.user).page }
  us = await newParty(place, 'subcontractor')
  them = await newParty(place, 'subcontractor')
  staff = await newParty(place, 'main_contractor')
  builder = await member('project_manager', staff)
  engineer = await member('construction_engineer', staff)
  sub = await member('subcon_quality', us)
  rival = await member('subcon_quality', them)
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
const refusalOf = <T>(result: ApiResult<T>): readonly [string, unknown] => {
  if (result.ok) throw new Error('written')
  return [result.error.code, result.error.recordRefusal]
}
async function there(type: string, values: object): Promise<string> {
  const id = randomUUID()
  const at = [place.projectId, type] as const
  dataOf(await builder.page.createRecord(...at, { ...frameOf(builder), id, values }))
  return id
}
const drawing = (iso_no: string): Promise<string> =>
  there('isometric', { iso_no, revision: '0', fabrication_company: us })
const weldOn = (iso: string, weld_no: string, more: object = {}): Promise<string> =>
  there('weld', { company: us, iso: { id: iso }, weld_no, weld_type: 'bw', ...more })

type Change = readonly [type: string, id: string, version: number, changes: object]
const update = (
  who: Person,
  [type, id, version, changes]: Change,
  more: object = {},
): Promise<ApiResult<WroteRecord>> =>
  who.page.updateRecord(place.projectId, type, id, { ...frameOf(who), version, changes, ...more })
const erase = (
  who: Person,
  type: string,
  id: string,
  version: number,
): Promise<ApiResult<WroteRecord>> =>
  who.page.deleteRecord(place.projectId, type, id, { ...frameOf(who), version })
const bringBack = (who: Person, type: string, id: string): Promise<ApiResult<WroteRecord>> =>
  who.page.restoreRecord(place.projectId, type, id, frameOf(who))
const count = async (table: string): Promise<number> =>
  (
    await query(harness().db, `select 1 as n from ${table} where project_id = $1`, [
      place.projectId,
    ])
  ).length

describe('a record that is changed', () => {
  it('is answered as it is read, with what the person may do with it', async () => {
    const weld = await weldOn(await drawing('ISO-1'), 'W01')
    const { record, operationId, warnings } = dataOf(
      await update(builder, ['weld', weld, 1, { size_inch: 6.5 }]),
    )
    expect(operationId).toMatch(/^[\da-f-]{36}$/u)
    expect(record).toMatchObject({ id: weld, version: 2, values: { size_inch: 6.5 } })
    expect(warnings).toEqual([])
    expect(dataOf(await builder.page.record(place.projectId, 'weld', weld))).toEqual(record)
    // of the columns that are asked for only
    const some = await update(builder, ['weld', weld, 2, { size_inch: 7 }], {
      columns: ['weld_no', 'no_such_field'],
    })
    expect(dataOf(some).record?.values).toEqual({ weld_no: 'W01' })
  })

  it('sent again is answered with the record and written once; nothing to change writes nothing', async () => {
    const weld = await weldOn(await drawing('ISO-2'), 'W01')
    const frame = frameOf(builder)
    const asked = { ...frame, version: 1, changes: { size_inch: 6 } }
    const at = [place.projectId, 'weld', weld] as const
    const first = dataOf(await builder.page.updateRecord(...at, asked))
    const before = await count('operation')
    const again = dataOf(await builder.page.updateRecord(...at, asked))
    expect(again).toEqual({ ...first, replayed: true })
    const same = dataOf(await update(builder, ['weld', weld, 2, { size_inch: 6 }]))
    expect(same).toMatchObject({ operationId: null, record: { version: 2 } })
    expect(await count('operation')).toBe(before)
    // the id of the request belongs to the weld
    const other = await weldOn(await drawing('ISO-3'), 'W01')
    const strange = await builder.page.deleteRecord(place.projectId, 'weld', other, {
      ...{ ...frame, version: 1 },
    })
    expect(refusalOf(strange)).toEqual(['request_taken', undefined])
    // and to its change: to delete it with the same id is not said to be done
    const deleted = await builder.page.deleteRecord(...at, { ...frame, version: 2 })
    expect(refusalOf(deleted)).toEqual(['request_taken', undefined])
    expect(dataOf(await builder.page.record(...at))).toMatchObject({ version: 2 })
  })

  it('that somebody else changed first: the person is shown how it is now, as they may see it', async () => {
    const weld = await weldOn(await drawing('ISO-4'), 'W01')
    dataOf(await update(builder, ['weld', weld, 1, { size_inch: 6 }]))
    const [code, refusal] = refusalOf(await update(engineer, ['weld', weld, 1, { size_inch: 8 }]))
    expect(code).toBe('version_conflict')
    expect(refusal).toEqual({
      now: dataOf(await engineer.page.record(place.projectId, 'weld', weld)),
    })
    expect(refusal).toMatchObject({ now: { version: 2, values: { size_inch: 6 } } })
  })

  it('renames what hangs on it, and is not renamed to what is taken', async () => {
    const [iso, other] = [await drawing('ISO-5'), await drawing('ISO-6')]
    const weld = await weldOn(iso, 'W01')
    const key = async (): Promise<unknown> =>
      dataOf(await sub.page.record(place.projectId, 'weld', weld)).key
    dataOf(await update(builder, ['isometric', iso, 1, { iso_no: 'ISO-5A' }]))
    expect(await key()).toBe('ISO-5A / W01')
    expect(refusalOf(await update(builder, ['isometric', iso, 2, { iso_no: 'iso-6' }]))).toEqual([
      'key_taken',
      { fields: [{ path: 'iso_no', code: 'duplicate' }], holder: { id: other, key: 'ISO-6' } },
    ])
  })

  it('is refused with the fields, and for whoever does not see it there is none', async () => {
    const weld = await weldOn(await drawing('ISO-7'), 'W01')
    const wrong = { size_inch: 'six', nobody: 1, weld_no: null }
    expect(refusalOf(await update(builder, ['weld', weld, 1, wrong]))).toEqual([
      'validation_failed',
      {
        fields: [
          { path: 'size_inch', code: 'wrong_type' },
          { path: 'nobody', code: 'unknown_field' },
          { path: 'weld_no', code: 'required' },
        ],
      },
    ])
    for (const id of [weld, randomUUID()]) {
      expect(refusalOf(await update(rival, ['weld', id, 1, { size_inch: 1 }]))).toEqual([
        ...['not_found', undefined],
      ])
    }
    const sent = await builder.page.updateRecord(place.projectId, 'weld', weld, {
      ...{ ...frameOf(sub), version: 1, changes: { size_inch: 1 } },
    })
    expect(refusalOf(sent)).toEqual(['person_changed', undefined])
  })
})

describe('a record that is deleted', () => {
  it('is in the bin and nowhere else, and comes back from there', async () => {
    const iso = await drawing('ISO-20')
    const weld = await weldOn(iso, 'W01')
    const gone = dataOf(await erase(builder, 'weld', weld, 1))
    expect(gone).toMatchObject({ record: null, warnings: [] })
    expect(refusalOf(await builder.page.record(place.projectId, 'weld', weld))[0]).toBe('not_found')
    const bin = { deleted: true, search: 'ISO-20' }
    const listed = dataOf(await builder.page.records(place.projectId, 'weld', bin))
    expect(listed.rows.map(({ id }) => id)).toEqual([weld])
    // whoever may not delete does not hear of it
    expect(refusalOf(await update(builder, ['weld', weld, 2, {}]))[0]).toBe('record_deleted')
    expect(refusalOf(await update(sub, ['weld', weld, 2, {}]))[0]).toBe('not_found')
    const back = dataOf(await bringBack(builder, 'weld', weld))
    expect(back.record).toMatchObject({
      ...{ id: weld, version: 3, key: 'ISO-20 / W01' },
      values: { iso: { items: [{ id: iso }] } },
    })
    expect(refusalOf(await bringBack(builder, 'weld', weld))[0]).toBe('not_deleted')
  })

  it('is kept while others are linked to it: they are named as far as the person sees them', async () => {
    const iso = await drawing('ISO-21')
    const welds = [await weldOn(iso, 'W01'), await weldOn(iso, 'W02')]
    const [code, refusal] = refusalOf(await erase(builder, 'isometric', iso, 1))
    expect([code, refusal]).toEqual([
      'record_linked',
      {
        linkers: welds.map((id, i) => ({
          ...{ type: 'weld', id, key: `ISO-21 / W0${String(i + 1)}` },
        })),
        hasHidden: false,
      },
    ])
  })

  it('does not come back without the drawing it is on', async () => {
    const iso = await drawing('ISO-22')
    const weld = await weldOn(iso, 'W01')
    dataOf(await erase(builder, 'weld', weld, 1))
    dataOf(await erase(builder, 'isometric', iso, 1))
    expect(refusalOf(await bringBack(builder, 'weld', weld))[0]).toBe('target_deleted')
    dataOf(await bringBack(builder, 'isometric', iso))
    expect(dataOf(await bringBack(builder, 'weld', weld)).record?.key).toBe('ISO-22 / W01')
  })
})

describe('many records', () => {
  const batch = (
    who: Person,
    items: readonly RecordItem[],
    more: object = {},
  ): ReturnType<Person['page']['writeRecords']> =>
    who.page.writeRecords(place.projectId, 'weld', { ...frameOf(who), items, ...more })

  it('are opened, changed and deleted in one operation, and what is wrong is named', async () => {
    const iso = await drawing('ISO-30')
    const [a, b] = [await weldOn(iso, 'W01'), await weldOn(iso, 'W02')]
    const [c, d] = [await weldOn(iso, 'W03', { size_inch: 5 }), await weldOn(iso, 'W04')]
    const fresh = randomUUID()
    const values = { company: us, iso: { id: iso }, weld_no: 'W02', weld_type: 'bw' }
    const items: readonly RecordItem[] = [
      { op: 'update', id: a, version: 1, changes: { size_inch: 4 } },
      { op: 'delete', id: b, version: 1 },
      { op: 'create', id: fresh, values },
      { op: 'update', id: c, version: 1, changes: { size_inch: 5 } },
      { op: 'update', id: d, version: 9, changes: { size_inch: 5 } },
    ]
    const before = await count('operation')
    const frame = frameOf(builder)
    const answer = dataOf(await batch(builder, items, frame))
    expect(answer).toMatchObject({
      written: [
        { id: a, version: 2 },
        { id: b, version: 2 },
        { id: fresh, version: 1 },
      ],
      unchanged: [{ id: c, version: 1 }],
      skipped: [{ id: d, code: 'version_conflict', fields: [] }],
    })
    expect(await count('operation')).toBe(before + 1)
    // again: the one in the bin is written and not shown; the others may be sent once more
    const again = dataOf(await batch(builder, items, { ...frame, columns: ['size_inch'] }))
    expect(again).toMatchObject({
      ...{ replayed: true, notWritten: [c, d] },
      records: [
        { id: a, version: 2, values: { size_inch: 4 }, can: { delete: true } },
        { id: fresh, version: 1 },
      ],
    })
    expect(again).toMatchObject({ records: { length: 2 } })
  })

  it('need every right that something in the request needs', async () => {
    const iso = await drawing('ISO-31')
    const [weld, other] = [await weldOn(iso, 'W01'), await weldOn(iso, 'W02')]
    const change = { op: 'update', id: weld, version: 1, changes: { size_inch: 4 } } as const
    // the quality manager of the subcontractor changes welds and deletes none
    const both = await batch(sub, [change, { op: 'delete', id: other, version: 1 }])
    expect(refusalOf(both)).toEqual(['forbidden', undefined])
    const { version } = dataOf(await builder.page.record(place.projectId, 'weld', weld))
    expect(version).toBe(1)
  })
})

describe('a list', () => {
  it('says of each row what this person may do with it, and a write then does just that', async () => {
    const iso = await drawing('ISO-40')
    const weld = await weldOn(iso, 'W01')
    const listed = async (
      who: Person,
    ): Promise<{ delete: boolean; writable: readonly string[] }> => {
      const { rows } = dataOf(await who.page.records(place.projectId, 'weld', { search: 'ISO-40' }))
      const [row] = rows
      if (row?.can === undefined) throw new Error('nothing said')
      return row.can
    }
    const [wide, near] = [await listed(builder), await listed(sub)]
    expect(wide.delete).toBe(true)
    expect(near.delete).toBe(false)
    // of the engine, and of a step
    for (const path of ['created_by', 'fitup_approved_by'])
      expect(wide.writable).not.toContain(path)
    // its own company is written on the weld, and the subcontractor does not change that
    let version = 1
    for (const [path, value] of Object.entries({ size_inch: 3, company: us, spec: 'x' })) {
      const wrote = await update(sub, ['weld', weld, version, { [path]: value }])
      expect(wrote.ok, path).toBe(near.writable.includes(path))
      if (wrote.ok) version = wrote.data.record?.version ?? version
    }
    expect(version).toBe(2)
  })
})

describe('what the server says to itself', () => {
  it('names no value', () => {
    for (const word of ['ISO-', 'W01', 'size_inch']) expect(logged()).not.toContain(word)
  })
})

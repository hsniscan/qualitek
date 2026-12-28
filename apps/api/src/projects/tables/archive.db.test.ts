// Taking a column away and bringing it back, over HTTP on a real database and the repository's own packages
// (decision 0031, "6b-2'nin tarifi", Adım 6; K27 to K29): what was written stays, how many records have it, who
// took it away, every refusal. What the database itself promises is in db/tests/column-archive.test.ts, what a
// company outside is told in outside.db.test.ts.
import { randomUUID } from 'node:crypto'
import { createKysely, runInProjectScope } from '@qualitek/db/query'
import { withClient } from '@qualitek/db/testing'
import { jsonEqual, type JsonObject } from '@qualitek/definition'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { ApiResult } from '../../../../web/src/api/contract.ts'
import { loadCatalog } from '../../packages/catalog.ts'
import { createRateLimiter } from '../../packages/rate-limit.ts'
import { packagesDeps } from '../../packages/setup.ts'
import { createDbHarness, type DbHarness } from '../../test-support/db-harness.ts'
import { captureLogger } from '../../test-support/fakes.ts'
import { query, type Place } from '../../test-support/people-db.ts'
import { asOwner } from '../../test-support/projects.ts'
import { changed, names, writtenRows } from '../../test-support/role-projects.ts'
import {
  ask,
  codeIn,
  crewOf,
  dataIn,
  designer,
  documentsOf,
  forceDefinition,
  LOG,
  newWeld,
  PAINT,
  readyPlace,
  RULES,
  writer,
  type Answer,
  type Change,
  type Crew,
  type Designer,
  type Who,
} from '../../test-support/table-projects.ts'
import { whileWaiting } from '../../test-support/waiting.ts'
import { CHANGE_LIMIT } from '../roles/change-sql.ts'

let h: DbHarness | undefined
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}
const log = captureLogger()
const catalog = packagesDeps(loadCatalog())
let app: Hono
/** One project the refusals are asked of: `noi_result` was taken away from it, and nothing is changed any more. */
let still: Place
let crew: Crew

beforeAll(async () => {
  h = await createDbHarness()
  app = h.app({ packages: catalog, logger: log.logger }).app
  still = await readyPlace(app)
  crew = await crewOf(app, h.db, still)
  await designer(app, still, still).archive('noi_result')
})
afterAll(async () => {
  await h?.close()
})

const rowsOf = ({ projectId }: Place): Promise<string> => writtenRows(harness().db, projectId)
const applied = (answer: Answer): Change => (dataIn(answer) as { change: Change }).change
const latest = async ({ projectId }: Place): Promise<JsonObject> =>
  (await documentsOf(harness().db, projectId)).at(-1) ?? {}
const errorIn = ([, body]: Answer): { code: string; details?: Record<string, unknown> } =>
  body['error'] as never

interface Archived {
  readonly field: string
  readonly label: Readonly<Record<string, string>>
  readonly filled: number | null
  readonly at: string
  readonly by: string | null
  readonly isNameTaken: boolean
}
const listOf = async (own: Designer, view?: string): Promise<readonly Archived[]> =>
  dataIn(await own.archived(view))['columns'] as readonly Archived[]
const pathsFor = async (who: Who, { projectId }: Place): Promise<readonly string[]> => {
  const { columns } = dataIn(await ask(app, who, projectId, `/views/${LOG}`)) as {
    columns: readonly { path: string }[]
  }
  return columns.map(({ path }) => path)
}
/** Each of them, with everything about it. */
const versionsOf = ({ projectId }: Place): Promise<unknown> =>
  query(
    harness().db,
    'select id, version, data, updated_at from record where project_id = $1 order by id',
    [projectId],
  )

describe('a column is taken away and comes back', () => {
  it('asked about first, then done; and back again: the definition is the one of before', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    const untouched = await rowsOf(place)
    expect(dataIn(await own.design())).toMatchObject({ archived: 0, undo: null })
    expect(await listOf(own)).toEqual([])

    const sent = await own.moving('noi_no', { confirmed: false })
    const asked = await own.sendArchive(sent)
    expect(asked[0]).toBe(200)
    const roles = expect.arrayContaining([expect.objectContaining({ role: 'qc_engineer' })]) as []
    expect(dataIn(asked)).toEqual({
      result: 'effect',
      effect: {
        ...{ kind: 'archive', label: { tr: 'NOI no', en: 'NOI no' }, places: [], skipped: 0 },
        tables: [expect.objectContaining({ en: 'Weld log' })],
        ...{ sees: roles, endsInstallUndo: true },
        hidden: [expect.objectContaining({ role: 'ndt_contractor' })],
      },
    })
    expect(await rowsOf(place)).toBe(untouched)

    const answer = await own.sendArchive({ ...sent, confirmed: true })
    expect(answer[0]).toBe(201)
    const change = applied(answer)
    expect(change).toMatchObject({ id: sent['id'], field: 'noi_no' })
    const storedOf = (id: string): Promise<unknown> =>
      query(
        harness().db,
        `select p.about_table, p.status, p.impact, v.source, o.kind
           from definition_patch p join definition_version v on v.id = p.result_version_id
           join operation o on o.source_ref = 'definition_patch:' || p.id where p.id = $1`,
        [id],
      )
    const row = {
      about_table: true,
      status: 'applied',
      source: 'screen',
      kind: 'definition_change',
    }
    const at = { view: LOG, type: 'weld', field: 'noi_no' }
    expect(await storedOf(change.id)).toEqual([
      { ...row, impact: { action: 'archive_column', ...at } },
    ])
    const panel = dataIn(await own.design())
    expect(panel).toMatchObject({
      ...{ baseVersionId: change.versionId, archived: 1 },
      undo: {
        ...{ patchId: change.id, is: 'archive', label: { en: 'NOI no' }, at: change.at },
        isUsed: false,
      },
    })
    expect(JSON.stringify(panel['columns'])).not.toContain('noi_no')
    expect(await pathsFor(place, place)).not.toContain('noi_no')

    const returning = await own.moving('noi_no', { confirmed: false })
    const written = await rowsOf(place)
    expect(dataIn(await own.sendRestore(returning))).toMatchObject({
      ...{ result: 'effect' },
      effect: { kind: 'restore', label: { en: 'NOI no' }, skipped: 0, endsInstallUndo: false },
    })
    expect(await rowsOf(place)).toBe(written)
    const back = applied(await own.sendRestore({ ...returning, confirmed: true }))
    expect(await storedOf(back.id)).toEqual([
      { ...row, impact: { action: 'restore_column', ...at } },
    ])
    expect(dataIn(await own.design())).toMatchObject({
      ...{ archived: 0, undo: { patchId: back.id, is: 'restore', label: { en: 'NOI no' } } },
    })
    const documents = await documentsOf(harness().db, place.projectId)
    expect(documents).toHaveLength(3)
    expect(jsonEqual(documents[0] ?? null, documents[2] ?? null)).toBe(true)
  })

  it('and what was written, the history and the versions of the records stay', async () => {
    const place = await readyPlace(app)
    const { builder, us } = await crewOf(app, harness().db, place)
    const own = designer(app, place, place)
    const { field } = await own.add()
    const write = writer(app, place, builder)
    const values = { noi_no: 'N-1', noi_date: '2026-12-01', [field]: 'red' }
    const weld = await newWeld(write, us, values)
    await newWeld(write, us)
    dataIn(await write.update('weld', weld, 1, { noi_no: 'N-2', [field]: 'teal' }))
    const at = `/records/weld/${weld}`
    const read = async (): Promise<string> =>
      JSON.stringify([
        dataIn(await ask(app, builder, place.projectId, at)),
        dataIn(await ask(app, builder, place.projectId, `${at}/history`)),
        dataIn(
          await ask(app, builder, place.projectId, '/records/weld/query', {
            ...{ view: LOG, columns: ['noi_no', 'noi_date', field] },
          }),
        ),
      ]).replaceAll(/"stamp":"[0-9a-f]+"/g, '"stamp":""')
    const [before, records] = [await read(), await versionsOf(place)]
    for (const word of ['N-1', 'N-2', '2026-12-01', 'teal']) expect(before).toContain(word)

    const gone = ['noi_no', 'noi_date', field]
    for (const one of gone) await own.archive(one)
    expect(await versionsOf(place)).toEqual(records)
    const seen = JSON.stringify([
      await ask(app, builder, place.projectId, at),
      await ask(app, builder, place.projectId, `${at}/history`),
      await ask(app, builder, place.projectId, '/operations'),
    ])
    for (const word of ['N-1', 'N-2', '2026-12-01', 'teal', ...gone])
      expect(seen).not.toContain(word)
    // whoever still has the old table on the screen writes into nothing
    const late = await write.update('weld', weld, 2, { noi_no: 'N-3' })
    expect(late[0]).toBe(400)
    expect(await versionsOf(place)).toEqual(records)
    // the rest of the row is written, and what is in the archive goes through it
    dataIn(await write.update('weld', weld, 2, { size_inch: 4 }))
    const [row] = await query<{ data: object }>(
      harness().db,
      'select data from record where id = $1',
      [weld],
    )
    expect(row?.data).toMatchObject({ noi_no: 'N-2', noi_date: '2026-12-01', [field]: 'teal' })
    dataIn(await write.update('weld', weld, 3, { size_inch: null }))

    expect((await listOf(own)).map((one) => [one.field, one.filled])).toEqual([
      ...[
        [field, 1],
        ['noi_date', 1],
        ['noi_no', 1],
      ],
    ])
    // in another order than they went
    for (const one of ['noi_date', field, 'noi_no']) await own.restore(one)
    const after = JSON.parse(await read()) as [{ values: object }, unknown, unknown]
    expect(after[0].values).toMatchObject({
      noi_no: 'N-2',
      noi_date: '2026-12-01',
      [field]: 'teal',
    })
    const history = JSON.stringify(after[1])
    for (const word of ['N-1', 'N-2', 'red', 'teal']) expect(history).toContain(word)
    const paths = await pathsFor(place, place)
    expect(paths.slice(paths.indexOf('noi_no'), paths.indexOf('noi_no') + 3)).toEqual([
      ...['noi_no', 'noi_date', 'noi_result'],
    ])
    expect(paths.indexOf(field)).toBe(paths.indexOf('weld_no') + 1)
  })

  it('and either is taken back, whatever was written: the document of before is in force', async () => {
    const place = await readyPlace(app)
    const { builder, us } = await crewOf(app, harness().db, place)
    const own = designer(app, place, place)
    const { field, id: adding } = await own.add()
    await newWeld(writer(app, place, builder), us, { [field]: 'red' })
    const all = (): Promise<readonly JsonObject[]> => documentsOf(harness().db, place.projectId)

    const first = await own.archive(field)
    expect(codeIn(await own.revert(adding))).toBe('409 not_latest')
    const undone = applied(await own.revert(first.id))
    expect(undone.field).toBe(field)
    let documents = await all()
    expect(jsonEqual(documents.at(-1) ?? null, documents.at(-3) ?? null)).toBe(true)
    expect(await pathsFor(place, place)).toContain(field)
    expect(dataIn(await own.design())).toMatchObject({ archived: 0, undo: null })

    await own.archive(field)
    const back = await own.restore(field)
    expect(dataIn(await own.design())).toMatchObject({ undo: { is: 'restore', isUsed: false } })
    // it goes into the archive again, not away for good
    applied(await own.revert(back.id))
    documents = await all()
    expect(jsonEqual(documents.at(-1) ?? null, documents.at(-3) ?? null)).toBe(true)
    expect(await listOf(own)).toMatchObject([{ field, filled: 1 }])
    await own.restore(field)
    expect(await pathsFor(place, place)).toContain(field)
  })

  it('the page reads all of it with its own client', async () => {
    const place = await readyPlace(app)
    const { page, projectId, user } = place
    const person = user.id
    const good = <T>(answer: ApiResult<T>): T => {
      if (!answer.ok) throw new Error(answer.error.code)
      return answer.data
    }
    const { baseVersionId } = good(await page.design(projectId, LOG, person))
    const asked = { person, baseVersionId, field: 'noi_date' }
    expect(good(await page.column(projectId, LOG, asked)).removal).toEqual({
      ...{ isAllowed: true, places: [] },
    })
    const kept = good(await page.column(projectId, LOG, { ...asked, field: 'weld_no' })).removal
    expect(kept.isAllowed).toBe(false)
    const refused = await page.archiveColumn(projectId, LOG, {
      ...{ ...asked, field: 'weld_no', id: randomUUID(), confirmed: false },
    })
    expect(refused).toMatchObject({
      ...{ ok: false, error: { code: 'column_not_removable', keptBy: kept.places } },
    })
    const sent = { ...asked, id: randomUUID() }
    expect(
      good(await page.archiveColumn(projectId, LOG, { ...sent, confirmed: false })),
    ).toMatchObject({ result: 'effect', effect: { kind: 'archive' } })
    good(await page.archiveColumn(projectId, LOG, { ...sent, confirmed: true }))
    expect(good(await page.design(projectId, LOG, person))).toMatchObject({
      ...{ archived: 1, undo: { is: 'archive' } },
    })
    const list = good(await page.archivedColumns(projectId, LOG, person))
    expect(list.columns).toMatchObject([{ field: 'noi_date', type: 'date', filled: 0 }])
    const back = {
      ...{ id: randomUUID(), person, baseVersionId: list.baseVersionId, field: 'noi_date' },
    }
    const other = { ...back, label: 'Notice date' }
    expect(
      good(await page.restoreColumn(projectId, LOG, { ...other, confirmed: false })),
    ).toMatchObject({ result: 'effect', effect: { label: { tr: 'Notice date' } } })
    expect(
      good(await page.restoreColumn(projectId, LOG, { ...back, confirmed: true })),
    ).toMatchObject({ result: 'applied', change: { id: back.id } })
  })
})

describe('what the page of a column says of taking it away', () => {
  const removal = async (field: string, view?: string): Promise<unknown> =>
    dataIn(await designer(app, still, still).column(field, {}, view))['removal']

  it('that it can go, or everything that keeps it, by the names of the project', async () => {
    for (const field of ['noi_no', 'noi_date'])
      expect(await removal(field), field).toEqual({ isAllowed: true, places: [] })
    const label = expect.objectContaining({ en: expect.any(String) as string }) as object
    expect(await removal('weld_no')).toMatchObject({
      isAllowed: false,
      places: expect.arrayContaining([
        { kind: 'required', labels: [label, label] },
        { kind: 'identity', labels: [label] },
      ]) as [],
    })
    expect(await removal('iso')).toMatchObject({
      places: expect.arrayContaining([{ kind: 'link', labels: [label, label] }]) as [],
    })
    const { views } = (await latest(still)) as { views: Record<string, { label: object }> }
    // by hand: the first cells of a new weld ask for it, and the card of an isometric shows it under the number
    expect(await removal('area', 'iso_grid')).toEqual({
      ...{ isAllowed: false },
      places: [
        { kind: 'screen', labels: [views[LOG]?.label], part: 'new_row' },
        { kind: 'screen', labels: [views['isometric_detail']?.label] },
      ],
    })
    // the only field of a part of the window in which a rule is added
    expect(await removal('note', RULES)).toMatchObject({
      places: [{ kind: 'screen', labels: [views['ndt_rule_form']?.label, label], part: 'section' }],
    })
  })
})

describe('the list of what was taken away', () => {
  it('counts by hand: null, [], 0, false, an empty text, the bin, another type, another project', async () => {
    const [place, elsewhere] = [await readyPlace(app), await readyPlace(app)]
    const own = designer(app, place, place)
    const text = (await own.add({ ...PAINT, label: 'A text' })).field
    const number = (await own.add({ ...PAINT, label: 'A number', type: 'number' })).field
    const flag = (await own.add({ ...PAINT, label: 'A flag', type: 'boolean' })).field
    const add = (
      { projectId, user }: Place,
      type: string,
      data: object,
      more = 'null, null',
    ): Promise<void> =>
      asOwner(harness().db, [
        [
          `insert into record (id, account_id, project_id, type, key, data, definition_version_id,
                               created_by, updated_by, deleted_at, deleted_by)
           select gen_random_uuid(), account_id, id, $2, gen_random_uuid()::text, $3,
                  current_definition_id, $4, $4, ${more} from project where id = $1`,
          [projectId, type, data, user.id],
        ],
      ])
    for (const data of [
      { [text]: 'x', [number]: 4, [flag]: true },
      { [text]: '', [number]: 0, [flag]: false },
      { [text]: null, [number]: null, [flag]: null },
      { [text]: [], [number]: [] },
      { [text]: ['x'] },
      {},
    ])
      await add(place, 'weld', data)
    await add(place, 'weld', { [text]: 'x', [number]: 1, noi_no: 'N' }, 'now(), created_by')
    await add(place, 'isometric', { [text]: 'x', [number]: 1, noi_no: 'N' })
    await add(elsewhere, 'weld', { [text]: 'x', [number]: 1, noi_no: 'N' })
    for (const field of [text, number, flag, 'noi_no']) await own.archive(field)
    // what the program works out is not counted
    await own.archive('weld_count', 'iso_grid')
    const counts = async (view?: string): Promise<unknown> =>
      Object.fromEntries((await listOf(own, view)).map(({ field, filled }) => [field, filled]))
    expect(await counts()).toEqual({ [text]: 3, [number]: 2, [flag]: 2, noi_no: 0 })
    expect(await counts('iso_grid')).toEqual({ weld_count: null })
    expect(dataIn(await own.design('iso_grid'))).toMatchObject({ archived: 1 })
    // it is of the records, not of the table it was taken from
    expect(await counts('fitup_submit_grid')).toEqual(await counts())
  })

  it('says who took it away last and when; the one that went last stands first', async () => {
    const place = await readyPlace(app)
    const { manager } = await crewOf(app, harness().db, place)
    const [own, theirs] = [designer(app, place, place), designer(app, place, manager)]
    // everybody of the tests has one name
    const nameOf = ({ user }: Who): string => `Kişi ${user.id.slice(0, 8)}`
    for (const who of [place, manager])
      await asOwner(harness().db, [
        ['update app_user set display_name = $2 where id = $1', [who.user.id, nameOf(who)]],
      ])

    const first = await own.archive('noi_no')
    const second = await theirs.archive('noi_date')
    const told = async (who: Designer): Promise<unknown> =>
      (await listOf(who)).map(({ field, at, by }) => [field, at, by])
    const list = [
      ['noi_date', second.at, nameOf(manager)],
      ['noi_no', first.at, nameOf(place)],
    ]
    expect(await told(own)).toEqual(list)
    expect(await told(theirs)).toEqual(list)
    expect(dataIn(await own.archived())['baseVersionId']).toBe(second.versionId)

    // the other one brings the first back and that is taken back: it is that which put it away last
    await own.restore('noi_no')
    const again = await theirs.archive('noi_no')
    expect(await told(own)).toEqual([['noi_no', again.at, nameOf(manager)], list[0]])
    const back = await theirs.restore('noi_no')
    const undone = applied(await own.revert(back.id))
    expect(await told(own)).toEqual([['noi_no', undone.at, nameOf(place)], list[0]])
    // that a taking away was taken back puts nothing away
    const third = await own.archive('noi_result')
    await own.revert(third.id)
    expect(await told(own)).toEqual([['noi_no', undone.at, nameOf(place)], list[0]])
  })

  it('of these records alone: a column of the same id that went from others is another one', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    const line = await own.archive('area', 'line_grid')
    const ncr = await own.archive('area', 'ncr_grid')
    expect(await listOf(own, 'line_grid')).toMatchObject([{ field: 'area', at: line.at }])
    expect(await listOf(own, 'ncr_grid')).toMatchObject([{ field: 'area', at: ncr.at }])
    expect(line.at).not.toBe(ncr.at)
  })

  it('and of a name that is in use by now, that it comes back under another one', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    await own.archive('noi_no')
    expect(await listOf(own)).toMatchObject([{ isNameTaken: false }])
    await own.rename('noi_date', 'NOI NO')
    expect(await listOf(own)).toMatchObject([{ field: 'noi_no', isNameTaken: true }])
    const asked = await own.moving('noi_no', { confirmed: false })
    const taken = await own.sendRestore(asked)
    expect(codeIn(taken)).toBe('409 column_name_taken')
    const { views } = (await latest(place)) as { views: Record<string, { label: object }> }
    expect(errorIn(taken).details).toEqual({ takenIn: { kind: 'table', label: views[LOG]?.label } })
    expect(codeIn(await own.sendRestore({ ...asked, label: 'Weld no' }))).toBe(
      '409 column_name_taken',
    )
    const { id } = await own.restore('noi_no', { label: ' Notice no ' })
    const [stored] = await query<{ impact: object }>(
      harness().db,
      'select impact from definition_patch where id = $1',
      [id],
    )
    expect(stored?.impact).toMatchObject({ action: 'restore_column', label: 'Notice no' })
    expect(dataIn(await own.design())).toMatchObject({
      undo: { is: 'restore', label: { tr: 'Notice no', en: 'Notice no' } },
    })
    // back in the archive it has the name it went with
    await own.revert(id)
    expect(await listOf(own)).toMatchObject([{ label: { en: 'NOI no' }, isNameTaken: true }])
  })
})

describe('what is refused', () => {
  const WAYS = ['sendArchive', 'sendRestore'] as const
  /** A field each of them can be asked for, in the project that stays as it is. */
  const GOOD = { sendArchive: 'noi_no', sendRestore: 'noi_result' } as const

  it.each<[string, object, string]>([
    ['no field', { field: undefined }, 'field'],
    ['a field that is no text', { field: 7 }, 'field'],
    ['no agreement and no question', { confirmed: undefined }, 'confirmed'],
    ['anything more', { path: '/roles' }, '?'],
    ['how many were seen', { seen: 'a' }, '?'],
    ['an id that is none', { id: 'x' }, 'id'],
    ['nobody it is asked for', { person: undefined }, 'person'],
    ['a version that is none', { baseVersionId: 'x' }, 'baseVersionId'],
  ])('400: %s', async (_name, over, at) => {
    const own = designer(app, still, still)
    const untouched = await rowsOf(still)
    for (const way of WAYS) {
      const answer = await own[way]({ ...(await own.moving(GOOD[way])), ...over })
      expect(codeIn(answer), way).toBe('400 validation_failed')
      expect(errorIn(answer).details).toEqual({ fields: [{ field: at, rule: 'invalid' }] })
    }
    expect(await rowsOf(still)).toBe(untouched)
  })

  it('400: what is no column of the table, what is not in the archive, a name that is none', async () => {
    const own = designer(app, still, still)
    const asked = async (way: (typeof WAYS)[number], over: object): Promise<unknown> => {
      const answer = await own[way]({ ...(await own.moving(GOOD[way])), ...over })
      expect(codeIn(answer)).toBe('400 validation_failed')
      return errorIn(answer).details?.['fields']
    }
    const none = [{ field: 'field', rule: 'enum' }]
    for (const field of ['iso.revision', 'welders[0]', 'group:ndt', 'vt_report_no', 'constructor'])
      expect(await asked('sendArchive', { field }), field).toEqual(none)
    expect(await asked('sendArchive', { field: 'noi_result' })).toEqual(none)
    for (const field of ['noi_no', 'nothing', 'constructor', '__proto__'])
      expect(await asked('sendRestore', { field }), field).toEqual(none)
    expect(await asked('sendArchive', { label: 'x' })).toEqual([{ field: '?', rule: 'invalid' }])
    for (const [label, rule] of [
      ...([
        ['  ', 'minLength'],
        ['x'.repeat(61), 'maxLength'],
        ['a\u200bb', 'pattern'],
        [null, 'type'],
      ] as const),
    ])
      expect(await asked('sendRestore', { label })).toEqual([{ field: 'label', rule }])
    // the list is asked for as the panel is
    for (const query of ['', '?person=x', `?person=${still.user.id}&more=1`]) {
      const answer = await ask(
        app,
        still,
        still.projectId,
        `/views/${LOG}/archived-columns${query}`,
      )
      expect(codeIn(answer), query).toBe('400 validation_failed')
    }
  })

  it('403 whoever may not change the roles; 404 a table that is none', async () => {
    const own = designer(app, still, still)
    const stranger = { user: (await readyPlace(app)).user }
    for (const way of WAYS) {
      const good = await own.moving(GOOD[way], { confirmed: false })
      for (const [who, code] of [
        ...([
          [crew.manager, '200'],
          [crew.builder, '403 forbidden'],
          [crew.sub, '403 forbidden'],
          [stranger, '404 not_found'],
        ] as const),
      ]) {
        const theirs = designer(app, still, who)
        expect(codeIn(await theirs[way]({ ...good, person: who.user.id })), way).toBe(code)
        expect(codeIn(await theirs.archived())).toBe(code)
      }
      for (const view of ['no_such_grid', 'weld_form', 'ndt_log_grid'])
        expect(codeIn(await own[way](good, view)), view).toBe('404 not_found')
    }
    for (const view of ['no_such_grid', 'weld_form', 'ndt_log_grid'])
      expect(codeIn(await own.archived(view)), view).toBe('404 not_found')
  })

  it('409: a column that the project uses, asked about or agreed to', async () => {
    const own = designer(app, still, still)
    const untouched = await rowsOf(still)
    const page = dataIn(await own.column('size_inch'))['removal'] as { places: unknown }
    for (const confirmed of [false, true]) {
      const answer = await own.sendArchive(await own.moving('size_inch', { confirmed }))
      expect(codeIn(answer)).toBe('409 column_not_removable')
      expect(errorIn(answer).details).toEqual({ places: page.places })
    }
    expect(await rowsOf(still)).toBe(untouched)
  })

  it('409: another definition by now, not the last change, the roles in between, an archived project', async () => {
    const place = await readyPlace(app)
    const { manager } = await crewOf(app, harness().db, place)
    const [own, theirs] = [designer(app, place, place), designer(app, place, manager)]
    const early = await own.moving('noi_no')
    const first = await theirs.archive('noi_date')
    // two people, one after the other: the second is told, asked about or agreed to
    for (const confirmed of [false, true])
      expect(codeIn(await own.sendArchive({ ...early, confirmed }))).toBe('409 definition_changed')
    const old = await own.moving('noi_date')
    await theirs.archive('noi_no')
    for (const confirmed of [false, true])
      expect(codeIn(await own.sendRestore({ ...old, confirmed }))).toBe('409 definition_changed')
    expect(codeIn(await own.revert(first.id))).toBe('409 not_latest')
    const last = await own.restore('noi_no')
    await changed(place.page, place.projectId, {
      ...{ kind: 'rename', role: 'read_only', label: names('Guest') },
    })
    expect(codeIn(await own.revert(last.id))).toBe('409 not_latest')
    const [archive, restore] = [await own.moving('noi_no'), await own.moving('noi_date')]
    await asOwner(harness().db, [
      ["update project set status = 'archived' where id = $1", [place.projectId]],
    ])
    expect(codeIn(await own.sendArchive(archive))).toBe('409 project_archived')
    expect(codeIn(await own.sendRestore(restore))).toBe('409 project_archived')
    expect(codeIn(await own.archived())).toBe('409 project_archived')
  })

  it('409: a definition that does not pass the rules of today, and a table that is full', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    await own.archive('noi_no')
    const document = await latest(place)
    const views = document['views'] as Record<string, { columns: string[] }>
    const types = document['record_types'] as Record<string, { fields: object }>
    const grid = views[LOG] ?? { columns: [] }
    const width = (await pathsFor(place, place)).length
    const more = Array.from({ length: 180 - width }, (_v, i) => `filler_${String(i)}`)
    const { weld } = types
    const fillers = Object.fromEntries(more.map((id) => [id, { type: 'text', label: names(id) }]))
    await forceDefinition(harness().db, place, {
      ...document,
      record_types: { ...types, weld: { ...weld, fields: { ...weld?.fields, ...fillers } } },
      views: { ...views, [LOG]: { ...grid, columns: [...grid.columns, ...more] } },
    })
    expect(await pathsFor(place, place)).toHaveLength(180)
    const full = await own.sendRestore(await own.moving('noi_no'))
    expect([codeIn(full), errorIn(full).details]).toEqual(['409 table_full', { limit: 180 }])

    await forceDefinition(harness().db, place, {
      ...document,
      views: { ...views, [LOG]: { ...grid, filters: ['no_such'] } },
    })
    expect(codeIn(await own.sendArchive(await own.moving('noi_date')))).toBe(
      '409 definition_outdated',
    )
    expect(codeIn(await own.sendRestore(await own.moving('noi_no')))).toBe(
      '409 definition_outdated',
    )
  })

  it('409 conflict: the same id for anything else; for the same the first answer', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    const sent = await own.moving('noi_no')
    const first = applied(await own.sendArchive(sent))
    const returning = await own.moving('noi_no', { label: 'Notice no' })
    const back = applied(await own.sendRestore(returning))
    const written = await rowsOf(place)
    for (const confirmed of [true, false]) {
      const again = await own.sendArchive({ ...sent, confirmed })
      expect([again[0], applied(again)]).toEqual([200, first])
      const once = await own.sendRestore({ ...returning, label: 'Notice no ', confirmed })
      expect([once[0], applied(once)]).toEqual([200, back])
    }
    expect(codeIn(await own.sendArchive({ ...sent, field: 'noi_date' }))).toBe('409 conflict')
    expect(codeIn(await own.sendArchive(sent, 'fitup_submit_grid'))).toBe('409 conflict')
    // nor is one kind of change taken for the other
    expect(codeIn(await own.sendRestore(sent))).toBe('409 conflict')
    expect(codeIn(await own.sendArchive({ ...returning, label: undefined }))).toBe('409 conflict')
    expect(codeIn(await own.sendRestore({ ...returning, label: undefined }))).toBe('409 conflict')
    expect(codeIn(await own.sendRestore({ ...returning, label: 'Notice' }))).toBe('409 conflict')
    expect(codeIn(await own.sendName({ ...sent, label: 'Notice no' }))).toBe('409 conflict')
    expect(codeIn(await own.revert(back.id, { id: sent['id'] }))).toBe('409 conflict')
    expect(await rowsOf(place)).toBe(written)
  })

  it('409 person_changed, before the limit of the hour; 429 after it', async () => {
    const limiter = createRateLimiter({ now: () => 0, limit: 2 })
    const small = harness().app({
      packages: catalog,
      logger: log.logger,
      projects: { tableLimiter: limiter },
    }).app
    const own = designer(small, still, still)
    const person = crew.manager.user.id
    for (const way of WAYS) {
      const sent = await own.moving(GOOD[way], { confirmed: false })
      expect(codeIn(await own[way]({ ...sent, person })), way).toBe('409 person_changed')
      expect(codeIn(await own[way](sent)), way).toBe('200')
    }
    expect(codeIn(await own.archived(LOG, person))).toBe('409 person_changed')
    for (const way of WAYS)
      expect(codeIn(await own[way](await own.moving(GOOD[way]))), way).toBe('429 rate_limited')
    // the list is not counted
    expect(codeIn(await own.archived())).toBe('200')
  })

  it('429: the fifty of a day are shared; taking back is always possible', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    const { id } = await own.archive('noi_no')
    await asOwner(harness().db, [
      [
        `insert into definition_patch (id, account_id, project_id, base_version_id, result_version_id,
                                       patch, status, decided_by, decided_at, created_by, about_table,
                                       impact)
         select gen_random_uuid(), account_id, project_id, base_version_id, result_version_id, patch,
                status, decided_by, now(), created_by, true, impact
           from definition_patch, generate_series(1, $2) where id = $1`,
        [id, CHANGE_LIMIT - 1],
      ],
    ])
    for (const [way, field] of [
      ...([
        ['sendArchive', 'noi_date'],
        ['sendRestore', 'noi_no'],
      ] as const),
    ])
      expect(codeIn(await own[way](await own.moving(field, { confirmed: false })))).toBe(
        '429 table_change_limit_reached',
      )
    expect(codeIn(await own.revert(id))).toBe('201')
  })

  it('two clicks of one person give one change; one more than three at once is refused', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    const sent = await own.moving('noi_no')
    const late: Promise<Answer>[] = []
    const answers = await whileWaiting(
      harness().db,
      place.projectId,
      () => [own.sendArchive(sent)],
      async () => {
        late.push(own.sendArchive(sent), own.sendArchive(sent))
        // Answered after the two have come in.
        await own.design()
        // The list counts the records: it is one of the three.
        await expect.poll(async () => codeIn(await own.archived())).toBe('503 service_busy')
      },
    )
    const all = [...answers, ...(await Promise.all(late))]
    expect(all.map(codeIn).toSorted()).toEqual(['200', '200', '201'])
    expect(await documentsOf(harness().db, place.projectId)).toHaveLength(2)
  })

  it('two people at the same moment: one column goes, the other is told of it', async () => {
    const place = await readyPlace(app)
    const { manager } = await crewOf(app, harness().db, place)
    const [own, theirs] = [designer(app, place, place), designer(app, place, manager)]
    const [mine, other] = [await own.moving('noi_no'), await theirs.moving('noi_date')]
    const late: Promise<Answer>[] = []
    const first = await whileWaiting(
      harness().db,
      place.projectId,
      () => [own.sendArchive(mine)],
      () => {
        late.push(theirs.sendArchive(other))
        return Promise.resolve()
      },
    )
    const answers = [...first, ...(await Promise.all(late))]
    expect(answers.map(codeIn).toSorted()).toEqual(['201', '409 definition_changed'])
    expect(await listOf(own)).toHaveLength(1)
  })

  it('503 when the lock does not come; the same request goes through later', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    const kysely = createKysely(harness().extraPool({ statementTimeoutMs: 1000 }))
    const hasty = harness().app({
      packages: catalog,
      logger: log.logger,
      projects: { runScope: (request, fn) => runInProjectScope(kysely, request, fn) },
    }).app
    const sent = await own.moving('noi_no')
    const busy = await withClient(harness().db.owner, async (client) => {
      await client.query('begin')
      await client.query('select 1 from project where id = $1 for update', [place.projectId])
      const answer = await designer(hasty, place, place).sendArchive(sent)
      await client.query('rollback')
      return answer
    })
    expect(codeIn(busy)).toBe('503 service_busy')
    expect(codeIn(await own.sendArchive(sent))).toBe('201')
  })
})

it('the log says who changed which column and what keeps one, never what it is called or how many have it', () => {
  const text = log.text()
  for (const word of ['archive_column', 'restore_column', 'noi_no', 'column kept', 'metrics.'])
    expect(text).toContain(word)
  expect(text).not.toMatch(/NOI (?:no|date)|Notice|A text|filled/i)
  expect(text).not.toContain('table change broken')
  expect(text).not.toContain('column rejected')
})

// Another name for a column, over HTTP on a real database and the repository's own packages (decision
// 0031, "6b-2'nin tarifi", Adım 2; K19, K28 to K30): what stays as it was, how many records have the
// column, the same request again, every refusal. What the database itself promises is in
// db/tests/table-labels.test.ts, what a company outside is told in outside.db.test.ts.
import { randomUUID } from 'node:crypto'
import { createKysely, runInProjectScope } from '@qualitek/db/query'
import { withClient } from '@qualitek/db/testing'
import { jsonEqual, type JsonObject } from '@qualitek/definition'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { tokenHashFromCookie } from '../../auth/session-token.ts'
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
} from '../../test-support/table-projects.ts'
import { whileWaiting } from '../../test-support/waiting.ts'
import { CHANGE_LIMIT } from '../roles/change-sql.ts'
import { filledCounts } from '@qualitek/engine'

let h: DbHarness | undefined
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}
const log = captureLogger()
const catalog = packagesDeps(loadCatalog())
let app: Hono
/** One project the refusals are asked of; nothing in it is changed. */
let still: Place
let crew: Crew

beforeAll(async () => {
  h = await createDbHarness()
  app = h.app({ packages: catalog, logger: log.logger }).app
  still = await readyPlace(app)
  crew = await crewOf(app, h.db, still)
})
afterAll(async () => {
  await h?.close()
})

const tokenHashOf = ({ token }: { readonly token: string }): Buffer => {
  const hash = tokenHashFromCookie(token)
  if (hash === null) throw new Error('no token')
  return hash
}
const both = (name: string): object => ({ tr: name, en: name })
const rowsOf = ({ projectId }: Place): Promise<string> => writtenRows(harness().db, projectId)
const applied = (answer: Answer): Change => (dataIn(answer) as { change: Change }).change
const latest = async ({ projectId }: Place): Promise<JsonObject> =>
  (await documentsOf(harness().db, projectId)).at(-1) ?? {}
interface Listed {
  readonly field: string | null
  readonly place: string
  readonly label: object
}
const columnAt = (panel: Readonly<Record<string, unknown>>, place: string): Listed | undefined =>
  (panel['columns'] as readonly Listed[]).find((one) => one.place === place)
const fieldsIn = ([, body]: Answer): unknown =>
  (body['error'] as { details?: { fields?: unknown } }).details?.fields

describe('a column is given another name', () => {
  it('asked about first, then done, then taken back: the definition is the one of before', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    const untouched = await rowsOf(place)
    const before = columnAt(dataIn(await own.design()), 'noi_no')
    expect(before).toMatchObject({ field: 'noi_no' })

    const sent = await own.renaming('noi_no', '  Notice no ', { confirmed: false })
    const asked = await own.sendName(sent)
    expect(asked[0]).toBe(200)
    expect(dataIn(asked)).toEqual({
      result: 'effect',
      effect: {
        ...{ kind: 'rename', label: both('Notice no'), was: before?.label, endsInstallUndo: true },
        tables: expect.arrayContaining([
          ((await latest(place)) as { views: Record<string, { label: object }> }).views[LOG]?.label,
        ]) as object,
      },
    })
    expect(await rowsOf(place)).toBe(untouched)

    const answer = await own.sendName({ ...sent, confirmed: true })
    expect(answer[0]).toBe(201)
    const change = applied(answer)
    expect(change).toEqual({
      ...{ id: sent['id'], field: 'noi_no' },
      versionId: expect.any(String) as string,
      at: expect.stringMatching(/Z$/) as string,
    })
    const stored = await query(
      harness().db,
      `select p.about_table, p.status, p.impact, v.source, o.kind
         from definition_patch p join definition_version v on v.id = p.result_version_id
         join operation o on o.source_ref = 'definition_patch:' || p.id where p.id = $1`,
      [change.id],
    )
    expect(stored).toEqual([
      {
        ...{ about_table: true, status: 'applied', source: 'screen', kind: 'definition_change' },
        impact: {
          ...{ action: 'rename_column', view: LOG, type: 'weld', field: 'noi_no' },
          ...{ label: 'Notice no', was: before?.label },
        },
      },
    ])
    const panel = dataIn(await own.design())
    expect(panel).toMatchObject({
      baseVersionId: change.versionId,
      undo: {
        ...{ patchId: change.id, is: 'rename', label: both('Notice no'), was: before?.label },
        ...{ at: change.at, isUsed: false },
      },
    })
    expect(columnAt(panel, 'noi_no')?.label).toEqual(both('Notice no'))
    // the panel of another table has nothing to take back
    expect(dataIn(await own.design('iso_grid'))['undo']).toBeNull()

    const back = await own.revert(change.id)
    expect([back[0], applied(back).field]).toEqual([201, 'noi_no'])
    const documents = await documentsOf(harness().db, place.projectId)
    expect(documents).toHaveLength(3)
    expect(jsonEqual(documents[0] ?? null, documents[2] ?? null)).toBe(true)
    expect(dataIn(await own.design())['undo']).toBeNull()
  })

  it('and what was written, the filter and the history stay; so do they when it is taken back', async () => {
    const place = await readyPlace(app)
    const { builder, us } = await crewOf(app, harness().db, place)
    const own = designer(app, place, place)
    const { field, id: adding } = await own.add()
    const write = writer(app, place, builder)
    const weld = await newWeld(write, us, { [field]: 'red', noi_no: 'N-1' })
    const [other] = [await newWeld(write, us)]
    dataIn(await write.update('weld', weld, 1, { [field]: 'blue' }))
    const read = async (): Promise<readonly unknown[]> => {
      const asked = (body: object): Promise<Answer> =>
        ask(app, builder, place.projectId, '/records/weld/query', { view: LOG, ...body })
      const rows = async (body: object): Promise<unknown> => dataIn(await asked(body))['rows']
      const history = dataIn(
        await ask(app, builder, place.projectId, `/records/weld/${weld}/history`),
      )
      return [
        await rows({ columns: [field, 'noi_no'], filter: { field, is: 'blue' } }),
        await rows({ columns: [field], filter: { field: 'noi_no', is: 'N-1' } }),
        await rows({ columns: [field], sort: [{ field, desc: true }] }),
        JSON.parse(JSON.stringify(history).replaceAll(/Coating|Notice/g, 'NAME')) as unknown,
      ]
    }
    const named = (answer: readonly unknown[]): unknown =>
      JSON.parse(
        JSON.stringify(answer)
          .replaceAll(/Paint/g, 'NAME')
          // the definition is another one, and that is all the page is told by it
          .replaceAll(/"stamp":"[0-9a-f]+"/g, '"stamp":""'),
      )
    const before = await read()
    expect(JSON.stringify(before[0])).toContain(weld)
    expect(JSON.stringify(before[0])).not.toContain(other)

    const first = await own.rename(field, 'Coating')
    expect(named(await read())).toEqual(named(before))
    const seen = dataIn(await ask(app, builder, place.projectId, `/views/${LOG}`)) as {
      columns: readonly { path: string; label: object }[]
    }
    expect(seen.columns.find(({ path }) => path === field)?.label).toEqual(both('Coating'))
    const told = JSON.stringify(
      await ask(app, builder, place.projectId, `/records/weld/${weld}/history`),
    )
    // what was written under the old name is told under the new one
    expect(told).toContain('Coating')
    expect(told).not.toContain('Paint')

    // the adding is not the last change any more; the name is, and it goes though the column is filled
    expect(codeIn(await own.revert(adding))).toBe('409 not_latest')
    expect(dataIn(await own.design())).toMatchObject({ undo: { is: 'rename', isUsed: false } })
    expect(codeIn(await own.revert(first.id))).toBe('201')
    expect(named(await read())).toEqual(named(before))
    const [record] = await query<{ version: number }>(
      harness().db,
      'select version from record where id = $1',
      [weld],
    )
    expect(record?.version).toBe(2)
  })

  it('and a rule that reads the column, and writes one, does what it did', async () => {
    const place = await readyPlace(app)
    const { manager, us } = await crewOf(app, harness().db, place)
    const own = designer(app, place, place)
    const write = writer(app, place, manager)
    await write.create('ndt_rule', {
      ...{ weld_types: ['bw'], size_min: 2, vt_rate: 50, rates: { rt: { percent: 10 } } },
    })
    const values = async (): Promise<unknown> => {
      const id = await newWeld(write, us, { size_inch: 3 })
      const read = dataIn(await ask(app, manager, place.projectId, `/records/weld/${id}`))
      return { ...(read['values'] as object), iso: null, created_at: null, updated_at: null }
    }
    const before = await values()
    expect(before).toMatchObject({ vt_rate: 50 })
    await own.rename('size_inch', 'Diameter in inches')
    await own.rename('weld_type', 'Kind of weld')
    await own.rename('vt_rate', 'Visual', RULES)
    expect(await values()).toEqual(before)
  })

  it('a part of the number, and a column of the rules', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    const { field } = await own.rename('weld_no', 'Joint')
    expect(field).toBe('weld_no')
    expect(columnAt(dataIn(await own.design()), 'weld_no')).toMatchObject({
      ...{ label: both('Joint'), isKey: true },
    })
    await own.rename('vt_rate', 'Visual', RULES)
    // its own name written otherwise, and after an undoing the same name once more
    const again = await own.rename('weld_no', 'JOINT')
    expect(codeIn(await own.revert(again.id))).toBe('201')
    await own.rename('weld_no', 'JOINT')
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
    const asked = { person, baseVersionId, field: 'noi_no' }
    expect(good(await page.column(projectId, LOG, asked))).toMatchObject({
      type: 'text',
      filled: 0,
    })
    const sent = { ...asked, id: randomUUID(), label: 'Notice no' }
    const effect = good(await page.renameColumn(projectId, LOG, { ...sent, confirmed: false }))
    expect(effect).toMatchObject({ result: 'effect', effect: { label: both('Notice no') } })
    const done = good(await page.renameColumn(projectId, LOG, { ...sent, confirmed: true }))
    expect(done).toMatchObject({ result: 'applied', change: { id: sent.id } })
    const { undo, columns } = good(await page.design(projectId, LOG, person))
    expect(undo).toMatchObject({ is: 'rename', patchId: sent.id, was: { tr: 'NOI no' } })
    expect(columns.find(({ place: at }) => at === 'iso.revision')?.of).toBeDefined()
    const back = { id: randomUUID(), person, patchId: sent.id }
    expect(good(await page.revertColumn(projectId, LOG, back))).toMatchObject({ field: 'noi_no' })
  })

  it('the panel says of each column whether it has a name of its own here', async () => {
    const own = designer(app, still, still)
    const panel = dataIn(await own.design())
    expect(columnAt(panel, 'weld_no')).toMatchObject({ field: 'weld_no', isKey: true })
    expect(columnAt(panel, 'iso.revision')).toMatchObject({ field: null, of: { en: 'Isometrics' } })
    expect(columnAt(panel, 'group:ndt')).toMatchObject({ field: null, why: 'heading' })
    expect(columnAt(panel, 'welders[0]')).toMatchObject({ field: null, why: 'repeated' })
    for (const place of ['group:ndt', 'welders[0]', 'inspection_state'])
      expect(columnAt(panel, place)).not.toHaveProperty('of')
    expect(panel).not.toHaveProperty('archived')
    const [, body] = await own.column('noi_no')
    expect(body['data']).not.toHaveProperty('removal')
  })
})

describe('how many records have the column', () => {
  it('counted by hand: null, [], 0, false, an empty text, the bin, another type, another project', async () => {
    const [place, elsewhere] = [await readyPlace(app), await readyPlace(app)]
    const own = designer(app, place, place)
    const fields = {
      text: (await own.add({ ...PAINT, label: 'A text' })).field,
      number: (await own.add({ ...PAINT, label: 'A number', type: 'number' })).field,
      flag: (await own.add({ ...PAINT, label: 'A flag', type: 'boolean' })).field,
    }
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
    const { text, number, flag } = fields
    for (const data of [
      { [text]: 'x', [number]: 4, [flag]: true },
      { [text]: '', [number]: 0, [flag]: false },
      { [text]: null, [number]: null, [flag]: null },
      { [text]: [], [number]: [] },
      { [text]: ['x'] },
      {},
    ])
      await add(place, 'weld', data)
    await add(place, 'weld', { [text]: 'x', [number]: 1 }, 'now(), created_by')
    await add(place, 'isometric', { [text]: 'x', [number]: 1 })
    await add(elsewhere, 'weld', { [text]: 'x', [number]: 1 })
    const filled = async (field: string): Promise<unknown> =>
      dataIn(await own.column(field))['filled']
    expect([await filled(text), await filled(number), await filled(flag)]).toEqual([3, 2, 2])
    expect(await filled('noi_no')).toBe(0)

    // several at once, and one whose name is longer than a name in SQL may be
    const long = `a${'b'.repeat(63)}`
    await add(place, 'weld', { [long]: 'x', [text]: 'y' })
    const kysely = createKysely(harness().pool)
    const count = (all: readonly (readonly [string, string])[]): Promise<unknown> =>
      runInProjectScope(
        kysely,
        {
          ...{ tokenHash: tokenHashOf(place.user), userId: place.user.id },
          ...{ projectId: place.projectId, mode: 'read' },
        },
        (tx) => {
          const fields = all.map(([field, type]) => ({ field, type }))
          return filledCounts(tx, place.projectId, 'weld', fields)
        },
      )
    const asked = [
      [number, 'number'],
      ['x', 'computed'],
      [text, 'text'],
    ] as const
    expect(await count(asked)).toMatchObject({ value: [2, null, 4] })
    expect(await count([...asked, [long, 'text']])).toMatchObject({ value: [2, null, 4, 1] })
    expect(await count([['x', 'rollup']])).toMatchObject({ value: [null] })
  })

  it('a link counts where it leads somewhere; what the program works out is not counted', async () => {
    const place = await readyPlace(app)
    const { builder, us } = await crewOf(app, harness().db, place)
    const own = designer(app, place, place)
    const write = writer(app, place, builder)
    const [, second] = [await newWeld(write, us), await newWeld(write, us)]
    expect(dataIn(await own.column('iso'))).toMatchObject({ type: 'link', filled: 2 })
    await asOwner(harness().db, [
      ['update record set deleted_at = now(), deleted_by = created_by where id = $1', [second]],
    ])
    expect(dataIn(await own.column('iso'))).toMatchObject({ filled: 1 })

    // two links of one record, one of a record of another type by the same name, one that was removed
    const [third, fourth] = [await newWeld(write, us), await newWeld(write, us)]
    await asOwner(harness().db, [
      [
        `insert into record_link (account_id, project_id, from_id, field, to_id, position, created_by)
         select account_id, project_id, from_id, field, to_id, 1, created_by from record_link
          where from_id = $1 and field = 'iso'`,
        [third],
      ],
      [
        `insert into record_link (account_id, project_id, from_id, field, to_id, created_by)
         select account_id, project_id, to_id, field, to_id, created_by from record_link
          where from_id = $1 and field = 'iso' limit 1`,
        [third],
      ],
      [
        `update record_link set deleted_at = now(), deleted_by = created_by
          where from_id = $1 and field = 'iso'`,
        [fourth],
      ],
    ])
    // by hand: the first weld and the third
    expect(dataIn(await own.column('iso'))).toMatchObject({ filled: 2 })
  })

  it('is said with what the column is and who sees it, whoever of the two asks', async () => {
    const place = await readyPlace(app)
    const { manager } = await crewOf(app, harness().db, place)
    const { field } = await designer(app, place, place).add({
      ...{ ...PAINT, type: 'number', unit: 'mm' },
    })
    for (const who of [place, manager]) {
      const page = dataIn(await designer(app, place, who).column(field))
      expect(page).toMatchObject({
        ...{ field, label: both('Paint'), type: 'number', unit: 'mm', isCustom: true, filled: 0 },
      })
      expect(
        (page['sees'] as readonly { role: string }[]).map(({ role }) => role).toSorted(),
      ).toEqual([
        ...['construction_engineer', 'project_manager', 'qc_engineer', 'qc_inspector'],
        'welding_engineer',
      ])
    }
    const plain = dataIn(await designer(app, place, place).column('noi_no'))
    expect(plain).toMatchObject({ type: 'text', isCustom: false })
    expect(plain).not.toHaveProperty('unit')
  })
})

describe('what is refused', () => {
  it.each<[string, object, string, string?]>([
    ['no name', { label: '  ' }, 'label', 'minLength'],
    ['a name of 61 letters', { label: 'x'.repeat(61) }, 'label', 'maxLength'],
    ['a name nobody can see', { label: 'a\u200bb' }, 'label', 'pattern'],
    ['a name in two languages', { label: { tr: 'x', en: 'y' } }, 'label', 'type'],
    ['no name at all', { label: undefined }, 'label', 'type'],
    ['the name it has', { label: 'Weld no', field: 'weld_no' }, 'label', 'same'],
    ['a column past a link', { field: 'iso.revision' }, 'field', 'enum'],
    ['a place of a link', { field: 'welders[0]' }, 'field', 'enum'],
    ['a group', { field: 'group:ndt' }, 'field', 'enum'],
    ['a field that is no column', { field: 'vt_report_no' }, 'field', 'enum'],
    ['a field that is none', { field: 'constructor' }, 'field', 'enum'],
    ['no field', { field: undefined }, 'field'],
    ['no agreement and no question', { confirmed: undefined }, 'confirmed'],
    ['anything more', { path: '/roles' }, '?'],
    ['an id that is none', { id: 'x' }, 'id'],
    ['nobody it is asked for', { person: undefined }, 'person'],
    ['a version that is none', { baseVersionId: 'x' }, 'baseVersionId'],
  ])('400: %s', async (_name, over, at, rule = 'invalid') => {
    const own = designer(app, still, still)
    const untouched = await rowsOf(still)
    // The packages may call it otherwise in one of the languages: that the name is no other is asked of both.
    if (rule === 'same') {
      const place = await readyPlace(app)
      const there = designer(app, place, place)
      await there.rename('weld_no', 'Weld no.')
      const answer = await there.sendName(await there.renaming('weld_no', 'Weld no.'))
      expect([codeIn(answer), fieldsIn(answer)]).toEqual([
        '400 validation_failed',
        [{ field: at, rule }],
      ])
      return
    }
    const answer = await own.sendName({ ...(await own.renaming('noi_no', 'Notice no')), ...over })
    expect(codeIn(answer)).toBe('400 validation_failed')
    expect(fieldsIn(answer)).toEqual([{ field: at, rule }])
    expect(await rowsOf(still)).toBe(untouched)
  })

  it('400 and 409: the page of a column that is none, of another definition, asked for wrongly', async () => {
    const own = designer(app, still, still)
    for (const [over, at] of [
      [{ person: undefined }, 'person'],
      [{ person: 'x' }, 'person'],
      [{ baseVersionId: undefined }, 'baseVersionId'],
      [{ baseVersionId: 'x' }, 'baseVersionId'],
      [{ more: '1' }, '?'],
    ] as const) {
      const answer = await own.column('noi_no', over)
      expect([codeIn(answer), fieldsIn(answer)]).toEqual([
        '400 validation_failed',
        [{ field: at, rule: 'invalid' }],
      ])
    }
    for (const field of ['iso.revision', 'nothing', 'group:ndt', 'vt_report_no'])
      expect(fieldsIn(await own.column(field)), field).toEqual([{ field: 'field', rule: 'enum' }])
    const old = await own.column('noi_no', { baseVersionId: randomUUID() })
    expect(codeIn(old)).toBe('409 definition_changed')
    const { manager } = crew
    expect(codeIn(await own.column('noi_no', { person: manager.user.id }))).toBe(
      '409 person_changed',
    )
  })

  it('403 whoever may not change the roles; 404 a table that is none', async () => {
    const own = designer(app, still, still)
    const good = await own.renaming('noi_no', 'Notice no', { confirmed: false })
    const { baseVersionId } = good
    for (const [who, code] of [
      [crew.manager, '200'],
      [crew.builder, '403 forbidden'],
      [crew.sub, '403 forbidden'],
      [{ user: (await readyPlace(app)).user }, '404 not_found'],
    ] as const) {
      const theirs = designer(app, still, who)
      const person = who.user.id
      const page = `/views/${LOG}/columns/noi_no?person=${person}&baseVersionId=${String(baseVersionId)}`
      expect(codeIn(await theirs.sendName({ ...good, person }))).toBe(code)
      expect(codeIn(await ask(app, who, still.projectId, page))).toBe(code)
    }
    for (const view of ['no_such_grid', 'weld_form'])
      expect(codeIn(await own.sendName(good, view)), view).toBe('404 not_found')
    const page = `/views/no_such_grid/columns/noi_no?person=${still.user.id}&baseVersionId=${String(baseVersionId)}`
    expect(codeIn(await ask(app, still, still.projectId, page))).toBe('404 not_found')
  })

  it('409: a name that is taken, here or past a link', async () => {
    const own = designer(app, still, still)
    for (const label of ['WELD  no', 'Root, Welder 1', 'Revision'])
      expect(codeIn(await own.sendName(await own.renaming('noi_no', label))), label).toBe(
        '409 column_name_taken',
      )
    // the weld log shows the revision of the isometric, under its name
    const taken = await own.sendName(await own.renaming('revision', 'Weld date'), 'iso_grid')
    expect(codeIn(taken)).toBe('409 column_name_taken')
    const { views } = (await latest(still)) as { views: Record<string, { label: object }> }
    const said = ([, body]: Answer): unknown => (body['error'] as { details: unknown }).details
    const inLog = { takenIn: { kind: 'table', label: views[LOG]?.label } }
    // not in the table they are at, and the answer says in which
    expect(said(taken)).toEqual(inLog)
    expect(said(await own.sendName(await own.renaming('noi_no', 'Weld no')))).toEqual(inLog)
    expect(said(await own.send(await own.body({ ...PAINT, label: 'Weld no' })))).toEqual(inLog)
    const { page, projectId, user } = still
    const asked = await own.renaming('noi_no', 'Weld no')
    const read = await page.renameColumn(projectId, LOG, {
      ...{ id: randomUUID(), person: user.id, baseVersionId: String(asked['baseVersionId']) },
      ...{ field: 'noi_no', label: 'Weld no', confirmed: false },
    })
    expect(read).toMatchObject({ ok: false, error: { code: 'column_name_taken', ...inLog } })
  })

  it('409: another definition by now, not the last change, the roles in between, an archived project', async () => {
    const place = await readyPlace(app)
    const { manager } = await crewOf(app, harness().db, place)
    const own = designer(app, place, place)
    const early = await own.renaming('noi_no', 'Notice no')
    const first = await own.rename('noi_date', 'Notice date')
    expect(codeIn(await own.sendName(early))).toBe('409 definition_changed')
    expect(codeIn(await own.sendName({ ...early, confirmed: false }))).toBe(
      '409 definition_changed',
    )
    // two people, one after the other: the second is told, and asks anew
    const theirs = designer(app, place, manager)
    await theirs.rename('noi_no', 'Notice no')
    expect(codeIn(await own.revert(first.id))).toBe('409 not_latest')
    const last = await own.rename('noi_result', 'Notice result')
    await changed(place.page, place.projectId, {
      ...{ kind: 'rename', role: 'read_only', label: names('Guest') },
    })
    expect(codeIn(await own.revert(last.id))).toBe('409 not_latest')
    const sent = await own.renaming('noi_no', 'Another')
    const { id: done } = await own.rename('noi_no', 'One more')
    await asOwner(harness().db, [
      ["update project set status = 'archived' where id = $1", [place.projectId]],
    ])
    expect(codeIn(await own.sendName(sent))).toBe('409 project_archived')
    expect(codeIn(await own.revert(done))).toBe('409 project_archived')
    const page = `/views/${LOG}/columns/noi_no?person=${place.user.id}&baseVersionId=${String(sent['baseVersionId'])}`
    expect(codeIn(await ask(app, place, place.projectId, page))).toBe('409 project_archived')
  })

  it('409: a definition that does not pass the rules of today', async () => {
    const place = await readyPlace(app)
    const document = await latest(place)
    const views = document['views'] as Record<string, object>
    const old = { ...document, views: { ...views, [LOG]: { ...views[LOG], filters: ['no_such'] } } }
    await forceDefinition(harness().db, place, old)
    const own = designer(app, place, place)
    expect(codeIn(await own.sendName(await own.renaming('noi_no', 'Notice no')))).toBe(
      '409 definition_outdated',
    )
  })

  it('409 conflict: the same id for anything else; for the same the first answer', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    const sent = await own.renaming('noi_no', 'Notice no')
    const first = await own.sendName(sent)
    const written = await rowsOf(place)
    const second = await own.sendName({ ...sent, label: ' Notice no', confirmed: false })
    expect([second[0], applied(second)]).toEqual([200, applied(first)])
    for (const over of [{ label: 'Notice' }, { field: 'noi_date' }])
      expect(codeIn(await own.sendName({ ...sent, ...over }))).toBe('409 conflict')
    expect(codeIn(await own.sendName(sent, 'iso_grid'))).toBe('409 conflict')
    // nor is one kind of change taken for the other
    const adding = await own.body(PAINT, { id: sent['id'] })
    expect(codeIn(await own.send(adding))).toBe('409 conflict')
    expect(codeIn(await own.revert(applied(first).id, { id: sent['id'] }))).toBe('409 conflict')
    expect(await rowsOf(place)).toBe(written)
    const added = await own.add()
    expect(codeIn(await own.sendName({ ...sent, id: added.id }))).toBe('409 conflict')
  })

  it('409 person_changed, before the limit of the hour; 429 after it', async () => {
    const limiter = createRateLimiter({ now: () => 0, limit: 1 })
    const small = harness().app({
      packages: catalog,
      logger: log.logger,
      projects: { tableLimiter: limiter },
    }).app
    const own = designer(small, still, still)
    const sent = await own.renaming('noi_no', 'Notice no', { confirmed: false })
    const other = { ...sent, person: crew.manager.user.id }
    expect(codeIn(await own.sendName(other))).toBe('409 person_changed')
    expect(codeIn(await own.sendName(sent))).toBe('200')
    expect(codeIn(await own.sendName(sent))).toBe('429 rate_limited')
    // the shape is looked at after it, and the page of a column is not counted
    expect(codeIn(await own.sendName({ ...sent, label: 7 }))).toBe('429 rate_limited')
    expect(codeIn(await own.column('noi_no'))).toBe('200')
  })

  it('429: the fifty of a day are shared with the adding; taking back is always possible', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    const { id } = await own.rename('noi_no', 'Notice no')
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
    const sent = await own.renaming('noi_date', 'Notice date', { confirmed: false })
    expect(codeIn(await own.sendName(sent))).toBe('429 table_change_limit_reached')
    expect(codeIn(await own.revert(id))).toBe('201')
  })

  it('two clicks of one person give one change; one more than three at once is refused', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    const sent = await own.renaming('noi_no', 'Notice no')
    const late: Promise<Answer>[] = []
    const answers = await whileWaiting(
      harness().db,
      place.projectId,
      () => [own.sendName(sent)],
      async () => {
        late.push(own.sendName(sent), own.sendName(sent))
        // The page of a column counts the records: it is one of the three.
        await expect.poll(async () => codeIn(await own.column('noi_no'))).toBe('503 service_busy')
      },
    )
    const all = [...answers, ...(await Promise.all(late))]
    expect(all.map(codeIn).toSorted()).toEqual(['200', '200', '201'])
    expect(await documentsOf(harness().db, place.projectId)).toHaveLength(2)
  })

  it('503 when the lock does not come; the same request goes through later', async () => {
    const place = await readyPlace(app)
    const kysely = createKysely(harness().extraPool({ statementTimeoutMs: 1000 }))
    const hasty = harness().app({
      packages: catalog,
      logger: log.logger,
      projects: { runScope: (request, fn) => runInProjectScope(kysely, request, fn) },
    }).app
    const own = designer(app, place, place)
    const sent = await own.renaming('noi_no', 'Notice no')
    const busy = await withClient(harness().db.owner, async (client) => {
      await client.query('begin')
      await client.query('select 1 from project where id = $1 for update', [place.projectId])
      const answer = await designer(hasty, place, place).sendName(sent)
      await client.query('rollback')
      return answer
    })
    expect(codeIn(busy)).toBe('503 service_busy')
    expect(codeIn(await own.sendName(sent))).toBe('201')
  })
})

it('the log says who changed which column, and never what it is called or how many have it', () => {
  const text = log.text()
  expect(text).toContain('rename_column')
  expect(text).toContain('noi_no')
  expect(text).not.toMatch(/Notice|Coating|Paint|filled/)
  expect(text).not.toContain('table change broken')
  expect(text).not.toContain('column rejected')
})

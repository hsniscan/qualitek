// Adding a column to a table for everybody and taking it back, over HTTP on a real database and the
// repository's own packages (decision 0031, K4 and K8 to K15): what is written and what is not, the same
// request again, every refusal, and what happens while somebody else is at work. What the database
// itself promises is in db/tests/table-design.test.ts, what a company outside is told in
// outside.db.test.ts, a project of an earlier version of the packages in
// install/earlier-version.db.test.ts.
import { AsyncLocalStorage } from 'node:async_hooks'
import { randomUUID } from 'node:crypto'
import { createKysely, runInProjectScope } from '@qualitek/db/query'
import { withClient } from '@qualitek/db/testing'
import { jsonEqual, type JsonObject } from '@qualitek/definition'
import type { Hono } from 'hono'
import { COLUMN_UNITS, MAX_COLUMN_LABEL, MAX_DECIMALS } from '@qualitek/engine'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadCatalog } from '../../packages/catalog.ts'
import { packagesDeps } from '../../packages/setup.ts'
import { createDbHarness, type DbHarness } from '../../test-support/db-harness.ts'
import { captureLogger } from '../../test-support/fakes.ts'
import { postRevert } from '../../test-support/installs.ts'
import { newMember, query, type Place } from '../../test-support/people-db.ts'
import { asOwner, registerUser } from '../../test-support/projects.ts'
import { codeOf, names, takenBack, changed, writtenRows } from '../../test-support/role-projects.ts'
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
import { pausingPool, whileWaiting } from '../../test-support/waiting.ts'
import { createChangeSlots, type ChangeSlots } from '../change-slots.ts'
import { CHANGE_LIMIT } from '../roles/change-sql.ts'
import { createRateLimiter } from '../../packages/rate-limit.ts'
import { TABLE_REQUEST_LIMIT, TABLE_REQUESTS_AT_ONCE } from './routes.ts'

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

/** One name for every language of the project. */
const BOTH = { tr: 'Paint', en: 'Paint' }

const rowsOf = ({ projectId }: Place): Promise<string> => writtenRows(harness().db, projectId)
const latest = async ({ projectId }: Place): Promise<JsonObject | undefined> =>
  (await documentsOf(harness().db, projectId)).at(-1)
const applied = (answer: Answer): Change => (dataIn(answer) as { change: Change }).change

describe('a column is asked about, added and taken back', () => {
  it('and what is there afterwards is what was there before', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    const untouched = await rowsOf(place)
    const opened = dataIn(await own.design())
    expect(opened).toMatchObject({ isOutdated: false, undo: null })
    expect(opened['places']).toContainEqual({
      after: 'weld_no',
      label: expect.anything() as object,
    })

    // Asked without an agreement: what it would do, and nothing is written.
    const sent = await own.body(PAINT, { confirmed: false })
    const asked = await own.send(sent)
    expect(asked[0]).toBe(200)
    const { result, effect } = dataIn(asked) as { result: string; effect: Record<string, unknown> }
    expect(result).toBe('effect')
    expect(Object.keys(effect).toSorted()).toEqual(
      [
        ...['table', 'after', 'sees', 'writes', 'hidden', 'outside'],
        ...['isRuleTable', 'endsInstallUndo'],
      ].toSorted(),
    )
    expect(effect).toMatchObject({ isRuleTable: false, endsInstallUndo: true })
    const rolesIn = (list: string): readonly string[] =>
      (effect[list] as readonly { role: string; label: object }[])
        .map(({ role, label }) => {
          expect(label).toHaveProperty('tr')
          return role
        })
        .toSorted()
    // By hand, from the roles of the ready packages: the house sees, everybody else does not, and who
    // does not read the welds at all (commissioning) is not told of.
    const house = [
      ...['construction_engineer', 'project_manager', 'qc_engineer', 'qc_inspector'],
      'welding_engineer',
    ].toSorted()
    expect(rolesIn('sees')).toEqual(house)
    expect(rolesIn('hidden')).toEqual(
      [...['client_qc', 'ndt_contractor', 'read_only', 'subcon_quality', 'third_party']].toSorted(),
    )
    expect(rolesIn('writes')).toEqual(house)
    expect(await rowsOf(place)).toBe(untouched)

    const answer = await own.send({ ...sent, confirmed: true })
    expect(answer[0]).toBe(201)
    const change = applied(answer)
    expect(change).toEqual({
      id: sent['id'],
      versionId: expect.any(String) as string,
      field: expect.stringMatching(/^field_[0-9a-f]{12}$/) as string,
      at: expect.stringMatching(/Z$/) as string,
    })
    const after = await latest(place)
    expect(JSON.stringify(after)).toContain(change.field)
    const stored = await query(
      harness().db,
      `select p.about_table, p.status, p.impact, p.patch::text as patch, v.source, o.kind
         from definition_patch p join definition_version v on v.id = p.result_version_id
         join operation o on o.source_ref = 'definition_patch:' || p.id where p.id = $1`,
      [change.id],
    )
    expect(stored).toEqual([
      {
        ...{ about_table: true, status: 'applied', source: 'screen', kind: 'definition_change' },
        impact: {
          ...{ action: 'add_column', view: LOG, type: 'weld', field: change.field },
          column: PAINT,
        },
        patch: expect.stringContaining(change.field) as string,
      },
    ])

    const panel = dataIn(await own.design())
    expect(panel).toMatchObject({
      baseVersionId: change.versionId,
      undo: { patchId: change.id, label: BOTH, at: change.at, isUsed: false },
    })
    expect(panel['places']).toContainEqual({ after: change.field, label: BOTH })
    // The panel of another table has nothing to take back.
    expect(dataIn(await own.design('iso_grid'))['undo']).toBeNull()

    const undoing = randomUUID()
    const back = await own.revert(change.id, { id: undoing })
    expect(back[0]).toBe(201)
    expect(applied(back)).toMatchObject({ id: undoing, field: change.field })
    const documents = await documentsOf(harness().db, place.projectId)
    expect(documents).toHaveLength(3)
    expect(jsonEqual(documents[0] ?? null, documents[2] ?? null)).toBe(true)
    expect(dataIn(await own.design())).toMatchObject({ undo: null })
    // Asked again the answer is the first one, and nothing more is written.
    const written = await rowsOf(place)
    const again = await own.revert(change.id, { id: undoing })
    expect([again[0], applied(again)]).toEqual([200, applied(back)])
    expect(codeIn(await own.revert(change.id))).toBe('409 not_latest')
    expect(await rowsOf(place)).toBe(written)
  })

  it('and the installation cannot be taken back any more, as the effect said', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    const { id, field } = await own.add()
    expect(codeIn(await own.revert(id))).toBe('201')
    // Under the same name it is another column: nothing that belonged to the first can come back in it.
    const second = await own.add()
    expect(second.field).not.toBe(field)
    expect(codeIn(await own.revert(second.id))).toBe('201')
    const asked = await own.send(await own.body(PAINT, { confirmed: false }))
    expect(dataIn(asked)).toMatchObject({ effect: { endsInstallUndo: false } })
    const [install] = await query<{ id: string }>(
      harness().db,
      'select id from definition_patch where project_id = $1 and base_version_id is null',
      [place.projectId],
    )
    const res = await postRevert(app, place.user, place.projectId, install?.id ?? '')
    expect(res.status).toBe(409)
  })

  it('the same id once more: the first answer; for anything else a conflict', async () => {
    const place = await readyPlace(app)
    const { manager } = await crewOf(app, harness().db, place)
    const own = designer(app, place, place)
    const sent = await own.body()
    const first = await own.send(sent)
    const written = await rowsOf(place)
    // Each try makes another id for the field: what is compared is what was asked for.
    const second = await own.send(sent)
    expect([second[0], applied(second)]).toEqual([200, applied(first)])
    expect(dataIn(await own.send({ ...sent, confirmed: false }))['result']).toBe('applied')
    const spaced = { ...PAINT, label: '  Paint ' }
    expect(codeIn(await own.send({ ...sent, column: spaced }))).toBe('200')

    const other = { ...PAINT, label: 'Primer' }
    expect(codeIn(await own.send({ ...sent, column: other }))).toBe('409 conflict')
    expect(codeIn(await own.send(sent, 'iso_grid'))).toBe('409 conflict')
    expect(
      codeIn(await designer(app, place, manager).send({ ...sent, person: manager.user.id })),
    ).toBe('409 conflict')
    // Nor is an undoing the change it is called after.
    const same = { id: sent['id'] }
    expect(codeIn(await own.revert(applied(first).id, same))).toBe('409 conflict')
    // An id somebody used in another project.
    const elsewhere = designer(app, still, still)
    expect(codeIn(await elsewhere.send(await elsewhere.body(PAINT, same)))).toBe('409 conflict')
    expect(await rowsOf(place)).toBe(written)
  })

  it('a table of rules says that they do not look at the column', async () => {
    const own = designer(app, still, still)
    const { places } = dataIn(await own.design(RULES)) as { places: readonly { after: string }[] }
    const column = { ...PAINT, after: places[0]?.after ?? '' }
    const asked = await own.send(await own.body(column, { confirmed: false }), RULES)
    expect(dataIn(asked)).toMatchObject({ effect: { isRuleTable: true } })
  })
})

describe('a column of each type is one like any other', () => {
  it.each<[string, object, unknown, unknown]>([
    ['text', {}, 'kirmizi', 'mavi'],
    ['number', { unit: 'mm', decimals: 1 }, 4.5, 6],
    ['date', { happened: true }, '2026-12-01', '2026-12-02'],
    ['boolean', {}, true, false],
  ])('%s: opened with it, changed, filtered, sorted, in the history', async (type, more, a, b) => {
    const place = await readyPlace(app)
    const { builder, us } = await crewOf(app, harness().db, place)
    const { field } = await designer(app, place, place).add({ ...PAINT, type, ...more })
    const write = writer(app, place, builder)
    const [first, second] = [await newWeld(write, us, { [field]: a }), await newWeld(write, us)]
    const changedTo = async (value: unknown): Promise<Answer> =>
      write.update('weld', second, 1, { [field]: value })
    const done = await changedTo(b)
    expect((dataIn(done) as { record: { values: object } }).record.values).toMatchObject({
      [field]: b,
    })

    const view = dataIn(await ask(app, builder, place.projectId, `/views/${LOG}`)) as {
      columns: readonly { path: string }[]
      filters: readonly unknown[]
    }
    const paths = view.columns.map(({ path }) => path)
    expect(paths.indexOf(field)).toBe(paths.indexOf('weld_no') + 1)
    expect(JSON.stringify(view.filters)).toContain(field)

    const list = async (body: object): Promise<readonly string[]> => {
      const asked = { view: LOG, columns: [field], ...body }
      const page = await ask(app, builder, place.projectId, '/records/weld/query', asked)
      return (dataIn(page) as { rows: readonly { id: string }[] }).rows.map(({ id }) => id)
    }
    const down = await list({ sort: [{ field, desc: true }] })
    expect(await list({ sort: [{ field }] })).toEqual(down.toReversed())
    expect(await list({ filter: { field, is: a } })).toEqual([first])

    const history = dataIn(
      await ask(app, builder, place.projectId, `/records/weld/${second}/history`),
    )
    expect(JSON.stringify(history)).toContain(`"${field}"`)
    expect(JSON.stringify(history)).toContain('Paint')
  })
})

/** The database has its own list of what a column may be: it must take whatever is offered. */
it('every unit and every number of decimals that is offered goes in force', async () => {
  const place = await readyPlace(app)
  const own = designer(app, place, place)
  const settings: readonly object[] = [
    ...COLUMN_UNITS.map((unit) => ({ unit })),
    ...Array.from({ length: MAX_DECIMALS + 1 }, (_v, decimals) => ({ decimals })),
  ]
  for (const [i, more] of settings.entries()) {
    const no = String(i)
    const label = no + '𝛼'.repeat(MAX_COLUMN_LABEL - no.length)
    const sent = await own.body({ ...PAINT, type: 'number', label, ...more })
    expect(codeIn(await own.send(sent)), JSON.stringify(more)).toBe('201')
  }
})

describe('what is refused', () => {
  /** Of a request that is good but for this. */
  const refused = async (column: object, over: object = {}): Promise<Answer> => {
    const own = designer(app, still, still)
    return own.send({ ...(await own.body(column)), ...over })
  }
  const fieldsIn = ([, body]: Answer): unknown =>
    (body['error'] as { details?: { fields?: unknown } }).details?.fields

  it.each<[string, object, object, string]>([
    ['an id for the field', { ...PAINT, id: 'field_0123456789ab' }, {}, '$'],
    ['a field beside the column', PAINT, { field: 'field_0123456789ab' }, '?'],
    ['a part of the definition', { ...PAINT, editable_by: ['read_only'] }, {}, '$'],
    ['a place that is none', { ...PAINT, after: 'nowhere' }, {}, 'after'],
    ['a column of another module', { ...PAINT, after: 'welders[0].name' }, {}, 'after'],
    ['a unit that is not offered', { ...PAINT, type: 'number', unit: 'furlong' }, {}, 'unit'],
    ['a unit for a text', { ...PAINT, unit: 'mm' }, {}, '$'],
    ['a type that is not offered', { ...PAINT, type: 'computed' }, {}, 'type'],
    ['no name', { ...PAINT, label: '   ' }, {}, 'label'],
    ['a name of 61 letters', { ...PAINT, label: 'x'.repeat(61) }, {}, 'label'],
    ['no agreement and no question', PAINT, { confirmed: undefined }, 'confirmed'],
    ['an agreement in words', PAINT, { confirmed: 'true' }, 'confirmed'],
    ['an id that is none', PAINT, { id: 'x' }, 'id'],
    ['nobody it is asked for', PAINT, { person: undefined }, 'person'],
    ['a person that is none', PAINT, { person: 'x' }, 'person'],
    ['a version that is none', PAINT, { baseVersionId: 'x' }, 'baseVersionId'],
  ])('400: %s', async (_name, column, over, at) => {
    const untouched = await rowsOf(still)
    const answer = await refused(column, over)
    expect(codeIn(answer)).toBe('400 validation_failed')
    expect(fieldsIn(answer)).toEqual([{ field: at, rule: expect.any(String) as string }])
    expect(await rowsOf(still)).toBe(untouched)
  })

  it('400: an undoing with anything more', async () => {
    const own = designer(app, still, still)
    const wrong = [{ confirmed: true }, { patchId: 'x' }, { id: 7 }, { person: undefined }]
    for (const over of wrong)
      expect(codeIn(await own.revert(randomUUID(), over))).toBe('400 validation_failed')
  })

  it('400: the panel, asked for nobody, for two people or with anything more', async () => {
    const { id } = still.user
    for (const query of ['', '?person=x', `?person=${id}&person=${id}`, `?person=${id}&x=1`]) {
      const answer = await ask(app, still, still.projectId, `/views/${LOG}/design${query}`)
      expect(codeIn(answer), query).toBe('400 validation_failed')
      expect(JSON.stringify(answer)).not.toContain('"x"')
    }
  })

  /** Both may change the tables: without the question the second would do what the first has asked for. */
  it('409 person_changed: another tab has signed in as somebody else', async () => {
    const place = await readyPlace(app)
    const { manager } = await crewOf(app, harness().db, place)
    const limiter = createRateLimiter({ now: () => 0, limit: 1 })
    const small = harness().app({
      packages: catalog,
      logger: log.logger,
      projects: { tableLimiter: limiter },
    }).app
    const own = designer(app, place, place)
    const { id } = await own.add()
    const sent = await own.body({ ...PAINT, label: 'Primer' })
    const untouched = await rowsOf(place)
    const now = designer(small, place, manager)
    const person = place.user.id
    const asked = async (projectId: string): Promise<readonly Answer[]> => [
      await ask(small, manager, projectId, `/views/${LOG}/design?person=${person}`),
      await ask(small, manager, projectId, `/views/${LOG}/columns`, { ...sent, confirmed: false }),
      await ask(small, manager, projectId, `/views/${LOG}/columns`, sent),
      await now.revert(id, { person }),
    ]
    const answers = await asked(place.projectId)
    expect(answers.map(codeIn)).toEqual(answers.map(() => '409 person_changed'))
    // Nothing of the project is said by it: one that is not there answers the same.
    expect(await asked(randomUUID())).toEqual(answers)
    expect(await rowsOf(place)).toBe(untouched)
    // Nor was any of it counted for the person who is signed in now.
    expect(codeIn(await now.revert(id))).toBe('201')
    expect(codeIn(await now.revert(id))).toBe('429 rate_limited')
  })

  it('403 whoever may not change the roles, 404 whoever is not in the project', async () => {
    const good = await designer(app, still, still).body(PAINT, { confirmed: false })
    const { db } = harness()
    const engineer = await newMember(app, db, still, { roleKeys: ['qc_engineer'] })
    const past = await newMember(app, db, still, { roleKeys: ['project_manager'] })
    await asOwner(db, [
      ['update project_member set active = false where user_id = $1', [past.user.id]],
    ])
    const elsewhere = { user: (await readyPlace(app)).user }
    const stranger = { user: await registerUser(app) }
    for (const [who, code] of [
      [crew.manager, '200'],
      [crew.builder, '403 forbidden'],
      [crew.sub, '403 forbidden'],
      // sees the definition, and that is not enough
      [engineer, '403 forbidden'],
      [past, '404 not_found'],
      [elsewhere, '404 not_found'],
      [stranger, '404 not_found'],
    ] as const) {
      const own = designer(app, still, who)
      expect(codeIn(await own.design())).toBe(code)
      expect(codeIn(await own.send({ ...good, person: who.user.id }))).toBe(code)
      const nothing = code === '200' ? '404 not_found' : code
      expect(codeIn(await own.revert(randomUUID()))).toBe(nothing)
      // Nor is a table that is not there told apart by somebody who may not ask.
      const missing = code === '200' ? '404 not_found' : code
      expect(codeIn(await own.design('no_such_grid'))).toBe(missing)
    }
  })

  it('404: no such table, one that is filled in a window, one that is only read', async () => {
    const own = designer(app, still, still)
    const document = (await latest(still)) as {
      views: Record<string, { type: string; edit?: string }>
    }
    const grids = Object.entries(document.views).filter(([, { type }]) => type === 'grid')
    const closed = grids.flatMap(([id, { edit }]) => (edit === 'inline' ? [] : [id])).slice(0, 2)
    expect(closed).toHaveLength(2)
    for (const view of ['no_such_grid', 'weld_form', ...closed]) {
      expect(codeIn(await own.design(view)), view).toBe('404 not_found')
      const sent = await own.body(PAINT, { confirmed: false })
      expect(codeIn(await own.send(sent, view)), view).toBe('404 not_found')
    }
  })

  it('409: a name that is taken, however it is written', async () => {
    for (const label of ['weld no', ' WELD  NO '])
      expect(codeIn(await refused({ ...PAINT, label })), label).toBe('409 column_name_taken')
  })

  it('409: 180 columns and no more', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    const count = async (): Promise<number> => {
      const view = await ask(app, place, place.projectId, `/views/${LOG}`)
      return (dataIn(view) as { columns: readonly unknown[] }).columns.length
    }
    const now = await count()
    const document = (await latest(place)) as {
      record_types: { weld: { fields: object } }
      views: Record<string, { columns: readonly unknown[] }>
    }
    const more = Array.from({ length: 179 - now }, (_v, i) => `filler_${String(i)}`)
    const { weld } = document.record_types
    const fillers = Object.fromEntries(
      more.map((id) => [id, { type: 'text', label: names(id) }] as const),
    )
    const grid = document.views[LOG]
    const wide = {
      ...document,
      record_types: {
        ...document.record_types,
        weld: { ...weld, fields: { ...weld.fields, ...fillers } },
      },
      views: {
        ...document.views,
        [LOG]: { ...grid, columns: [...(grid?.columns ?? []), ...more] },
      },
    }
    await forceDefinition(harness().db, place, wide as unknown as JsonObject)
    expect(await count()).toBe(179)
    expect(codeIn(await own.send(await own.body()))).toBe('201')
    expect(await count()).toBe(180)
    const [status, body] = await own.send(await own.body({ ...PAINT, label: 'Primer' }))
    expect([status, body['error']]).toMatchObject([
      409,
      { code: 'table_full', details: { limit: 180 } },
    ])
  })

  it('409: an archived project, for the panel too', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    const sent = await own.body()
    const change = applied(await own.send(sent))
    await asOwner(harness().db, [
      ["update project set status = 'archived' where id = $1", [place.projectId]],
    ])
    expect(codeIn(await own.design())).toBe('409 project_archived')
    expect(codeIn(await own.revert(change.id))).toBe('409 project_archived')
    expect(codeIn(await own.send({ ...sent, id: randomUUID() }))).toBe('409 project_archived')
    // What was done is still answered as it was done.
    expect(codeIn(await own.send(sent))).toBe('200')
  })

  it('409: another definition by now, and a change that is not the last one', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    const early = await own.body({ ...PAINT, label: 'Primer' })
    const first = await own.add()
    expect(codeIn(await own.send(early))).toBe('409 definition_changed')
    expect(codeIn(await own.send({ ...early, confirmed: false }))).toBe('409 definition_changed')

    await own.add({ ...PAINT, label: 'Primer' })
    expect(codeIn(await own.revert(first.id))).toBe('409 not_latest')
    expect(codeIn(await own.revert(randomUUID()))).toBe('404 not_found')
    // A change of another table is not in this one.
    const isometrics = 'iso_grid'
    const { places } = dataIn(await own.design(isometrics)) as {
      places: readonly { after: string }[]
    }
    const there = await own.add({ ...PAINT, after: places[0]?.after ?? '' }, isometrics)
    expect(codeIn(await own.revert(there.id))).toBe('404 not_found')
    expect(codeIn(await own.revert(there.id, {}, isometrics))).toBe('201')
  })

  it('a change of the roles and one of a table are not taken for each other', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    const { page, projectId } = place
    const column = await own.add()
    const roles = async (): Promise<unknown> => {
      const answer = await page.projectRoles(projectId)
      if (!answer.ok) throw new Error(answer.error.code)
      return answer.data.lastChange
    }
    expect(await roles()).toBeNull()
    const asRoles = page.revertRoleChange(projectId, {
      ...{ id: randomUUID(), patchId: column.id, confirmed: null },
    })
    expect(await codeOf(asRoles)).toBe('not_latest')

    const renamed = await changed(page, projectId, {
      ...{ kind: 'rename', role: 'read_only', label: names('Guest') },
    })
    expect(codeIn(await own.revert(renamed.id))).toBe('409 not_latest')
    expect(codeIn(await own.revert(column.id))).toBe('409 not_latest')
    expect(dataIn(await own.design())).toMatchObject({ undo: null })
    await takenBack(page, projectId, renamed.id)
    // An undoing is a change as well: what it brought back was written by another one.
    expect(codeIn(await own.revert(column.id))).toBe('409 not_latest')
    // An id of one kind is taken for the other.
    const sent = await own.body(PAINT, { id: renamed.id })
    expect(codeIn(await own.send(sent))).toBe('409 conflict')
  })

  it('429: fifty in a day, counted apart from those of the roles; taking back is always possible', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    const { page, projectId } = place
    const { id, versionId } = await own.add()
    const fill = (aboutTable: boolean, n: number): Promise<void> =>
      asOwner(harness().db, [
        [
          `with made as (
             insert into definition_version (account_id, project_id, version_no, schema_version,
                                             document, source, created_by)
             select $2, $1, n + (select max(version_no) from definition_version where project_id = $1),
                    '1', '{}', 'screen', $3 from generate_series(1, $5) n returning id)
           insert into definition_patch (id, account_id, project_id, base_version_id,
                                         result_version_id, patch, status, decided_by, decided_at,
                                         created_by, about_table)
           select gen_random_uuid(), $2, $1, $4, made.id, '{"ops": []}', 'applied', $3, now(), $3, $6
             from made`,
          [projectId, place.accountId, place.user.id, versionId, n, aboutTable],
        ],
      ])
    const rename = (name: string): Promise<string> =>
      codeOf(
        page.changeRole(projectId, {
          ...{ id: randomUUID(), baseVersionId: versionId, confirmed: null },
          change: { kind: 'rename', role: 'read_only', label: names(name) },
        }),
      )
    await fill(true, CHANGE_LIMIT - 2)
    const sent = await own.body({ ...PAINT, label: 'Primer' }, { confirmed: false })
    expect(codeIn(await own.send(sent))).toBe('200')
    await fill(true, 1)
    const [status, body] = await own.send(sent)
    expect([status, body['error']]).toMatchObject([
      429,
      {
        code: 'table_change_limit_reached',
        details: { retryAfterSeconds: expect.any(Number) as number },
      },
    ])
    expect(await rename('Guest')).toBe('ok')
    expect(codeIn(await own.revert(id))).toBe('201')
  })

  it('429: the changes of the roles do not count for a table', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    for (let i = 0; i < 2; i += 1)
      await changed(place.page, place.projectId, {
        ...{ kind: 'rename', role: 'read_only', label: names(`Guest ${String(i)}`) },
      })
    await asOwner(harness().db, [
      [
        `insert into definition_patch (id, account_id, project_id, base_version_id, result_version_id,
                                       patch, status, decided_by, decided_at, created_by)
         select gen_random_uuid(), account_id, project_id, base_version_id, result_version_id, patch,
                status, decided_by, now(), created_by
           from definition_patch, generate_series(1, $2)
          where project_id = $1 and base_version_id is not null
          limit $2`,
        [place.projectId, CHANGE_LIMIT],
      ],
    ])
    expect(codeIn(await own.send(await own.body()))).toBe('201')
  })

  it('429: sixty requests of a person in an hour, the panel not among them', async () => {
    const limiter = createRateLimiter({ now: () => 0, limit: 2 })
    const small = harness().app({
      packages: catalog,
      logger: log.logger,
      projects: { tableLimiter: limiter },
    }).app
    const own = designer(small, still, still)
    const sent = await own.body(PAINT, { confirmed: false })
    expect(codeIn(await own.send(sent))).toBe('200')
    expect(codeIn(await own.revert(randomUUID()))).toBe('404 not_found')
    expect(codeIn(await own.send(sent))).toBe('429 rate_limited')
    // Before the shape of what was asked is looked at.
    expect(codeIn(await own.send({ ...sent, column: {} }))).toBe('429 rate_limited')
    expect(codeIn(await own.revert(randomUUID()))).toBe('429 rate_limited')
    expect(codeIn(await own.design())).toBe('200')
    const { manager } = crew
    const theirs = { ...sent, person: manager.user.id }
    expect(codeIn(await designer(small, still, manager).send(theirs))).toBe('200')
    expect([TABLE_REQUEST_LIMIT, TABLE_REQUESTS_AT_ONCE]).toEqual([60, 3])
  })
})

describe('a column somebody wrote into', () => {
  const written = async (): Promise<{
    readonly place: Place
    readonly own: ReturnType<typeof designer>
    readonly column: Change
    readonly weld: string
    readonly write: ReturnType<typeof writer>
    readonly crew: Crew
  }> => {
    const place = await readyPlace(app)
    const people = await crewOf(app, harness().db, place)
    const write = writer(app, place, people.builder)
    const weld = await newWeld(write, people.us)
    const own = designer(app, place, place)
    return { place, own, column: await own.add(), weld, write, crew: people }
  }

  it('is not taken back: filled, emptied again, in the bin', async () => {
    const { place, own, column, weld, write } = await written()
    const { field, id } = column
    const isUsed = async (): Promise<unknown> =>
      (dataIn(await own.design())['undo'] as { isUsed: unknown }).isUsed
    expect(await isUsed()).toBe(false)
    // Another cell of the same record is nothing of this column.
    dataIn(await write.update('weld', weld, 1, { size_inch: 3 }))
    expect(await isUsed()).toBe(false)

    dataIn(await write.update('weld', weld, 2, { [field]: 'x' }))
    expect(await isUsed()).toBe(true)
    const untouched = await rowsOf(place)
    expect(codeIn(await own.revert(id))).toBe('409 column_in_use')
    dataIn(await write.update('weld', weld, 3, { [field]: null }))
    expect(codeIn(await own.revert(id))).toBe('409 column_in_use')
    await asOwner(harness().db, [
      [
        `update record set deleted_at = coalesce(deleted_at, now()), deleted_by = created_by
          where id = $1`,
        [weld],
      ],
    ])
    expect(await isUsed()).toBe(true)
    expect(codeIn(await own.revert(id))).toBe('409 column_in_use')
    // Neither a version nor a patch of all this.
    const versionsOf = (rows: string): unknown =>
      (JSON.parse(rows) as readonly unknown[]).slice(0, 2)
    expect(versionsOf(await rowsOf(place))).toEqual(versionsOf(untouched))
  })

  /** A server that does `then` once, when it has read the definition and before it asks for the lock. */
  const pausing = (then: () => Promise<unknown>): Hono => {
    let done = false
    // Another request: it must not find itself inside the scope of this one.
    const apart = AsyncLocalStorage.snapshot()
    const pool = pausingPool(harness().pool, async (text) => {
      if (done || !text.includes('select document from definition_version')) return
      done = true
      await apart(then)
    })
    const kysely = createKysely(pool)
    return harness().app({
      packages: catalog,
      logger: log.logger,
      projects: { runScope: (request, fn) => runInProjectScope(kysely, request, fn) },
    }).app
  }

  it('nor when it was filled while the request was worked out, before the lock', async () => {
    const { place, column, weld, write } = await written()
    let wrote = ''
    const server = pausing(async () => {
      const answer = await write.update('weld', weld, 1, {
        [column.field]: 'x',
      })
      wrote = codeIn(answer)
    })
    const answer = await designer(server, place, place).revert(column.id)
    expect([wrote, codeIn(answer)]).toEqual(['200', '409 column_in_use'])
  })

  it('and goes when nothing was written meanwhile', async () => {
    const { place, column, weld, write } = await written()
    const server = pausing(() => write.update('weld', weld, 1, { size_inch: 3 }))
    expect(codeIn(await designer(server, place, place).revert(column.id))).toBe('201')
  })
})

describe('two people at the same time', () => {
  it('the second one is told that the definition has changed', async () => {
    const place = await readyPlace(app)
    const { manager } = await crewOf(app, harness().db, place)
    const [mine, theirs] = [designer(app, place, place), designer(app, place, manager)]
    const [a, b] = [await mine.body(), await theirs.body({ ...PAINT, label: 'Primer' })]
    const late: Promise<Answer>[] = []
    const answers = await whileWaiting(
      harness().db,
      place.projectId,
      () => [mine.send(a)],
      // Waits in memory: the changes of one project pass one at a time (decision 0018).
      () => Promise.resolve(late.push(theirs.send(b))),
    )
    expect(answers.map(codeIn)).toEqual(['201'])
    expect((await Promise.all(late)).map(codeIn)).toEqual(['409 definition_changed'])
  })

  it('and it is asked under the lock, not only before', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    const sent = await own.body()
    const [answer] = await whileWaiting(
      harness().db,
      place.projectId,
      () => [own.send(sent)],
      (client) =>
        client.query(
          `with v as (
             insert into definition_version (account_id, project_id, version_no, schema_version,
                                             document, source, parent_id, created_by)
             select account_id, project_id, 2, schema_version, document, 'screen', id, created_by
               from definition_version where project_id = $1 returning id)
           update project set current_definition_id = v.id from v where project.id = $1`,
          [place.projectId],
        ),
    )
    expect(answer === undefined ? '' : codeIn(answer)).toBe('409 definition_changed')
    const again = await own.body()
    const [archived] = await whileWaiting(
      harness().db,
      place.projectId,
      () => [own.send(again)],
      (client) =>
        client.query("update project set status = 'archived' where id = $1", [place.projectId]),
    )
    expect(archived === undefined ? '' : codeIn(archived)).toBe('409 project_archived')
  })

  it('503 when the lock does not come; the same request goes through later', async () => {
    const place = await readyPlace(app)
    const kysely = createKysely(harness().extraPool({ statementTimeoutMs: 1000 }))
    const hasty = harness().app({
      packages: catalog,
      logger: log.logger,
      projects: { runScope: (request, fn) => runInProjectScope(kysely, request, fn) },
    }).app
    const sent = await designer(app, place, place).body()
    const busy = await withClient(harness().db.owner, async (client) => {
      await client.query('begin')
      await client.query('select 1 from project where id = $1 for update', [place.projectId])
      const answer = await designer(hasty, place, place).send(sent)
      await client.query('rollback')
      return answer
    })
    expect(codeIn(busy)).toBe('503 service_busy')
    expect(codeIn(await designer(app, place, place).send(sent))).toBe('201')
  })

  it('three requests of one person at once, both routes together; one more is refused', async () => {
    const place = await readyPlace(app)
    const slots = createChangeSlots()
    let entered = 0
    const run: ChangeSlots['run'] = (of, change) => {
      entered += 1
      return slots.run(of, change)
    }
    const counting = harness().app({ packages: catalog, logger: log.logger, changes: { run } }).app
    const own = designer(counting, place, place)
    const sent = await own.body()
    const late: Promise<Answer>[] = []
    const answers = await whileWaiting(
      harness().db,
      place.projectId,
      () => [own.send(sent)],
      async () => {
        late.push(...Array.from({ length: TABLE_REQUESTS_AT_ONCE - 1 }, () => own.send(sent)))
        // Under way by the time they wait for their turn, in memory.
        await expect.poll(() => entered).toBe(TABLE_REQUESTS_AT_ONCE)
        expect(codeIn(await own.send(sent))).toBe('503 service_busy')
        expect(codeIn(await own.revert(sent['id'] as string))).toBe('503 service_busy')
        expect(codeIn(await own.design())).toBe('200')
      },
    )
    const all = [...answers, ...(await Promise.all(late))]
    expect(all.map(codeIn)).toEqual(['201', '200', '200'])
  })

  it('what another server has done by now is answered as done, in a project archived since', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    const sent = await own.body()
    const field = 'field_0123456789ab'
    const impact = { action: 'add_column', view: LOG, type: 'weld', field, column: PAINT }
    const [answer] = await whileWaiting(
      harness().db,
      place.projectId,
      () => [own.send(sent)],
      async (client) => {
        await client.query(
          `with made as (
             insert into definition_version (account_id, project_id, version_no, schema_version,
                                             document, source, parent_id, created_by)
             select account_id, project_id, 2, schema_version, document, 'screen', id, created_by
               from definition_version where id = $2 returning id, account_id)
           insert into definition_patch (id, account_id, project_id, base_version_id, result_version_id,
                                         patch, status, impact, decided_by, decided_at, created_by,
                                         about_table)
           select $3, account_id, $1, $2, id, '{"ops": []}', 'applied', $4, $5, now(), $5, true
             from made`,
          [place.projectId, sent['baseVersionId'], sent['id'], impact, place.user.id],
        )
        await client.query("update project set status = 'archived' where id = $1", [
          place.projectId,
        ])
      },
    )
    if (answer === undefined) throw new Error('no answer')
    expect([answer[0], applied(answer)]).toMatchObject([200, { id: sent['id'], field }])
  })

  it('two clicks of one person give one column and the same answer', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    const sent = await own.body()
    const answers = await Promise.all([own.send(sent), own.send(sent)])
    expect(answers.map(([status]) => status).toSorted()).toEqual([200, 201])
    const [one, two] = answers.map(applied)
    expect(one).toEqual(two)
    expect(await documentsOf(harness().db, place.projectId)).toHaveLength(2)
  })
})

describe('the log', () => {
  it('says who changed which table, and never what a column is called', () => {
    const text = log.text()
    expect(text).toContain('table change')
    expect(text).toContain('table change refused')
    expect(text).not.toMatch(/Paint|Primer/)
    expect(text).not.toContain('table change broken')
    expect(text).not.toContain('column rejected')
  })
})

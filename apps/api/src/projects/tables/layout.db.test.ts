// The order of the columns for everybody and which of them start hidden, over HTTP on a real database and the
// repository's own packages (decision 0031, "6b-6'nın tarifi", Adım 2; K34, K37 to K40 and K42 as far as the definition
// goes). How it is worked out is asked in libs/engine/tests/tables/arrange.test.ts, what the database itself promises in
// db/tests/table-layout.test.ts, what a company outside is told in outside.db.test.ts.
import { randomUUID } from 'node:crypto'
import { jsonEqual, type JsonObject } from '@qualitek/definition'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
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
  readyPlace,
  writer,
  type Answer,
  type Change,
  type Crew,
  type Designer,
  type Layout,
  type Who,
} from '../../test-support/table-projects.ts'
import { whileWaiting } from '../../test-support/waiting.ts'

let h: DbHarness | undefined
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}
const log = captureLogger()
const catalog = packagesDeps(loadCatalog())
let app: Hono
/** One project the refusals are asked of: nothing is changed in it. */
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

const rowsOf = ({ projectId }: Place): Promise<string> => writtenRows(harness().db, projectId)
const applied = (answer: Answer): Omit<Change, 'field'> =>
  (dataIn(answer) as { change: Change }).change
const latest = async ({ projectId }: Place): Promise<JsonObject> =>
  (await documentsOf(harness().db, projectId)).at(-1) ?? {}
const fieldsIn = ([, body]: Answer): unknown =>
  (body['error'] as { details?: { fields?: unknown } }).details?.fields
const layoutOf = async (own: Designer, view?: string): Promise<Layout> =>
  dataIn(await own.design(view))['layout'] as Layout
const orderOf = ({ columns }: Layout): readonly string[] =>
  columns.flatMap(({ path, frozen }) => (frozen === true ? [] : [path]))

interface Seen {
  readonly layout: string | null
  readonly paths: readonly string[]
  readonly hidden: readonly string[]
}
/** The table as one person gets it: its columns, those that start hidden among them. */
async function seenBy(who: Who, { projectId }: Place, view = LOG): Promise<Seen> {
  const { layout, columns } = dataIn(await ask(app, who, projectId, `/views/${view}`)) as {
    layout: string | null
    columns: readonly { path: string; hidden?: true }[]
  }
  const hidden = columns.filter((one) => one.hidden === true)
  return { layout, paths: columns.map(({ path }) => path), hidden: hidden.map(({ path }) => path) }
}
/** The list with one of its names to the right of another; null: first. */
const moved = (list: readonly string[], name: string, after: string | null): readonly string[] => {
  const rest = list.filter((one) => one !== name)
  return rest.toSpliced(after === null ? 0 : rest.indexOf(after) + 1, 0, name)
}
const beside = (list: readonly string[], name: string): string | undefined =>
  list[list.indexOf(name) - 1]

type Views = Readonly<Record<string, Readonly<Record<string, unknown>>>>
const viewsOf = (document: JsonObject): Views => document['views'] as unknown as Views
const withoutLayout = (document: JsonObject): JsonObject => {
  const views = viewsOf(document)
  const grid = Object.entries(views[LOG] ?? {}).filter(([key]) => key !== 'layout')
  return { ...document, views: { ...views, [LOG]: Object.fromEntries(grid) } } as JsonObject
}

describe('a table is arranged for everybody', () => {
  it('K34: asked about first, then done; each finds it so, with the columns they see', async () => {
    const place = await readyPlace(app)
    const { builder, sub } = await crewOf(app, harness().db, place)
    const own = designer(app, place, place)
    const start = await layoutOf(own)
    expect(start.hidden).toEqual([])
    expect(start.columns.map(({ path }) => path)).toEqual(start.ready)
    const of = (path: string): unknown => start.columns.find((one) => one.path === path)
    expect(of('weld_no')).toEqual({
      ...{ path: 'weld_no', label: expect.objectContaining({ en: 'Weld no' }) as object },
      ...{ frozen: true, needed: true },
    })
    expect(of('company')).toMatchObject({ needed: true })
    expect(of('wps')).toEqual({ path: 'wps', label: { tr: 'WPS', en: 'WPS' } })
    expect(of('side_2.heat_no')).toMatchObject({
      top: { id: 'sides.side_2', label: { en: 'Side 2' } },
    })

    const before = { builder: await seenBy(builder, place), sub: await seenBy(sub, place) }
    expect(before.builder).toMatchObject({ layout: null, hidden: [] })
    const untouched = await rowsOf(place)
    const order = moved(moved(orderOf(start), 'wps', 'size_inch'), 'side_2.heat_no', null)
    const sent = await own.arranging({ order, hidden: ['fluid_code'], confirmed: false })
    const asked = await own.sendLayout(sent)
    expect(asked[0]).toBe(200)
    expect(dataIn(asked)).toEqual({
      result: 'effect',
      effect: {
        ...{ kind: 'arrange', table: expect.objectContaining({ en: 'Weld log' }) as object },
        moved: [
          // the whole of what stands under the heading is moved, wherever one of it was put
          expect.objectContaining({ label: expect.objectContaining({ en: 'Side 2' }) as object }),
          {
            ...{ path: 'wps', label: { tr: 'WPS', en: 'WPS' } },
            after: expect.objectContaining({ en: 'Diameter' }) as object,
          },
        ],
        hidden: [{ path: 'fluid_code', label: expect.any(Object) as object }],
        shown: [],
        // it comes with the drawing, and goes on doing so
        filledUnseen: [{ path: 'fluid_code', label: expect.any(Object) as object }],
        endsInstallUndo: true,
      },
    })
    expect(await rowsOf(place)).toBe(untouched)
    expect(await seenBy(builder, place)).toEqual(before.builder)

    const answer = await own.sendLayout({ ...sent, confirmed: true })
    expect(answer[0]).toBe(201)
    const change = applied(answer)
    // of no one column
    expect(Object.keys(change).toSorted()).toEqual(['at', 'id', 'versionId'])
    expect(change.id).toBe(sent['id'])
    const [stored] = await query(
      harness().db,
      `select p.about_table, p.status, p.impact, v.source, o.kind
         from definition_patch p join definition_version v on v.id = p.result_version_id
         join operation o on o.source_ref = 'definition_patch:' || p.id where p.id = $1`,
      [change.id],
    )
    const counts = { moved: 2, hidden: 1, shown: 0 }
    expect(stored).toEqual({
      ...{ about_table: true, status: 'applied', source: 'screen', kind: 'definition_change' },
      impact: {
        ...{ action: 'arrange_columns', view: LOG, type: 'weld', counts },
        asked: { order, hidden: ['fluid_code'] },
      },
    })

    for (const [who, was] of [
      [builder, before.builder],
      [sub, before.sub],
    ] as const) {
      const now = await seenBy(who, place)
      expect(now.layout).toMatch(/^[0-9a-f]{12}$/)
      expect(now.hidden).toEqual(['fluid_code'])
      // the same columns and no other, in the order of everybody
      expect(now.paths.toSorted()).toEqual(was.paths.toSorted())
      expect(beside(now.paths, 'wps')).toBe('size_inch')
      expect(now.paths.indexOf('side_2.heat_no')).toBeLessThan(now.paths.indexOf('company'))
    }

    const panel = dataIn(await own.design())
    expect(panel).toMatchObject({
      baseVersionId: change.versionId,
      layout: { ready: start.ready, hidden: ['fluid_code'] },
    })
    expect(panel['undo']).toEqual({
      ...{ patchId: change.id, is: 'arrange', counts, at: change.at, isUsed: false },
    })
  })

  it('K34: of a hidden column that is closed to them another company hears nothing', async () => {
    const place = await readyPlace(app)
    const { builder, sub } = await crewOf(app, harness().db, place)
    const own = designer(app, place, place)
    const { field } = await own.add()
    const order = moved(orderOf(await layoutOf(own)), field, null)
    await own.arrange({ order, hidden: [field, 'wps'] })
    const [mine, theirs] = [await seenBy(builder, place), await seenBy(sub, place)]
    expect(mine.hidden).toEqual([field, 'wps'])
    expect(theirs).toEqual({
      ...{ layout: mine.layout, hidden: ['wps'] },
      paths: mine.paths.filter((path) => path !== field),
    })
  })

  it('K37: taken back the arrangement of before is there, with its id; as it was made it is a new one', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    const none = await seenBy(place, place)
    const first = await own.arrange({ hidden: ['wps'] })
    const one = await seenBy(place, place)
    const second = await own.arrange({ hidden: ['line'] })
    const two = await seenBy(place, place)
    expect([one.hidden, two.hidden]).toEqual([['wps'], ['line']])
    expect(two.layout).not.toBe(one.layout)

    expect(codeIn(await own.revert(first.id))).toBe('409 not_latest')
    const undone = await own.revert(second.id)
    expect(undone[0]).toBe(201)
    expect(Object.keys(applied(undone)).toSorted()).toEqual(['at', 'id', 'versionId'])
    expect(await seenBy(place, place)).toEqual(one)
    expect(dataIn(await own.design())).toMatchObject({ undo: null })
    const all = await documentsOf(harness().db, place.projectId)
    expect(jsonEqual(all.at(-1) ?? null, all.at(-3) ?? null)).toBe(true)

    // back to how the table was made: that is an arrangement of its own, and none of before counts by it
    const layout = await layoutOf(own)
    const movable = orderOf(layout)
    const order = layout.ready.filter((path) => movable.includes(path))
    await own.arrange({ order, hidden: [] })
    const back = await seenBy(place, place)
    expect([back.paths, back.hidden]).toEqual([none.paths, []])
    expect([null, one.layout, two.layout]).not.toContain(back.layout)
    expect(viewsOf(await latest(place))[LOG]?.['layout']).toEqual({
      ...{ id: back.layout, order: [], hidden: [] },
    })
  })

  it('and the first one taken back leaves a table nobody has arranged', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    const none = await seenBy(place, place)
    const { id } = await own.arrange({ hidden: ['wps'] })
    expect(codeIn(await own.revert(id))).toBe('201')
    expect(await seenBy(place, place)).toEqual(none)
    expect(viewsOf(await latest(place))[LOG]).not.toHaveProperty('layout')
  })

  it('K38: nothing else of the definition is another, no record, no other table', async () => {
    const place = await readyPlace(app)
    const { builder, us } = await crewOf(app, harness().db, place)
    const weld = await newWeld(writer(app, place, builder), us, { size_inch: 3 })
    const own = designer(app, place, place)
    const records = (): Promise<unknown> =>
      query(harness().db, 'select * from record where project_id = $1 order by id', [
        place.projectId,
      ])
    const others = async (): Promise<unknown> => [
      await seenBy(builder, place, 'fitup_submit_grid'),
      await seenBy(builder, place, 'iso_grid'),
      dataIn(await ask(app, builder, place.projectId, `/records/weld/${weld}`)),
    ]
    const [was, wasRecords, wasOthers] = [await latest(place), await records(), await others()]
    const order = moved(orderOf(await layoutOf(own)), 'noi_no', null)
    await own.arrange({ order, hidden: ['wps', 'size_inch'] })
    const now = await latest(place)
    expect(viewsOf(now)[LOG]).toHaveProperty('layout')
    expect(viewsOf(now)[LOG]?.['columns']).toEqual(viewsOf(was)[LOG]?.['columns'])
    expect(withoutLayout(now)).toEqual(was)
    expect(await records()).toEqual(wasRecords)
    const stampless = (all: unknown): unknown =>
      JSON.parse(JSON.stringify(all, (key, value: unknown) => (key === 'stamp' ? null : value)))
    expect(stampless(await others())).toEqual(stampless(wasOthers))
    // what starts hidden is written and read as before
    const values = { size_inch: 4 }
    dataIn(await writer(app, place, builder).update('weld', weld, 1, values))
  })

  it('K40: a column that goes and comes back has its place and starts hidden, also when it was arranged anew', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    const order = moved(moved(orderOf(await layoutOf(own)), 'noi_no', 'line'), 'noi_date', null)
    await own.arrange({ order, hidden: ['noi_no'] })
    await own.archive('noi_no')
    await own.archive('noi_date')
    const gone = await layoutOf(own)
    expect(orderOf(gone)).not.toContain('noi_no')
    expect(gone.hidden).toEqual([])
    expect(JSON.stringify(gone)).not.toMatch(/noi_(?:no|date)/)
    // by somebody who knows nothing of them
    await own.arrange({ order: moved(orderOf(gone), 'wps', 'area'), hidden: ['fluid_code'] })
    await own.restore('noi_date')
    await own.restore('noi_no')
    const back = await layoutOf(own)
    expect(orderOf(back)[0]).toBe('noi_date')
    expect(beside(orderOf(back), 'noi_no')).toBe('line')
    expect(beside(orderOf(back), 'wps')).toBe('area')
    expect(back.hidden.toSorted()).toEqual(['fluid_code', 'noi_no'])
    expect((await seenBy(place, place)).hidden.toSorted()).toEqual(['fluid_code', 'noi_no'])
  })

  it('K40: a column that is added stands beside the one it was put to, where that stands by now', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    await own.arrange({ order: moved(orderOf(await layoutOf(own)), 'wps', 'area') })
    const { field } = await own.add({ label: 'Paint', type: 'text', after: 'wps' })
    expect(beside(orderOf(await layoutOf(own)), field)).toBe('wps')
    const first = await own.add({ label: 'Primer', type: 'text', after: 'weld_no' })
    expect(orderOf(await layoutOf(own))[0]).toBe(first.field)
    // of a column again: the panel names it as before
    expect(dataIn(await own.design())).toMatchObject({
      undo: { is: 'add', label: { en: 'Primer' }, isUsed: false },
    })
  })
})

describe('what is refused', () => {
  it('K39: to hide what a new row needs, what stays at the left, and the last that is seen', async () => {
    const own = designer(app, still, still)
    const untouched = await rowsOf(still)
    const [{ columns }, ready] = [await layoutOf(own), orderOf(await layoutOf(own))]
    const needed = columns.filter((one) => one.needed === true && one.frozen !== true)
    expect(needed.map(({ path }) => path)).toEqual(['company', 'weld_type'])
    // as the page asks, and as somebody sends it by hand without having asked
    for (const confirmed of [false, true]) {
      const refused = async (over: object): Promise<unknown> => {
        const answer = await own.sendLayout(await own.arranging({ ...over, confirmed }))
        expect(codeIn(answer)).toBe('400 validation_failed')
        return fieldsIn(answer)
      }
      for (const { path } of needed)
        expect(await refused({ hidden: ['wps', path] }), path).toEqual([
          { field: 'hidden', rule: 'needed' },
        ])
      for (const path of ['weld_no', 'spool', 'nowhere', 'group:sides', '__proto__'])
        expect(await refused({ hidden: [path] }), path).toEqual([{ field: 'hidden', rule: 'enum' }])
      expect(await refused({ hidden: ['wps', 'wps'] })).toEqual([
        { field: 'hidden', rule: 'uniqueItems' },
      ])
      expect(await refused({ order: ready.slice(1) })).toEqual([
        { field: 'order', rule: 'required' },
      ])
      expect(await refused({ order: ['weld_no', ...ready] })).toEqual([
        { field: 'order', rule: 'enum' },
      ])
      expect(await refused({ order: [...ready, 'wps'] })).toEqual([
        { field: 'order', rule: 'uniqueItems' },
      ])
      expect(await refused({})).toEqual([{ field: '$', rule: 'same' }])
    }
    expect(await rowsOf(still)).toBe(untouched)
  })

  it('K39: the last that is seen, in a table where nothing stays at the left', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    const document = await latest(place)
    const views = viewsOf(document)
    // no row is added under one with a filter of its own, so nothing in it is needed
    const [open, where] = [
      Object.fromEntries(
        Object.entries(views['penalty_grid'] ?? {}).filter(([key]) => key !== 'new_row'),
      ),
      { field: 'source_weld', is_not: null },
    ]
    await forceDefinition(harness().db, place, {
      ...document,
      views: { ...views, penalty_grid: { ...open, where } },
    })
    const all = orderOf(await layoutOf(own, 'penalty_grid'))
    expect(all).toHaveLength(8)
    const hide = async (hidden: readonly string[]): Promise<Answer> =>
      own.sendLayout(await own.arranging({ hidden }, 'penalty_grid'), 'penalty_grid')
    const answer = await hide(all)
    expect([codeIn(answer), fieldsIn(answer)]).toEqual([
      '400 validation_failed',
      [{ field: 'hidden', rule: 'last' }],
    ])
    expect(codeIn(await hide(all.slice(1)))).toBe('201')
  })

  it.each<[string, object, string]>([
    ['no order', { order: undefined }, 'order'],
    ['an order that is a text', { order: 'wps' }, 'order'],
    ['a number in it', { order: [7] }, 'order'],
    ['nothing said of what is hidden', { hidden: null }, 'hidden'],
    ['an object in it', { hidden: [{ path: 'wps' }] }, 'hidden'],
    ['no agreement and no question', { confirmed: undefined }, 'confirmed'],
    ['the id of the arrangement', { layout: '3f9a0c71be24' }, '?'],
    ['a part of the definition', { columns: [] }, '?'],
    ['an id that is none', { id: 'x' }, 'id'],
    ['nobody it is asked for', { person: undefined }, 'person'],
    ['a version that is none', { baseVersionId: 'x' }, 'baseVersionId'],
  ])('400: %s', async (_name, over, at) => {
    const own = designer(app, still, still)
    const untouched = await rowsOf(still)
    const answer = await own.sendLayout(await own.arranging({ hidden: ['wps'], ...over }))
    expect(codeIn(answer)).toBe('400 validation_failed')
    expect(fieldsIn(answer)).toEqual([{ field: at, rule: 'invalid' }])
    expect(await rowsOf(still)).toBe(untouched)
  })

  it('K42: 403 whoever may not change the roles; 404 another project, a table that is none', async () => {
    const elsewhere = await readyPlace(app)
    const own = designer(app, still, still)
    const good = await own.arranging({ hidden: ['wps'] })
    const untouched = [await rowsOf(still), await rowsOf(elsewhere)]
    for (const [who, code] of [
      [crew.builder, '403 forbidden'],
      [crew.sub, '403 forbidden'],
      [{ user: elsewhere.user }, '404 not_found'],
    ] as const)
      for (const confirmed of [false, true]) {
        const sent = { ...good, person: who.user.id, confirmed }
        expect(codeIn(await designer(app, still, who).sendLayout(sent))).toBe(code)
      }
    // the version of one project means nothing in another
    const there = designer(app, elsewhere, elsewhere)
    const sent = { ...good, person: elsewhere.user.id }
    expect(codeIn(await there.sendLayout(sent))).toBe('409 definition_changed')
    for (const view of ['no_such_grid', 'weld_form', 'ndt_log_grid'])
      expect(codeIn(await own.sendLayout(good, view)), view).toBe('404 not_found')
    expect([await rowsOf(still), await rowsOf(elsewhere)]).toEqual(untouched)
    // not vacuous: a manager may
    const { manager } = crew
    const theirs = { ...good, person: manager.user.id, confirmed: false }
    expect(codeIn(await designer(app, still, manager).sendLayout(theirs))).toBe('200')
  })

  it('K42: 409 an archived project, another definition by now, the roles in between', async () => {
    const place = await readyPlace(app)
    const { manager } = await crewOf(app, harness().db, place)
    const [own, theirs] = [designer(app, place, place), designer(app, place, manager)]
    const early = await own.arranging({ hidden: ['wps'] })
    const last = await theirs.arrange({ hidden: ['line'] })
    for (const confirmed of [false, true])
      expect(codeIn(await own.sendLayout({ ...early, confirmed }))).toBe('409 definition_changed')
    await changed(place.page, place.projectId, {
      ...{ kind: 'rename', role: 'read_only', label: names('Guest') },
    })
    expect(codeIn(await own.revert(last.id))).toBe('409 not_latest')
    const sent = await own.arranging({ hidden: ['wps'] })
    await asOwner(harness().db, [
      ["update project set status = 'archived' where id = $1", [place.projectId]],
    ])
    const untouched = await rowsOf(place)
    for (const confirmed of [false, true])
      expect(codeIn(await own.sendLayout({ ...sent, confirmed }))).toBe('409 project_archived')
    expect(await rowsOf(place)).toBe(untouched)
  })

  it('K42: 409 person_changed, before the limit of the hour; 429 after it', async () => {
    const limiter = createRateLimiter({ now: () => 0, limit: 1 })
    const small = harness().app({
      packages: catalog,
      logger: log.logger,
      projects: { tableLimiter: limiter },
    }).app
    const own = designer(small, still, still)
    const sent = await own.arranging({ hidden: ['wps'], confirmed: false })
    const other = { ...sent, person: crew.manager.user.id }
    expect(codeIn(await own.sendLayout(other))).toBe('409 person_changed')
    expect(codeIn(await own.sendLayout(sent))).toBe('200')
    expect(codeIn(await own.sendLayout(sent))).toBe('429 rate_limited')
  })

  it('of two that changed places the summary names the one that was taken hold of; it is not kept', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    const start = orderOf(await layoutOf(own))
    const [one, two] = [start[1] as string, start[2] as string]
    const order = start.with(1, two).with(2, one)
    const movedBy = async (taken: readonly string[]): Promise<readonly unknown[]> => {
      const answer = await own.sendLayout(await own.arranging({ order, taken, confirmed: false }))
      const { moved: all } = dataIn(answer)['effect'] as { moved: readonly { path: string }[] }
      return all.map(({ path }) => path)
    }
    expect(await movedBy([one])).toEqual([one])
    expect(await movedBy([two])).toEqual([two])
    // a name the table has no column for says nothing, not even that it has none
    expect(await movedBy(['no_such_column'])).toEqual(await movedBy([]))
    expect(codeIn(await own.sendLayout(await own.arranging({ order, taken: 'x' })))).toMatch(
      /^400/u,
    )
    // the same request, whatever it says of that
    const sent = await own.arranging({ order, taken: [one] })
    const first = applied(await own.sendLayout(sent))
    expect(applied(await own.sendLayout({ ...sent, taken: [two] }))).toEqual(first)
    expect(JSON.stringify(viewsOf(await latest(place))[LOG]?.['layout'])).not.toContain('taken')
  })

  it('K42: the same request is done once; under its id anything else is a conflict', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    const sent = await own.arranging({ hidden: ['wps', 'line'] })
    const first = applied(await own.sendLayout(sent))
    const written = await rowsOf(place)
    for (const confirmed of [true, false]) {
      const again = await own.sendLayout({ ...sent, confirmed })
      expect([again[0], applied(again)]).toEqual([200, first])
    }
    const order = moved(sent['order'] as string[], 'wps', null)
    for (const other of [{ hidden: ['wps'] }, { hidden: [] }, { order }])
      expect(codeIn(await own.sendLayout({ ...sent, ...other })), JSON.stringify(other)).toBe(
        '409 conflict',
      )
    expect(codeIn(await own.sendLayout(sent, 'iso_grid'))).toBe('409 conflict')
    // nor is one kind of change taken for another
    const { id } = first
    expect(codeIn(await own.sendArchive(await own.moving('noi_no', { id })))).toBe('409 conflict')
    expect(codeIn(await own.revert(id, { id }))).toBe('409 conflict')
    const gone = await own.archive('noi_no')
    const taken = await own.arranging({ hidden: ['wps'], id: gone.id })
    expect(codeIn(await own.sendLayout(taken))).toBe('409 conflict')
    // taken back once, whoever presses twice
    const last = await own.arrange({ hidden: ['wps'] })
    const undo = { id: randomUUID() }
    const answers = [await own.revert(last.id, undo), await own.revert(last.id, undo)]
    expect(answers.map(codeIn)).toEqual(['201', '200'])
    expect(applied(answers[1] as Answer)).toEqual(applied(answers[0] as Answer))
    expect(await rowsOf(place)).not.toBe(written)
  })

  it('two clicks at the same moment give one arrangement; of two people the second is told', async () => {
    const place = await readyPlace(app)
    const { manager } = await crewOf(app, harness().db, place)
    const [own, theirs] = [designer(app, place, place), designer(app, place, manager)]
    const sent = await own.arranging({ hidden: ['wps'] })
    const other = await theirs.arranging({ hidden: ['line'] })
    const late: Promise<Answer>[] = []
    const first = await whileWaiting(
      harness().db,
      place.projectId,
      () => [own.sendLayout(sent)],
      () => {
        late.push(own.sendLayout(sent), theirs.sendLayout(other))
        return Promise.resolve()
      },
    )
    const answers = [...first, ...(await Promise.all(late))].map(codeIn)
    expect(answers.toSorted()).toEqual(['200', '201', '409 definition_changed'])
    expect(await documentsOf(harness().db, place.projectId)).toHaveLength(2)
    expect((await seenBy(place, place)).hidden).toEqual(['wps'])
  })
})

it('the log says who arranged which table, never which columns nor what they are called', () => {
  const lines = log
    .text()
    .split('\n')
    .filter((line) => line.includes('arrange_columns'))
  expect(lines.length).toBeGreaterThan(5)
  for (const line of lines) expect(line).not.toMatch(/fluid_code|wps|noi_|Diameter/i)
  expect(log.text()).not.toContain('table change broken')
  expect(log.text()).not.toContain('column rejected')
})

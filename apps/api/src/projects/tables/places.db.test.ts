// The places of a link, changed from any of their columns, over HTTP on a real database and the repository's own packages
// (decision 0031, "6b-5'in tarifi", Parça B; K73, K74, K76, K77, K80, K85, K86): what the person is told first, what is
// kept, every refusal, and what somebody else writes meanwhile. What the database itself promises is in
// db/tests/table-places.test.ts, what a company outside is told in outside.db.test.ts.
import { AsyncLocalStorage } from 'node:async_hooks'
import { randomUUID } from 'node:crypto'
import { createKysely, runInProjectScope } from '@qualitek/db/query'
import type { JsonObject } from '@qualitek/definition'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadCatalog } from '../../packages/catalog.ts'
import { packagesDeps } from '../../packages/setup.ts'
import { createDbHarness, type DbHarness } from '../../test-support/db-harness.ts'
import { captureLogger } from '../../test-support/fakes.ts'
import { query, type Place } from '../../test-support/people-db.ts'
import { writtenRows } from '../../test-support/role-projects.ts'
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
} from '../../test-support/table-projects.ts'
import { pausingPool } from '../../test-support/waiting.ts'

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

const FIELD = 'welders'
const both = (name: string): object => ({ tr: name, en: name })
const [ROOT, CAP] = [both('Root'), both('Cap')]
const NAMES = ['Root, Welder 1', 'Root, Welder 2', 'Cap, Welder 1', 'Cap, Welder 2'].map(both)
/** Right of the second place of the root. */
const FILL = { group: 'Fill', label: 'Welder 1', after: 'welders[1]' }

const applied = (answer: Answer): Change => (dataIn(answer) as { change: Change }).change
const detailsIn = ([, body]: Answer): unknown => (body['error'] as { details: unknown }).details
const latest = async ({ projectId }: Place): Promise<JsonObject> =>
  (await documentsOf(harness().db, projectId)).at(-1) ?? {}
const columnsIn = (document: JsonObject): readonly unknown[] =>
  (document['views'] as unknown as Readonly<Record<string, { columns: readonly unknown[] }>>)[LOG]
    ?.columns ?? []
const rowsOf = ({ projectId }: Place): Promise<string> => writtenRows(harness().db, projectId)
/** Every record with its links and its history: no change of the places writes into any. */
const recordsOf = async ({ projectId }: Place): Promise<string> => {
  const rows = ['record', 'record_link', 'record_row', 'record_change'].map((table) =>
    query(
      harness().db,
      `select md5(string_agg(to_jsonb(t)::text, '' order by to_jsonb(t)::text)) as hash, count(*)::int as n
         from ${table} t where project_id = $1`,
      [projectId],
    ),
  )
  return JSON.stringify(await Promise.all(rows))
}

interface PlaceItem {
  readonly place: number
  readonly name: object
  readonly filled: number
  readonly isWritten: boolean
  readonly keptBy: readonly object[]
}
const pageOf = async (own: Designer): Promise<Readonly<Record<string, unknown>>> =>
  dataIn(await own.column(FIELD))
const itemsOf = async (own: Designer): Promise<readonly PlaceItem[]> =>
  ((await pageOf(own))['places'] as { items: readonly PlaceItem[] }).items
const undoIn = async (own: Designer): Promise<unknown> => dataIn(await own.design())['undo']
const effectOf = async (own: Designer, what: object): Promise<Readonly<Record<string, unknown>>> =>
  dataIn(await own.sendPlaces(await own.placing(FIELD, what, { confirmed: false })))[
    'effect'
  ] as Readonly<Record<string, unknown>>

interface Working {
  readonly place: Place
  readonly own: Designer
  readonly crew: Crew
  readonly write: ReturnType<typeof writer>
  readonly welder: (no: string) => Promise<string>
  /** Puts welders into places of a weld; null takes one out. */
  readonly put: (
    weld: string,
    version: number,
    ...set: readonly (readonly [slot: number, id: string | null])[]
  ) => Promise<Answer>
}
const working = async (): Promise<Working> => {
  const place = await readyPlace(app)
  const people = await crewOf(app, harness().db, place)
  const write = writer(app, place, people.builder)
  return {
    ...{ place, own: designer(app, place, place), crew: people, write },
    welder: (no) =>
      writer(app, place, people.manager).create('welder', {
        ...{ welder_no: no, name: `Deneme ${no}`, company: people.us, status: 'active' },
      }),
    put: (weld, version, ...set) =>
      write.update('weld', weld, version, {
        welders: { set: set.map(([slot, id]) => ({ slot, id })) },
      }),
  }
}
const toBin = (
  { projectId }: Place,
  who: Crew['builder'],
  weld: string,
  version: number,
): Promise<Answer> =>
  ask(app, who, projectId, `/records/weld/${weld}/delete`, {
    ...{ requestId: randomUUID(), person: who.user.id, version },
  })

/** A server in which `then` happens once, right after a statement with this in it was answered. */
function pausing(after: string, then: () => Promise<void>): Hono {
  let done = false
  // Another request: it must not find itself inside the scope of this one.
  const apart = AsyncLocalStorage.snapshot()
  const pool = pausingPool(harness().pool, async (text) => {
    if (done || !text.includes(after)) return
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
const READ = 'select document from definition_version'

describe('the page of a link with places', () => {
  it('says what each is called, how often it is filled, whether it ever was, and what keeps the last', async () => {
    const { place, own, crew: people, write, welder, put } = await working()
    const [k1, k2] = [await welder('K-001'), await welder('K-002')]
    const [one, two, three] = [
      await newWeld(write, people.us),
      await newWeld(write, people.us),
      await newWeld(write, people.us),
    ]
    dataIn(await put(one, 1, [0, k1], [2, k1]))
    dataIn(await put(two, 1, [0, k2], [1, k2]))
    dataIn(await put(two, 2, [1, null]))
    dataIn(await put(three, 1, [0, k1]))
    dataIn(await toBin(place, people.builder, three, 2))
    const page = await pageOf(own)
    expect(page).toMatchObject({
      ...{ field: FIELD, label: both('Welders'), type: 'link', isCustom: false, filled: 2 },
      removal: { isAllowed: false, places: [] },
    })
    expect(page['sees']).toEqual(
      expect.arrayContaining([expect.objectContaining({ role: 'client_qc' })]),
    )
    const of = (place: number, filled: number, isWritten: boolean): object => ({
      ...{ place, name: NAMES[place], isInTable: true, filled, isWritten, keptBy: [] },
      ...{ group: place < 2 ? ROOT : CAP, label: both(`Welder ${String((place % 2) + 1)}`) },
    })
    expect(page['places']).toEqual({
      limit: 12,
      items: [of(0, 2, true), of(1, 0, true), of(2, 1, true), of(3, 0, false)],
    })
    // another column has none, also a link
    for (const field of ['size_inch', 'iso'])
      expect(dataIn(await own.column(field))).not.toHaveProperty('places')
    expect(codeIn(await own.column('welders[0]'))).toBe('400 validation_failed')
  })
})

/** K73, K74, K85. */
describe('the places are changed', () => {
  it('asked about first, then done, then taken back: names and one more, and no record is written', async () => {
    const { place, own, crew: people, write, welder, put } = await working()
    const k1 = await welder('K-001')
    const [weld, gone] = [await newWeld(write, people.us), await newWeld(write, people.us)]
    dataIn(await put(weld, 1, [0, k1], [2, k1]))
    dataIn(await put(gone, 1, [0, k1]))
    dataIn(await toBin(place, people.builder, gone, 2))
    const [before, untouched, records] = [
      await latest(place),
      await rowsOf(place),
      await recordsOf(place),
    ]
    const what = {
      names: [
        { place: 2, group: ' Final ' },
        { place: 0, label: 'Hot' },
      ],
      added: [FILL],
    }
    const sent = await own.placing(FIELD, what, { confirmed: false })
    const asked = await own.sendPlaces(sent)
    const effect = (dataIn(asked) as { effect: { sees: object[]; writes: object[] } }).effect
    expect(effect).toEqual({
      kind: 'places',
      renamed: [
        { was: NAMES[0], name: both('Root, Hot'), filled: 1, imports: ['WELDER 1'] },
        { was: NAMES[2], name: both('Final, Welder 1'), filled: 1, imports: ['WELDER 3'] },
      ],
      added: [{ name: both('Fill, Welder 1'), after: NAMES[1] }],
      ...{ removed: null, moved: [], endsInstallUndo: true },
      ...{ sees: expect.any(Array) as object, writes: expect.any(Array) as object },
      tables: expect.arrayContaining([both('Weld log')]) as object,
    })
    expect(effect.sees.length).toBeGreaterThan(effect.writes.length)
    expect(await rowsOf(place)).toBe(untouched)

    const answer = await own.sendPlaces({ ...sent, confirmed: true })
    expect(answer[0]).toBe(201)
    const change = applied(answer)
    expect(change).toMatchObject({ id: sent['id'], field: FIELD })
    const after = await latest(place)
    // K83: no role is another one, and nothing else but the link and the columns of this table
    const strip = (document: JsonObject): unknown => {
      const weldType = (document['record_types'] as JsonObject)['weld'] as { fields: JsonObject }
      const fields = { ...weldType.fields, [FIELD]: null }
      const { record_types: types, views, ...others } = document
      const weld = { ...((types as JsonObject)['weld'] as JsonObject), fields }
      const table = { ...((views as JsonObject)[LOG] as JsonObject), columns: [] }
      return {
        ...others,
        record_types: { ...(types as JsonObject), weld },
        views: { ...(views as JsonObject), [LOG]: table },
      }
    }
    expect(strip(after)).toEqual(strip(before))
    const columns = columnsIn(before)
    const at = columns.indexOf('welders[1]') + 1
    expect(columnsIn(after)).toEqual(columns.toSpliced(at, 0, 'welders[4]'))
    expect(await recordsOf(place)).toBe(records)
    expect((await itemsOf(own)).map(({ name, filled }) => [name, filled])).toEqual([
      [both('Root, Hot'), 1],
      [NAMES[1], 0],
      [both('Final, Welder 1'), 1],
      [NAMES[3], 0],
      [both('Fill, Welder 1'), 0],
    ])
    const [stored] = await query<{ impact: object }>(
      harness().db,
      'select impact from definition_patch where id = $1',
      [change.id],
    )
    expect(stored?.impact).toEqual({
      ...{ action: 'edit_places', view: LOG, type: 'weld', field: FIELD },
      asked: {
        names: [
          { place: 0, label: 'Hot' },
          { place: 2, group: 'Final' },
        ],
        ...{ added: [FILL], removesLast: false },
      },
      counts: { renamed: 2, added: 1, removed: 0 },
    })
    expect(await undoIn(own)).toEqual({
      ...{ patchId: change.id, is: 'places', label: both('Welders'), at: change.at, isUsed: false },
    })

    // the same again is the first answer, in whatever order the names are said; anything else is another request
    const again = await own.sendPlaces({
      ...{ ...sent, confirmed: true },
      names: [
        { place: 0, label: 'Hot' },
        { place: 2, group: 'Final' },
      ],
    })
    expect(again[0]).toBe(200)
    expect(applied(again)).toEqual(change)
    for (const other of [{ added: [] }, { names: what.names.slice(1) }, { removesLast: true }])
      expect(codeIn(await own.sendPlaces({ ...sent, ...other, confirmed: true }))).toBe(
        '409 conflict',
      )

    expect((await own.revert(change.id))[0]).toBe(201)
    expect(await latest(place)).toEqual(before)
    expect(await recordsOf(place)).toBe(records)
  })

  /** K87: two places change names, and whoever has not read the table again writes under the old one. */
  it('a value typed under the name a place had is refused, and written under the one it has', async () => {
    const { place, own, crew: people, write, welder } = await working()
    const [k1, k2] = [await welder('K-001'), await welder('K-002')]
    const weld = await newWeld(write, people.us)
    const send = (version: number, set: readonly object[], requestId: string): Promise<Answer> =>
      ask(app, people.builder, place.projectId, `/records/weld/${weld}/update`, {
        ...{ requestId, person: people.builder.user.id, version, changes: { [FIELD]: { set } } },
      })
    // the name goes as the table has told it
    const table = JSON.stringify(
      dataIn(await ask(app, people.builder, place.projectId, `/views/${LOG}`)),
    )
    const [{ path, name: root }] = [
      ...(JSON.parse(table) as { columns: { path: string; name: object }[] }).columns,
    ].filter((column) => column.path === 'welders[0]') as [{ path: string; name: object }]
    expect(path).toBe('welders[0]')
    expect(root).toEqual(NAMES[0])
    const first = randomUUID()
    const sent = [{ slot: 0, id: k1, name: root }]
    dataIn(await send(1, sent, first))
    await own.place(FIELD, {
      names: [
        { place: 0, group: 'Cap' },
        { place: 2, group: 'Root' },
      ],
    })
    const records = await recordsOf(place)
    // what was written before has not become another one by that
    expect(dataIn(await send(1, sent, first))).toMatchObject({ replayed: true })
    const again = randomUUID()
    for (const id of [k2, null]) {
      const late = await send(
        2,
        [
          { slot: 1, id },
          { ...sent[0], id },
        ],
        again,
      )
      expect([late[0], codeIn(late), detailsIn(late)]).toEqual([
        ...[400, '400 validation_failed'],
        { fields: [{ path: FIELD, index: 1, code: 'place_renamed' }] },
      ])
    }
    const values = { weld_no: 'W-9', welders: { set: sent } }
    expect(JSON.stringify(await write.create('weld', values).catch(String))).toMatch(
      /place_renamed/u,
    )
    expect(await recordsOf(place)).toBe(records)
    // the person has agreed to the new name: once, also when the answer is lost
    const agreed = [{ slot: 0, id: k2, name: NAMES[2] }]
    dataIn(await send(2, agreed, again))
    expect(dataIn(await send(2, agreed, again))).toMatchObject({ replayed: true })
    const now = dataIn(await send(3, [{ slot: 0, id: k2 }], randomUUID()))
    expect(now).toMatchObject({ record: { version: 3 }, operationId: null })
  })

  /** K74: the database cannot tell names that move from others; the person is told of each. */
  it('names that move along the list are told one by one, and what else moves', async () => {
    const { own, crew: people, write, welder, put } = await working()
    const k1 = await welder('K-001')
    const weld = await newWeld(write, people.us)
    dataIn(await put(weld, 1, [2, k1], [3, k1]))
    const shifted = await effectOf(own, {
      names: [
        { place: 2, group: 'Fill', label: 'Welder 1' },
        { place: 3, group: 'Cap', label: 'Welder 1' },
      ],
      added: [{ group: 'Cap', label: 'Welder 2', after: 'welders[3]' }],
    })
    expect(shifted['renamed']).toMatchObject([
      { was: NAMES[2], name: both('Fill, Welder 1'), filled: 1 },
      { was: NAMES[3], name: NAMES[2], filled: 1 },
    ])
    expect(shifted['moved']).toEqual([])
    // the columns of the cap stand beyond another one; one more under the root gathers them
    const { layout } = dataIn(await own.design()) as {
      layout: { columns: readonly { path: string; frozen?: true }[] }
    }
    const paths = layout.columns.flatMap(({ path, frozen }) => (frozen === true ? [] : [path]))
    const caps = ['welders[2]', 'welders[3]']
    const others = paths.filter((path) => !caps.includes(path))
    const at = others.indexOf('vt_rate') + 1
    await own.arrange({ order: others.toSpliced(at, 0, ...caps) })
    const { moved, renamed } = await effectOf(own, {
      names: [{ place: 1, group: 'Cap', label: 'W' }],
    })
    expect(renamed).toHaveLength(1)
    expect(moved).not.toEqual([])
  })

  /** K75, K80. */
  it('what is written into one that was added is read, filtered and counted as in the others', async () => {
    const { place, own, crew: people, write, welder, put } = await working()
    const [k1, k2] = [await welder('K-001'), await welder('K-002')]
    const [one, two] = [await newWeld(write, people.us), await newWeld(write, people.us)]
    dataIn(await put(one, 1, [0, k1]))
    const { id } = await own.place(FIELD, { added: [FILL] })
    dataIn(await put(two, 1, [4, k1], [1, k2]))
    const asks = async (path: string, body?: object): Promise<Readonly<Record<string, unknown>>> =>
      dataIn(await ask(app, people.builder, place.projectId, path, body))
    const counted = async (filter: object): Promise<unknown> =>
      (await asks('/records/weld/count', { filter }))['count']
    expect(await counted({ field: 'welders[4]', is: { id: k1 } })).toBe(1)
    // the link itself: whichever of its places it is
    expect(await counted({ field: FIELD, is: { id: k1 } })).toBe(2)
    // K80: whoever reads the link reads all of its places
    const linked = async (record: string): Promise<unknown> =>
      (await asks(`/records/welder/${record}/linked`))['groups'] ?? []
    expect(JSON.stringify(await linked(k1))).toContain('"count":2')
    expect(JSON.stringify(await linked(k2))).toContain('"count":1')

    // and it stays: nobody takes it back, nor the names that were changed with it
    expect(await undoIn(own)).toMatchObject({ is: 'places', isUsed: true })
    expect(codeIn(await own.revert(id))).toBe('409 place_in_use')
    dataIn(await put(two, 2, [4, null]))
    expect(await undoIn(own)).toMatchObject({ isUsed: true })
    expect(codeIn(await own.revert(id))).toBe('409 place_in_use')
    expect(await itemsOf(own)).toHaveLength(5)
  })

  it('one that was added is not taken back when it was written meanwhile', async () => {
    const { place, own, crew: people, write, welder, put } = await working()
    const [k1, weld] = [await welder('K-001'), await newWeld(write, people.us)]
    const { id } = await own.place(FIELD, { names: [{ place: 0, label: 'Hot' }], added: [FILL] })
    const document = await latest(place)
    let wrote = ''
    const server = pausing(READ, async () => {
      wrote = codeIn(await put(weld, 1, [4, k1]))
    })
    const answer = await designer(server, place, place).revert(id)
    expect([wrote, codeIn(answer)]).toEqual(['200', '409 place_in_use'])
    expect(await latest(place)).toEqual(document)
  })
})

/** K77, K78. */
describe('the last place goes', () => {
  it('when nothing was ever written into it, and comes back with all that named it', async () => {
    const { place, own, crew: people, write, welder, put } = await working()
    const before = await latest(place)
    expect(await effectOf(own, { removesLast: true })).toEqual({
      ...{ sees: expect.any(Array) as object, writes: expect.any(Array) as object },
      tables: expect.any(Array) as object,
      ...{ kind: 'places', renamed: [], added: [], moved: [], endsInstallUndo: true },
      removed: { name: NAMES[3], imports: ['WELDER 4'] },
    })
    const { id } = await own.place(FIELD, { removesLast: true })
    const after = JSON.stringify(await latest(place))
    expect(after).not.toMatch(/welders\[3\]|WELDER 4/u)
    // whoever still writes into it is refused, and nothing of it stays
    const [k1, weld] = [await welder('K-001'), await newWeld(write, people.us)]
    const late = await put(weld, 1, [3, k1])
    expect(JSON.stringify(late)).toContain('slot_out_of_range')
    expect(await undoIn(own)).toMatchObject({ is: 'places', isUsed: false })
    expect((await own.revert(id))[0]).toBe(201)
    expect(await latest(place)).toEqual(before)
    // added again it is empty
    await own.place(FIELD, { removesLast: true })
    await own.place(FIELD, { added: [{ ...FILL, after: 'welders[2]' }] })
    expect((await itemsOf(own))[3]).toMatchObject({ filled: 0, isWritten: false })
  })

  it('not when it is filled, was emptied, or stands in a record in the bin', async () => {
    const { place, own, crew: people, write, welder, put } = await working()
    const [k1, weld] = [await welder('K-001'), await newWeld(write, people.us)]
    const kept = async (): Promise<readonly string[]> => {
      const document = await latest(place)
      const answers = await Promise.all(
        [true, false].map(async (confirmed) =>
          codeIn(
            await own.sendPlaces(await own.placing(FIELD, { removesLast: true }, { confirmed })),
          ),
        ),
      )
      expect(await latest(place)).toEqual(document)
      return answers
    }
    const refused = ['409 place_in_use', '409 place_in_use']
    dataIn(await put(weld, 1, [3, k1]))
    expect(await kept()).toEqual(refused)
    dataIn(await put(weld, 2, [3, null]))
    expect((await itemsOf(own))[3]).toMatchObject({ filled: 0, isWritten: true })
    expect(await kept()).toEqual(refused)

    const other = await working()
    const theirs = await newWeld(other.write, other.crew.us)
    dataIn(await other.put(theirs, 1, [3, await other.welder('K-001')]))
    dataIn(await toBin(other.place, other.crew.builder, theirs, 2))
    expect((await itemsOf(other.own))[3]).toMatchObject({ filled: 0, isWritten: true })
    const sent = await other.own.placing(FIELD, { removesLast: true })
    expect(codeIn(await other.own.sendPlaces(sent))).toBe('409 place_in_use')
  })

  it('nor when it was written while the request was worked out, before the lock', async () => {
    const { place, own, crew: people, write, welder, put } = await working()
    const [k1, weld] = [await welder('K-001'), await newWeld(write, people.us)]
    const document = await latest(place)
    let wrote = ''
    // the links were asked for, and there was none
    const server = pausing('select distinct l.position', async () => {
      wrote = codeIn(await put(weld, 1, [3, k1]))
    })
    const sent = await own.placing(FIELD, { removesLast: true })
    const answer = await designer(server, place, place).sendPlaces(sent)
    expect([wrote, codeIn(answer)]).toEqual(['200', '409 place_in_use'])
    expect(await latest(place)).toEqual(document)
  })

  it('nor when the project names it, and says where', async () => {
    const { place, own } = await working()
    const document = await latest(place)
    const views = document['views'] as Readonly<Record<string, JsonObject>>
    const table = views[LOG] ?? {}
    const filters = [...(table['filters'] as string[]), 'welders[3]']
    await forceDefinition(harness().db, place, {
      ...document,
      views: { ...views, [LOG]: { ...table, filters } },
    })
    const keptBy = [{ kind: 'screen', labels: [both('Weld log')] }]
    expect((await itemsOf(own)).map((one) => one.keptBy)).toEqual([[], [], [], keptBy])
    const answer = await own.sendPlaces(await own.placing(FIELD, { removesLast: true }))
    expect(codeIn(answer)).toBe('409 place_not_removable')
    expect(detailsIn(answer)).toEqual({ places: keptBy })
  })
})

describe('what is refused', () => {
  const N = { names: [{ place: 0, label: 'Hot' }] }
  it.each<[string, object, string]>([
    ['nothing that changes', {}, 'places same'],
    ['the name it has', { names: [{ place: 0, label: 'Welder 1' }] }, 'places same'],
    ['a place that is none', { names: [{ place: 4, label: 'Hot' }] }, 'names.0.place enum'],
    ['half a place', { names: [{ place: 0.5, label: 'Hot' }] }, 'names.0.place enum'],
    ['an empty name', { names: [{ place: 0, label: ' ' }] }, 'names.0.label minLength'],
    ['a long heading', { added: [{ ...FILL, group: 'x'.repeat(61) }] }, 'added.0.group maxLength'],
    ['beside nothing', { added: [{ ...FILL, after: 'nowhere' }] }, 'added.0.after enum'],
    ['one named twice', { names: [...N.names, ...N.names] }, 'places twice'],
    ['one more and one less', { added: [FILL], removesLast: true }, 'places twice'],
    ['a column that has none', { ...N, field: 'size_inch' }, 'field enum'],
    ['one of its columns', { ...N, field: 'welders[0]' }, 'field enum'],
    ['no list of names', { names: null }, 'names invalid'],
    ['a name with more in it', { names: [{ place: 0, label: 'Hot', note: 1 }] }, 'names invalid'],
    ['a name that is a number', { names: [{ place: 0, label: 7 }] }, 'names invalid'],
    ['a place that is a text', { names: [{ place: '0', label: 'Hot' }] }, 'names invalid'],
    [
      'one more without a heading',
      { added: [{ label: 'W', after: 'welders[1]' }] },
      'added invalid',
    ],
    ['a text for taking away', { removesLast: 'yes' }, 'removesLast invalid'],
    ['the whole list', { ...N, slot_labels: [] }, '? invalid'],
  ])('400: %s', async (_name, what, problem) => {
    const own = designer(app, still, still)
    const untouched = await rowsOf(still)
    for (const confirmed of [false, true]) {
      const answer = await own.sendPlaces(await own.placing(FIELD, what, { confirmed }))
      expect(codeIn(answer)).toBe('400 validation_failed')
      const { fields } = detailsIn(answer) as { fields: { field: string; rule: string }[] }
      expect(fields.map(({ field, rule }) => `${field} ${rule}`)).toEqual([problem])
    }
    expect(await rowsOf(still)).toBe(untouched)
  })

  it('409: a name that is taken, and more than 12', async () => {
    const own = designer(app, still, still)
    const send = async (what: object): Promise<Answer> =>
      own.sendPlaces(await own.placing(FIELD, what))
    const taken = await send({ added: [{ group: 'cap', label: 'welder 2', after: 'welders[1]' }] })
    expect(codeIn(taken)).toBe('409 column_name_taken')
    expect(detailsIn(taken)).toMatchObject({ at: 'added.0.label', takenIn: { kind: 'table' } })
    const many = Array.from({ length: 9 }, (_v, i) => ({ ...FILL, label: `Welder ${String(i)}` }))
    const full = await send({ added: many })
    expect(codeIn(full)).toBe('409 places_full')
    expect(detailsIn(full)).toEqual({ limit: 12 })
  })

  /** K86. */
  it('403 whoever may not change the roles; 404 a table that is none', async () => {
    const own = designer(app, still, still)
    const sent = await own.placing(FIELD, N)
    for (const who of [crew.builder, crew.sub])
      for (const confirmed of [false, true]) {
        const answer = await designer(app, still, who).sendPlaces({
          ...{ ...sent, person: who.user.id, confirmed },
        })
        expect(codeIn(answer)).toBe('403 forbidden')
      }
    expect(codeIn(await own.sendPlaces(sent, 'nowhere_grid'))).toBe('404 not_found')
    // a manager may
    const asked = await designer(app, still, crew.manager).sendPlaces({
      ...{ ...sent, person: crew.manager.user.id, confirmed: false },
    })
    expect(asked[0]).toBe(200)
  })

  /** K85. */
  it('409: another definition by now, and one of before', async () => {
    const { own } = await working()
    const sent = await own.placing(FIELD, N)
    const { id } = await own.place(FIELD, { added: [FILL] })
    expect(codeIn(await own.sendPlaces(sent))).toBe('409 definition_changed')
    await own.rename('size_inch', 'Size')
    expect(codeIn(await own.revert(id))).toBe('409 not_latest')
  })
})

it('the log says whose places were changed, and never what one is called', () => {
  const lines = log.text()
  expect(lines).toContain('edit_places')
  expect(lines).not.toMatch(/Welder 1|Hot|Final|Fill/)
})

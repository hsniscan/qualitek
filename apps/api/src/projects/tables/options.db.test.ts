// The options of a list, changed from a column that shows them, over HTTP on a real database and the repository's own
// packages (decision 0031, "6b-4'ün tarifi", Parça B; K54, K56, K57, K59 to K61, K63, K65 to K67, K71): what the person is
// told first, what is kept, every refusal, and what two people do at once. What the database itself promises is in
// db/tests/table-options.test.ts, what a company outside is told in outside.db.test.ts.
import { AsyncLocalStorage } from 'node:async_hooks'
import { createKysely, runInProjectScope } from '@qualitek/db/query'
import { jsonEqual, type JsonObject } from '@qualitek/definition'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadCatalog } from '../../packages/catalog.ts'
import { packagesDeps } from '../../packages/setup.ts'
import { createDbHarness, type DbHarness } from '../../test-support/db-harness.ts'
import { captureLogger } from '../../test-support/fakes.ts'
import { newParty, query, type Place } from '../../test-support/people-db.ts'
import { asOwner } from '../../test-support/projects.ts'
import { changed, names as everywhere, writtenRows } from '../../test-support/role-projects.ts'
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

type Lists = Readonly<Record<string, { readonly items: readonly JsonObject[] }>>
interface Option {
  readonly id: string
  readonly label: object
  readonly isOpen: boolean
  readonly keptBy: readonly object[]
}
interface Options {
  readonly onlyNames: boolean
  readonly limit: number
  readonly items: readonly Option[]
  readonly tables: readonly { readonly en: string }[]
  readonly ruleTables: readonly { readonly type: string }[]
}

const both = (name: string): object => ({ tr: name, en: name })
const rowsOf = ({ projectId }: Place): Promise<string> => writtenRows(harness().db, projectId)
const applied = (answer: Answer): Change => (dataIn(answer) as { change: Change }).change
const effectIn = (answer: Answer): object => dataIn(answer)['effect'] as object
const detailsIn = ([, body]: Answer): Readonly<Record<string, unknown>> =>
  (body['error'] as { details: Readonly<Record<string, unknown>> }).details
const latest = async ({ projectId }: Place): Promise<JsonObject> =>
  (await documentsOf(harness().db, projectId)).at(-1) ?? {}
const itemsOf = async (place: Place, list: string): Promise<readonly JsonObject[]> =>
  ((await latest(place))['option_lists'] as unknown as Lists)[list]?.items ?? []
/** Every record with its history: a change of a list writes into none. */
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
const optionsOf = async (
  own: ReturnType<typeof designer>,
  field: string,
  view?: string,
): Promise<Options> => dataIn(await own.column(field, {}, view))['options'] as Options
const optionIn = ({ items }: Options, id: string): Option | undefined =>
  items.find((one) => one.id === id)
const undoIn = async (own: ReturnType<typeof designer>, view?: string): Promise<unknown> =>
  dataIn(await own.design(view))['undo']

interface Working {
  readonly place: Place
  readonly own: ReturnType<typeof designer>
  readonly crew: Crew
  readonly write: ReturnType<typeof writer>
}
const working = async (): Promise<Working> => {
  const place = await readyPlace(app)
  const people = await crewOf(app, harness().db, place)
  const write = writer(app, place, people.builder)
  return { place, own: designer(app, place, place), crew: people, write }
}
/** A report with the result of one weld, written beside the link to it. */
const report = async (
  { place, crew: { manager } }: Working,
  weld: string,
  through: object,
): Promise<string> =>
  writer(app, place, manager).create('ndt_report', {
    ...{ report_no: `R-${weld.slice(0, 8)}`, report_date: '2026-12-24', method: 'rt' },
    ndt_company: await newParty(place, 'third_party', `Lab ${weld.slice(0, 8)}`),
    welds: { add: [{ id: weld, through }] },
  })
/** A rule of the table by which the rates are looked up; written by whoever may. */
const ruleOf = ({ place, crew: { manager } }: Working, values: object): Promise<string> =>
  writer(app, place, manager).create('ndt_rule', { vt_rate: 50, ...values })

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

/** K54, K59, K71. */
describe('the options of a list are changed', () => {
  const ALL = {
    names: [{ option: 'area_01', label: '  Tank field ' }],
    ...{ added: ['Pipe bridge'], closed: ['area_03'], opened: [] },
  }

  it('asked about first, then done, then taken back: all four, and nothing else', async () => {
    const { place, own, crew: people, write } = await working()
    // the area of the drawing goes into the weld by itself: two records of two tables
    const [first, second] = [
      await newWeld(write, people.us, { area: 'area_01' }),
      await newWeld(write, people.us, { area: 'area_03' }),
    ]
    await newWeld(write, people.us, { area: 'area_03' })
    const [iso] = await query<{ id: string }>(
      harness().db,
      `select to_id as id from record_link where from_id = $1 and field = 'iso'`,
      [first],
    )
    dataIn(await write.update('isometric', iso?.id ?? '', 1, { area: 'area_01' }))
    const [untouched, records] = [await rowsOf(place), await recordsOf(place)]
    const before = await latest(place)

    const sent = await own.editing('area', ALL, { confirmed: false })
    const asked = await own.sendOptions(sent)
    expect(asked[0]).toBe(200)
    const effect = effectIn(asked)
    expect(effect).toEqual({
      kind: 'options',
      renamed: [{ was: both('Area 01'), label: both('Tank field'), filled: 2, usedIn: [] }],
      added: [both('Pipe bridge')],
      closed: [{ label: both('Area 03'), filled: 2 }],
      ...{ opened: [], onlyNames: false, ruleTables: [], endsInstallUndo: true },
      tables: expect.any(Array) as object,
    })
    const { tables } = effect as Options
    expect(tables.map(({ en }) => en)).toEqual(
      expect.arrayContaining(['Weld log', 'Isometrics', 'Line list']),
    )
    expect(await rowsOf(place)).toBe(untouched)

    const answer = await own.sendOptions({ ...sent, confirmed: true })
    expect(answer[0]).toBe(201)
    const change = applied(answer)
    expect(change).toEqual({
      ...{ id: sent['id'], field: 'area' },
      versionId: expect.any(String) as string,
      at: expect.stringMatching(/Z$/) as string,
    })
    const items = await itemsOf(place, 'areas')
    expect(items).toEqual([
      { id: 'area_01', label: both('Tank field'), order: 1 },
      { id: 'area_02', label: both('Area 02'), order: 2 },
      { id: 'area_03', label: both('Area 03'), order: 3, active: false },
      {
        id: expect.stringMatching(/^option_[0-9a-f]{12}$/) as string,
        ...{ label: both('Pipe bridge'), order: 4 },
      },
    ])
    // nothing but that list is another one, and no record was written
    const after = await latest(place)
    const lists = before['option_lists'] as JsonObject
    expect(after).toEqual({
      ...before,
      option_lists: { ...lists, areas: { ...(lists['areas'] as JsonObject), items } },
    })
    expect(await recordsOf(place)).toBe(records)
    const stored = await query(
      harness().db,
      `select p.about_table, p.status, p.impact, v.source from definition_patch p
         join definition_version v on v.id = p.result_version_id where p.id = $1`,
      [change.id],
    )
    expect(stored).toEqual([
      {
        ...{ about_table: true, status: 'applied', source: 'screen' },
        impact: {
          ...{ action: 'edit_options', view: LOG, type: 'weld', field: 'area' },
          asked: { ...ALL, names: [{ option: 'area_01', label: 'Tank field' }] },
          counts: { renamed: 1, added: 1, closed: 1, opened: 0 },
        },
      },
    ])
    expect(dataIn(await own.design())).toMatchObject({
      baseVersionId: change.versionId,
      undo: {
        patchId: change.id,
        is: 'options',
        label: { en: 'Area' },
        at: change.at,
        isUsed: false,
      },
    })
    expect(await undoIn(own, 'iso_grid')).toBeNull()

    // what is closed is read as it was, and stays when another cell of the record is written (K56)
    const read = async (id: string): Promise<unknown> =>
      dataIn(await ask(app, people.builder, place.projectId, `/records/weld/${id}`))['values']
    dataIn(await write.update('weld', second, 1, { size_inch: 3 }))
    expect(await read(second)).toMatchObject({ area: 'area_03', size_inch: 3 })

    // opened again it goes on in its place; the first change is not the last any more
    const { id: opening } = await own.edit('area', { opened: ['area_03'] }, 'iso_grid')
    expect((await itemsOf(place, 'areas'))[2]).toEqual({
      ...{ id: 'area_03', label: both('Area 03'), order: 3 },
    })
    expect(codeIn(await own.revert(change.id))).toBe('409 not_latest')
    expect(codeIn(await own.revert(opening, {}, 'iso_grid'))).toBe('201')
    expect(await undoIn(own)).toBeNull()
    expect(jsonEqual(await latest(place), after)).toBe(true)
  })

  it('and taken back together, though what had another name or was closed stands in records', async () => {
    const { place, own, crew: people, write } = await working()
    await newWeld(write, people.us, { area: 'area_01' })
    await newWeld(write, people.us, { area: 'area_03' })
    const { id } = await own.edit('area', ALL)
    const back = await own.revert(id)
    expect([back[0], applied(back).field]).toEqual([201, 'area'])
    const documents = await documentsOf(harness().db, place.projectId)
    expect(documents).toHaveLength(3)
    expect(jsonEqual(documents[0] ?? null, documents[2] ?? null)).toBe(true)
    expect(await undoIn(own)).toBeNull()
  })

  /** K56: whoever asks, by whichever way. */
  it('one that is closed is not written into any other cell; what was added is', async () => {
    const { own, crew: people, write } = await working()
    const [has, other] = [
      await newWeld(write, people.us, { area: 'area_03' }),
      await newWeld(write, people.us, { area: 'area_01' }),
    ]
    await own.edit('area', ALL)
    const refusal = await write.update('weld', other, 1, { area: 'area_03' })
    expect(refusal[0]).toBeGreaterThanOrEqual(400)
    expect(JSON.stringify(refusal)).toContain('inactive_option')
    await expect(newWeld(write, people.us, { area: 'area_03' })).rejects.toThrow('inactive_option')
    const { items } = await optionsOf(own, 'area')
    const added = items.at(-1)?.id
    dataIn(await write.update('weld', has, 1, { area: added }))
    expect(JSON.stringify(await write.update('weld', has, 2, { area: 'area_03' }))).toContain(
      'inactive_option',
    )
  })

  /** K59: a record that has it in two fields is one; beside a link too. */
  it('told of each in how many records it is, wherever it stands', async () => {
    const at = await working()
    const { own, crew: people, write } = at
    const twice = await newWeld(write, people.us, { vt_result: 'acc', noi_result: 'acc' })
    const once = await newWeld(write, people.us, { noi_result: 'acc' })
    await report(at, twice, { result: 'acc', defect_type: 'slag_inclusion' })
    await report(at, once, { result: 'rej', defect_type: 'slag_inclusion' })
    const asking = { names: ['acc', 'rej'].map((option) => ({ option, label: `New ${option}` })) }
    const sent = await own.editing('noi_result', asking, { confirmed: false })
    const filled = async (): Promise<readonly number[]> => {
      const { renamed } = effectIn(await own.sendOptions(sent)) as {
        renamed: readonly { filled: number }[]
      }
      return renamed.map((one) => one.filled)
    }
    // by hand: two welds and one report; one report
    expect(await filled()).toEqual([3, 1])
    // the bin is not counted
    await asOwner(harness().db, [
      ['update record set deleted_at = now(), deleted_by = created_by where id = $1', [once]],
    ])
    expect(await filled()).toEqual([2, 1])
  })

  it('the same request again is the first answer, in whatever order it names them', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    const names = [
      { option: 'area_02', label: 'South' },
      { option: 'area_01', label: 'North' },
    ]
    const sent = await own.editing('area', { names, added: ['East', 'West'] })
    const first = await own.sendOptions(sent)
    expect(first[0]).toBe(201)
    const written = await rowsOf(place)
    const same = [
      sent,
      { ...sent, confirmed: false },
      { ...sent, names: names.toReversed(), added: [' East', 'West '] },
    ]
    for (const body of same) {
      const answer = await own.sendOptions(body)
      expect([answer[0], applied(answer)]).toEqual([200, applied(first)])
    }
    const others = [
      { added: ['West', 'East'] },
      { added: ['East'] },
      { names: names.slice(1) },
      { closed: ['area_03'] },
      { opened: ['area_03'] },
      { field: 'weld_type' },
    ]
    for (const over of others)
      expect(codeIn(await own.sendOptions({ ...sent, ...over })), JSON.stringify(over)).toBe(
        '409 conflict',
      )
    expect(codeIn(await own.sendOptions(sent, 'iso_grid'))).toBe('409 conflict')
    expect(codeIn(await own.send(await own.body(PAINT, { id: sent['id'] })))).toBe('409 conflict')
    expect(await rowsOf(place)).toBe(written)
  })

  it('two clicks of one person give one change', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    const sent = await own.editing('area', ALL)
    const late: Promise<Answer>[] = []
    const answers = await whileWaiting(
      harness().db,
      place.projectId,
      () => [own.sendOptions(sent)],
      () => {
        late.push(own.sendOptions(sent))
        return Promise.resolve()
      },
    )
    const all = [...answers, ...(await Promise.all(late))]
    expect(all.map(codeIn).toSorted()).toEqual(['200', '201'])
    expect(await itemsOf(place, 'areas')).toHaveLength(4)
  })
})

describe('the page of a column that shows them', () => {
  it('says what there is, in which tables, and what keeps each', async () => {
    const own = designer(app, still, still)
    const { items, tables, ...rest } = await optionsOf(own, 'area')
    expect(rest).toEqual({ onlyNames: false, limit: 200, ruleTables: [] })
    expect(items).toEqual(
      ['Area 01', 'Area 02', 'Area 03'].map((name, i) => ({
        ...{ id: `area_0${String(i + 1)}`, label: both(name), isOpen: true, keptBy: [] },
      })),
    )
    expect(tables.map(({ en }) => en)).toContain('Isometrics')

    const types = await optionsOf(own, 'weld_type')
    expect(types.ruleTables).toMatchObject([{ type: 'ndt_rule', label: { en: 'NDT rules' } }])
    const kept = optionIn(types, 'bw')?.keptBy as readonly { kind: string; labels: object[] }[]
    expect([...new Set(kept.map(({ kind }) => kind))].toSorted()).toEqual(['metric', 'rule'])
    for (const { labels } of kept) expect(labels.length).toBeGreaterThan(0)
    expect(optionIn(types, 'fw')?.keptBy).toEqual([])
    // no column of a list has any
    expect(dataIn(await own.column('size_inch'))).not.toHaveProperty('options')
  })

  /** K60. */
  it('of a list a group is built on only the names change', async () => {
    const own = designer(app, still, still)
    const VIEW = 'ndt_reports_grid'
    const { onlyNames } = await optionsOf(own, 'method', VIEW)
    expect(onlyNames).toBe(true)
    for (const what of [{ added: ['TOFD'] }, { closed: ['pmi'] }, { opened: ['pmi'] }]) {
      const answer = await own.sendOptions(await own.editing('method', what), VIEW)
      expect([codeIn(answer), detailsIn(answer)['fields']]).toEqual([
        '400 validation_failed',
        [{ field: 'options', rule: 'only_names' }],
      ])
    }
    const names = [{ option: 'rt', label: 'X-ray' }]
    const sent = await own.editing('method', { names }, { confirmed: false })
    expect(effectIn(await own.sendOptions(sent, VIEW))).toMatchObject({
      onlyNames: true,
      renamed: [{ label: both('X-ray'), losesShort: both('RT'), filled: 0 }],
    })
  })

  /** K63. The list is called as the column was when it was added. */
  it('a list that was written here is changed the same way, and is never named', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    const TURN = { ...PAINT, label: 'Vardiya', type: 'choice', options: ['Day', 'Night'] }
    const { field } = await own.add(TURN)
    await own.rename(field, 'Shift')
    const types = (await latest(place))['record_types'] as Readonly<
      Record<string, { fields: Readonly<Record<string, { options?: string }>> }>
    >
    const list = types['weld']?.fields[field]?.options ?? ''
    expect(list).toMatch(/^list_/)
    const page = await own.column(field)
    const sent = await own.editing(field, {
      names: [{ option: 'option_1', label: 'Early' }],
      ...{ added: ['Weekend'], closed: ['option_2'] },
    })
    const answers = [
      page,
      await own.sendOptions({ ...sent, confirmed: false }),
      await own.sendOptions(sent),
      await own.design(),
      await own.column(field),
      await own.sendOptions(await own.editing(field, { added: ['Early'] })),
      await own.sendOptions(await own.editing(field, { closed: ['option_1', 'nothing'] })),
    ]
    expect(answers.map(codeIn)).toEqual([
      ...['200', '200', '201', '200', '200', '409 option_name_taken', '400 validation_failed'],
    ])
    for (const answer of answers) {
      expect(JSON.stringify(answer)).not.toContain('Vardiya')
      expect(JSON.stringify(answer)).not.toContain(list)
    }
    expect((dataIn(page)['options'] as Options).tables).toEqual([
      { tr: 'Weld log', en: 'Weld log' },
    ])
    const items = await itemsOf(place, list)
    expect(items.map((one) => Object.keys(one).toSorted())).toEqual([
      ...[
        ['id', 'label'],
        ['active', 'id', 'label'],
        ['id', 'label'],
      ],
    ])
    // the lists a new column is offered name every one with its id
    const { lists } = dataIn(await own.design()) as { lists: readonly { id?: string }[] }
    expect(lists.length).toBeGreaterThan(0)
    expect(JSON.stringify(lists)).not.toContain('Weekend')
  })
})

/** K57 and decision 180. */
describe('an option the project needs is not closed', () => {
  interface Kept {
    readonly option: string
    readonly keptBy: readonly { readonly kind: string; readonly rows?: number }[]
  }
  const keptIn = (answer: Answer): readonly Kept[] => {
    expect(codeIn(answer)).toBe('409 option_not_closable')
    return detailsIn(answer)['options'] as readonly Kept[]
  }

  it('that a rule names, and that a row of the rules is looked up by: all of them at once', async () => {
    const at = await working()
    const { place, own } = at
    await ruleOf(at, { weld_types: ['bw', 'fw'], piping_classes: ['pc_02'] })
    await ruleOf(at, { weld_types: ['fw'] })
    const gone = await ruleOf(at, { weld_types: ['sw'] })
    await asOwner(harness().db, [
      ['update record set deleted_at = now(), deleted_by = created_by where id = $1', [gone]],
    ])
    const inRules = (rows: number): object => ({
      ...{ kind: 'rule_rows', labels: [{ tr: 'NDT rules', en: 'NDT rules' }], rows },
    })
    const page = await optionsOf(own, 'weld_type')
    expect(optionIn(page, 'fw')?.keptBy).toEqual([inRules(2)])
    expect(optionIn(page, 'sw')?.keptBy).toEqual([])
    expect(optionIn(await optionsOf(own, 'piping_class'), 'pc_02')?.keptBy).toEqual([inRules(1)])

    const untouched = await rowsOf(place)
    for (const confirmed of [false, true]) {
      const over = { confirmed }
      const closed = ['fw', 'sw', 'bw']
      const kept = keptIn(await own.sendOptions(await own.editing('weld_type', { closed }, over)))
      const bw = optionIn(page, 'bw')
      expect(kept).toEqual([
        { option: 'bw', keptBy: bw?.keptBy },
        { option: 'fw', keptBy: [inRules(2)] },
      ])
      expect(bw?.keptBy.at(-1)).toEqual(inRules(1))
      const alone = await own.editing('piping_class', { closed: ['pc_02'] }, over)
      expect(keptIn(await own.sendOptions(alone))).toEqual([
        { option: 'pc_02', keptBy: [inRules(1)] },
      ])
    }
    expect(await rowsOf(place)).toBe(untouched)
    // from the table of the rules itself, and a name or one that is added is not in the way of anything
    const there = await own.editing('piping_classes', { closed: ['pc_02'] })
    expect(codeIn(await own.sendOptions(there, RULES))).toBe('409 option_not_closable')
    await own.edit('weld_type', {
      ...{ names: [{ option: 'bw', label: 'Butt' }], added: ['Lap weld'], closed: ['sw'] },
    })
  })

  it('nor when a rule is written while the request was worked out, before the lock', async () => {
    const at = await working()
    const { place, own } = at
    const untouched = await latest(place)
    let wrote = false
    // the rows were asked for, and there was none
    const server = pausing('as chosen', async () => {
      await ruleOf(at, { piping_classes: ['pc_02'] })
      wrote = true
    })
    const sent = await own.editing('piping_class', { closed: ['pc_02'] })
    const answer = await designer(server, place, place).sendOptions(sent)
    expect(wrote).toBe(true)
    expect(keptIn(answer)).toMatchObject([
      { option: 'pc_02', keptBy: [{ kind: 'rule_rows', rows: 1 }] },
    ])
    expect(await latest(place)).toEqual(untouched)
  })

  /** Decision 180: taking back that it was opened would close it as well. */
  it('nor by taking back that it was opened, once a rule looks it up; before that it is', async () => {
    const at = await working()
    const { place, own } = at
    await own.edit('piping_class', { closed: ['pc_02'] })
    const { id } = await own.edit('piping_class', { opened: ['pc_02'] })
    expect(await undoIn(own)).toMatchObject({ is: 'options', isUsed: false, isKept: false })
    const rule = await ruleOf(at, { piping_classes: ['pc_02'] })
    const opened = await latest(place)
    expect(await undoIn(own)).toMatchObject({ is: 'options', isUsed: false, isKept: true })
    expect(keptIn(await own.revert(id))).toMatchObject([
      { option: 'pc_02', keptBy: [{ kind: 'rule_rows', rows: 1 }] },
    ])
    expect(await latest(place)).toEqual(opened)
    await asOwner(harness().db, [
      ['update record set deleted_at = now(), deleted_by = created_by where id = $1', [rule]],
    ])
    expect(await undoIn(own)).toMatchObject({ isKept: false })
    expect((await own.revert(id))[0]).toBe(201)
    expect((await itemsOf(place, 'piping_classes')).find((one) => one['id'] === 'pc_02')).toEqual(
      expect.objectContaining({ active: false }),
    )
  })

  it('nor when the rule is written while taking it back was worked out, before the lock', async () => {
    const at = await working()
    const { place, own } = at
    await own.edit('piping_class', { closed: ['pc_02'] })
    const { id } = await own.edit('piping_class', { opened: ['pc_02'] })
    const opened = await latest(place)
    let wrote = false
    const server = pausing('select document from definition_version', async () => {
      await ruleOf(at, { piping_classes: ['pc_02'] })
      wrote = true
    })
    const answer = await designer(server, place, place).revert(id)
    expect(wrote).toBe(true)
    expect(keptIn(answer)).toMatchObject([{ option: 'pc_02' }])
    expect(await latest(place)).toEqual(opened)
  })

  /** K67. */
  it('and one that was added is not taken back when it was written meanwhile', async () => {
    const { place, own, crew: people, write } = await working()
    const weld = await newWeld(write, people.us)
    const { id } = await own.edit('area', { added: ['Pipe bridge'] })
    const added = (await optionsOf(own, 'area')).items.at(-1)?.id
    let wrote = ''
    const server = pausing('select document from definition_version', async () => {
      wrote = codeIn(await write.update('weld', weld, 1, { area: added }))
    })
    const answer = await designer(server, place, place).revert(id)
    expect([wrote, codeIn(answer)]).toEqual(['200', '409 option_in_use'])
    expect(await itemsOf(place, 'areas')).toHaveLength(4)
  })
})

/** K67. */
describe('an option that was added and written', () => {
  it('is not taken back: in a cell, emptied again, in the bin', async () => {
    const { place, own, crew: people, write } = await working()
    const weld = await newWeld(write, people.us)
    const { id } = await own.edit('area', {
      ...{ names: [{ option: 'area_01', label: 'North' }], added: ['Pipe bridge'] },
    })
    const added = (await optionsOf(own, 'area')).items.at(-1)?.id
    dataIn(await write.update('weld', weld, 1, { area: 'area_01' }))
    expect(await undoIn(own)).toMatchObject({ isUsed: false })
    dataIn(await write.update('weld', weld, 2, { area: added }))
    expect(await undoIn(own)).toMatchObject({ is: 'options', isUsed: true })
    const untouched = await rowsOf(place)
    expect(codeIn(await own.revert(id))).toBe('409 option_in_use')
    dataIn(await write.update('weld', weld, 3, { area: null }))
    expect(codeIn(await own.revert(id))).toBe('409 option_in_use')
    await asOwner(harness().db, [
      ['update record set deleted_at = now(), deleted_by = created_by where id = $1', [weld]],
    ])
    expect(await undoIn(own)).toMatchObject({ isUsed: true })
    expect(codeIn(await own.revert(id))).toBe('409 option_in_use')
    expect((await itemsOf(place, 'areas'))[0]).toMatchObject({ label: both('North') })
    expect(await rowsOf(place)).not.toBe(untouched)
  })

  it('nor beside a link', async () => {
    const at = await working()
    const { own, crew: people, write } = at
    const { id } = await own.edit('noi_result', { added: ['Repaired'] })
    const added = (await optionsOf(own, 'noi_result')).items.at(-1)?.id
    await report(at, await newWeld(write, people.us), { result: added })
    expect(await undoIn(own)).toMatchObject({ isUsed: true })
    expect(codeIn(await own.revert(id))).toBe('409 option_in_use')
  })
})

describe('what is refused', () => {
  const SAME = { names: [{ option: 'area_01', label: 'Area 01' }] }
  it.each<[string, object, string, string?]>([
    ['nothing to do', {}, 'options', 'same'],
    ['the name it has', SAME, 'options', 'same'],
    ['no name', { names: [{ option: 'area_01', label: ' ' }] }, 'names.0', 'minLength'],
    ['a name of 61 letters', { added: ['A', 'x'.repeat(61)] }, 'added.1', 'maxLength'],
    ['a name nobody can see', { added: ['a\u200bb'] }, 'added.0', 'pattern'],
    ['a name in two languages', { added: [both('x')] }, 'added.0', 'type'],
    ['no name at all', { names: [{ option: 'area_01' }] }, 'names.0', 'type'],
    ['an option that is none', { closed: ['area_09'] }, 'closed.0', 'enum'],
    ['one of another list', { opened: ['bw'] }, 'opened.0', 'enum'],
    ['every option closed', { closed: ['area_01', 'area_02', 'area_03'] }, 'closed', 'last'],
    ['one closed and opened', { closed: ['area_01'], opened: ['area_01'] }, 'options', 'twice'],
    ['a column that shows none', { field: 'size_inch', added: ['x'] }, 'field', 'enum'],
    ['a column past a link', { field: 'iso.area', added: ['x'] }, 'field', 'enum'],
    ['a field that is none', { field: 'constructor', added: ['x'] }, 'field', 'enum'],
    ['no field', { field: undefined }, 'field'],
    ['the list itself', { list: 'areas' }, '?'],
    ['an id for a new one', { added: [{ id: 'option_1', label: 'x' }] }, 'added.0', 'type'],
    ['more in a name', { names: [{ option: 'area_01', label: 'x', order: 1 }] }, 'names'],
    ['no names', { names: undefined }, 'names'],
    ['no list of new ones', { added: null }, 'added'],
    ['a number to close', { closed: [1] }, 'closed'],
    ['201 to open', { opened: Array.from({ length: 201 }, () => 'area_01') }, 'opened'],
    ['no agreement and no question', { confirmed: undefined }, 'confirmed'],
    ['an id that is none', { id: 'x' }, 'id'],
    ['nobody it is asked for', { person: undefined }, 'person'],
    ['a version that is none', { baseVersionId: 'x' }, 'baseVersionId'],
  ])('400: %s', async (_name, over, at, rule = 'invalid') => {
    const own = designer(app, still, still)
    const untouched = await rowsOf(still)
    const answer = await own.sendOptions({ ...(await own.editing('area', {})), ...over })
    expect(codeIn(answer)).toBe('400 validation_failed')
    expect(detailsIn(answer)['fields']).toEqual([{ field: at, rule }])
    expect(await rowsOf(still)).toBe(untouched)
  })

  it('409: a name another option has, that one closed or open', async () => {
    const own = designer(app, still, still)
    const answer = await own.sendOptions(await own.editing('weld_type', { added: ['Lap', 'bw'] }))
    expect(codeIn(answer)).toBe('409 option_name_taken')
    expect(detailsIn(answer)).toMatchObject({
      ...{ at: 'added.1', isOpen: true, like: { en: 'Butt weld (BW)' } },
    })
    const place = await readyPlace(app)
    const there = designer(app, place, place)
    await there.edit('area', { closed: ['area_03'] })
    const again = await there.sendOptions(await there.editing('area', { added: ['AREA 03'] }))
    expect(detailsIn(again)).toEqual({ at: 'added.0', isOpen: false, like: both('Area 03') })
  })

  /** K61. A body as long as it can be: two hundred names of sixty letters. */
  it('409: more than 200; one that is full is changed otherwise', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    const name = (i: number): string => `${String(i).padStart(3, '0')}${'ğ'.repeat(57)}`
    const added = Array.from({ length: 198 }, (_v, i) => name(i))
    const many = await own.sendOptions(await own.editing('area', { added }))
    expect([codeIn(many), detailsIn(many)]).toEqual(['409 options_full', { limit: 200 }])
    await own.edit('area', { added: added.slice(1) })
    const items = await itemsOf(place, 'areas')
    expect(items).toHaveLength(200)
    expect(codeIn(await own.sendOptions(await own.editing('area', { added: ['x'] })))).toBe(
      '409 options_full',
    )
    const names = items.map(({ id }, i) => ({ option: id, label: name(i + 500) }))
    await own.edit('area', { names })
    await own.edit('area', { closed: items.slice(1).map(({ id }) => id) })
  })

  /** K65. */
  it('403 whoever may not change the roles; 404 a table that is none', async () => {
    const own = designer(app, still, still)
    const good = await own.editing('area', { added: ['Pipe bridge'] }, { confirmed: false })
    for (const [who, code] of [
      [crew.manager, '200'],
      [crew.builder, '403 forbidden'],
      [crew.sub, '403 forbidden'],
      [{ user: (await readyPlace(app)).user }, '404 not_found'],
    ] as const) {
      const person = who.user.id
      expect(codeIn(await designer(app, still, who).sendOptions({ ...good, person }))).toBe(code)
      const page = `/views/${LOG}/columns/area?person=${person}&baseVersionId=${String(good['baseVersionId'])}`
      expect(codeIn(await ask(app, who, still.projectId, page))).toBe(code)
    }
    const other = { ...good, person: crew.manager.user.id }
    expect(codeIn(await own.sendOptions(other))).toBe('409 person_changed')
    for (const view of ['no_such_grid', 'weld_form'])
      expect(codeIn(await own.sendOptions(good, view)), view).toBe('404 not_found')
  })

  /** K66. */
  it('409: another definition by now, the roles in between, one of before, an archived project', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    const early = await own.editing('area', { added: ['Pipe bridge'] })
    await own.rename('noi_no', 'Notice no')
    for (const confirmed of [false, true])
      expect(codeIn(await own.sendOptions({ ...early, confirmed }))).toBe('409 definition_changed')
    const { id } = await own.edit('area', { added: ['Pipe bridge'] })
    await changed(place.page, place.projectId, {
      ...{ kind: 'rename', role: 'read_only', label: everywhere('Guest') },
    })
    expect(codeIn(await own.revert(id))).toBe('409 not_latest')

    const document = await latest(place)
    const views = document['views'] as Record<string, object>
    const old = { ...document, views: { ...views, [LOG]: { ...views[LOG], filters: ['no_such'] } } }
    await forceDefinition(harness().db, place, old)
    expect(codeIn(await own.sendOptions(await own.editing('area', { added: ['x'] })))).toBe(
      '409 definition_outdated',
    )
    const sent = await own.editing('area', { added: ['x'] })
    await asOwner(harness().db, [
      ["update project set status = 'archived' where id = $1", [place.projectId]],
    ])
    expect(codeIn(await own.sendOptions(sent))).toBe('409 project_archived')
  })

  /** K66, under the lock: two people save at once, the slower one is told. */
  it('409: another definition while the request was worked out', async () => {
    const place = await readyPlace(app)
    const { manager } = await crewOf(app, harness().db, place)
    const own = designer(app, place, place)
    const sent = await own.editing('area', { closed: ['area_03'] })
    const server = pausing('select document from definition_version', async () => {
      await designer(app, place, manager).edit('area', { added: ['Pipe bridge'] })
    })
    const answer = await designer(server, place, place).sendOptions(sent)
    expect(codeIn(answer)).toBe('409 definition_changed')
    expect(await itemsOf(place, 'areas')).toMatchObject([{}, {}, { id: 'area_03' }, { order: 4 }])
    expect((await itemsOf(place, 'areas'))[2]).not.toHaveProperty('active')
  })
})

it('the log says whose options were changed, and never what one is called', () => {
  const text = log.text()
  expect(text).toContain('edit_options')
  expect(text).toContain('option_not_closable')
  expect(text).not.toMatch(/Tank|Pipe bridge|Area 0|North|Weekend|Vardiya|Butt|Lap|filled/)
  expect(text).not.toContain('table change broken')
  expect(text).not.toContain('column rejected')
})

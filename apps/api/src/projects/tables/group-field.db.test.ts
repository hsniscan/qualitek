// A field that is added to a group, over HTTP on a real database and the repository's own packages (decision 0031,
// "6b-5'in tarifi", Parça B; K81 to K83, K85, K86): it stands in every item, each with a value of its own, who gets it,
// and what is refused. What the database itself promises is in db/tests/table-group-fields.test.ts, what a company
// outside is told in outside.db.test.ts.
import type { JsonObject } from '@qualitek/definition'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadCatalog } from '../../packages/catalog.ts'
import { packagesDeps } from '../../packages/setup.ts'
import { createDbHarness, type DbHarness } from '../../test-support/db-harness.ts'
import { captureLogger } from '../../test-support/fakes.ts'
import {
  newMember,
  newParty,
  query,
  type Person,
  type Place,
} from '../../test-support/people-db.ts'
import { writtenRows } from '../../test-support/role-projects.ts'
import {
  ask,
  codeIn,
  crewOf,
  dataIn,
  designer,
  documentsOf,
  LOG,
  newWeld,
  PAINT,
  readyPlace,
  RULES,
  writer,
  type Answer,
  type Crew,
} from '../../test-support/table-projects.ts'

let h: DbHarness | undefined
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}
const log = captureLogger()
let app: Hono
let still: Place
let crew: Crew

beforeAll(async () => {
  h = await createDbHarness()
  app = h.app({ packages: packagesDeps(loadCatalog()), logger: log.logger }).app
  still = await readyPlace(app)
  crew = await crewOf(app, h.db, still)
})
afterAll(async () => {
  await h?.close()
})

const GROUP = 'sides'
const CERTIFICATE = { label: 'Certificate no', type: 'text' }
const both = (name: string): object => ({ tr: name, en: name })
const latest = async ({ projectId }: Place): Promise<JsonObject> =>
  (await documentsOf(harness().db, projectId)).at(-1) ?? {}
const rowsOf = ({ projectId }: Place): Promise<string> => writtenRows(harness().db, projectId)
interface View {
  readonly columns: readonly { readonly path: string; readonly write?: unknown }[]
}
const viewOf = async (place: Place, who: Person): Promise<View> =>
  dataIn(await ask(app, who, place.projectId, `/views/${LOG}`)) as unknown as View
const pathsOf = ({ columns }: View): readonly string[] => columns.map(({ path }) => path)

describe('a field in a group', () => {
  it('asked about, added, filled in each item by itself, and taken back while nobody wrote into it', async () => {
    const place = await readyPlace(app)
    const people = await crewOf(app, harness().db, place)
    const own = designer(app, place, place)
    const [before, untouched] = [await latest(place), await rowsOf(place)]
    const sent = await own.body(CERTIFICATE, { confirmed: false })
    const asked = await own.sendGroup(GROUP, sent)
    expect(dataIn(asked)['effect']).toMatchObject({
      ...{ kind: 'group_field', group: both('Material'), endsInstallUndo: true },
      names: [both('Side 1, Certificate no'), both('Side 2, Certificate no')],
      tables: expect.arrayContaining([both('Weld log')]) as object,
      outside: expect.arrayContaining([
        expect.objectContaining({ role: 'subcon_quality', may: ['see', 'write'] }),
      ]) as object,
    })
    expect(await rowsOf(place)).toBe(untouched)

    const answer = await own.sendGroup(GROUP, { ...sent, confirmed: true })
    expect(answer[0]).toBe(201)
    const { change } = dataIn(answer) as { change: { id: string; field: string; at: string } }
    expect(change).toMatchObject({ id: sent['id'] })
    const [, field = ''] = change.field.split('.')
    expect(change.field).toMatch(/^sides\.field_[0-9a-f]{12}$/)
    const [stored] = await query<{ impact: object }>(
      harness().db,
      'select impact from definition_patch where id = $1',
      [change.id],
    )
    expect(stored?.impact).toEqual({
      ...{
        action: 'add_column',
        view: LOG,
        type: 'weld',
        field: change.field,
        column: CERTIFICATE,
      },
    })
    const document = JSON.stringify(await latest(place))
    // the lists of the roles name it by its path
    expect(document).toContain(`"${change.field}"`)
    const undo = async (): Promise<unknown> => dataIn(await own.design())['undo']
    expect(await undo()).toEqual({
      ...{ patchId: change.id, is: 'add', label: both('Certificate no'), at: change.at },
      ...{ isUsed: false, isInGroup: true },
    })
    const again = await own.sendGroup(GROUP, { ...sent, confirmed: true })
    expect([again[0], dataIn(again)['change']]).toEqual([200, change])
    for (const [group, over] of [
      [GROUP, { column: { ...CERTIFICATE, label: 'Batch' } }],
      ['ndt', {}],
    ] as const)
      expect(codeIn(await own.sendGroup(group, { ...sent, ...over, confirmed: true }))).toBe(
        '409 conflict',
      )
    // nor is it the same as a column of that name
    const column = { ...CERTIFICATE, after: 'weld_no' }
    expect(codeIn(await own.send({ ...sent, column, confirmed: true }))).toBe('409 conflict')

    // K81: the last of each side, also a second one, and after that a third
    const second = (await own.addTo(GROUP, { label: 'Batch', type: 'number' })).field.split('.')[1]
    const paths = pathsOf(await viewOf(place, people.builder))
    for (const side of ['side_1', 'side_2'])
      expect(paths.filter((path) => path.startsWith(`${side}.`)).slice(-2)).toEqual([
        `${side}.${field}`,
        `${side}.${second ?? ''}`,
      ])

    const write = writer(app, place, people.builder)
    const weld = await newWeld(write, people.us)
    dataIn(
      await write.update('weld', weld, 1, {
        sides: { side_1: { [field]: 'C-1' }, side_2: { [field]: 'C-2' } },
      }),
    )
    const counted = async (filter: object): Promise<unknown> =>
      dataIn(await ask(app, people.builder, place.projectId, '/records/weld/count', { filter }))[
        'count'
      ]
    expect(await counted({ field: `side_1.${field}`, is: 'C-1' })).toBe(1)
    expect(await counted({ field: `side_2.${field}`, is: 'C-1' })).toBe(0)
    // the history names it as the question whether it was written does
    const rows = await query<{ path: string; item: string }>(
      harness().db,
      'select path, item from record_change where record_id = $1 and path like $2 order by item',
      [weld, `%${field}`],
    )
    expect(rows).toEqual([
      { path: change.field, item: 'side_1' },
      { path: change.field, item: 'side_2' },
    ])

    // the second one is the last change; nobody wrote into it
    const last = (await undo()) as { patchId: string }
    expect((await own.revert(last.patchId))[0]).toBe(201)
    expect(codeIn(await own.revert(change.id))).toBe('409 not_latest')
    expect(before).not.toEqual(await latest(place))
  })

  it('goes back when nobody wrote into it, and stays when somebody did', async () => {
    const place = await readyPlace(app)
    const people = await crewOf(app, harness().db, place)
    const own = designer(app, place, place)
    const write = writer(app, place, people.builder)
    const weld = await newWeld(write, people.us, { sides: { side_1: { heat_no: 'H-1' } } })
    const before = await latest(place)
    const first = await own.addTo(GROUP, { ...CERTIFICATE, type: 'choice', options: ['Yes', 'No'] })
    expect((await own.revert(first.id))[0]).toBe(201)
    expect(await latest(place)).toEqual(before)
    const { id, field } = await own.addTo(GROUP, CERTIFICATE)
    const inner = field.split('.')[1] ?? ''
    dataIn(await write.update('weld', weld, 1, { sides: { side_2: { [inner]: 'C-1' } } }))
    dataIn(await write.update('weld', weld, 2, { sides: { side_2: { [inner]: null } } }))
    expect(dataIn(await own.design())['undo']).toMatchObject({ is: 'add', isUsed: true })
    expect(codeIn(await own.revert(id))).toBe('409 column_in_use')
  })

  /** K83. */
  it('is seen and written by the role it was opened to, and by no other outside the house', async () => {
    const place = await readyPlace(app)
    const people = await crewOf(app, harness().db, place)
    const own = designer(app, place, place)
    const client = await newMember(app, harness().db, place, {
      roleKeys: ['client_qc'],
      partyId: await newParty(place, 'client'),
    })
    const guest = await newMember(app, harness().db, place, {
      roleKeys: ['read_only'],
      partyId: await newParty(place, 'client'),
    })
    const before = pathsOf(await viewOf(place, guest))
    const { field } = await own.addTo(GROUP, CERTIFICATE, [
      { role: 'subcon_quality', may: 'write' },
      { role: 'client_qc', may: 'see' },
    ])
    const inner = field.split('.')[1] ?? ''
    const path = `side_1.${inner}`
    const columnOf = async (who: Person): Promise<View['columns'][number] | undefined> =>
      (await viewOf(place, who)).columns.find((one) => one.path === path)
    expect((await columnOf(people.sub))?.write).toBeTruthy()
    expect(await columnOf(client)).toBeDefined()
    expect((await columnOf(client))?.write).toBeFalsy()
    expect(pathsOf(await viewOf(place, guest))).toEqual(before)
    const weld = await newWeld(writer(app, place, people.builder), people.us)
    const change = { sides: { side_1: { [inner]: 'C-1' } } }
    dataIn(await writer(app, place, people.sub).update('weld', weld, 1, change))
    const answer = await writer(app, place, client).update('weld', weld, 2, change)
    expect(answer[0]).toBeGreaterThanOrEqual(400)
  })
})

describe('what is refused', () => {
  const send = async (
    group: string,
    column: object,
    over: object = {},
    view = LOG,
  ): Promise<Answer> => {
    const own = designer(app, still, still)
    return own.sendGroup(group, await own.body(column, over), view)
  }
  it.each<[string, string, object, object, string]>([
    ['a place among the columns', GROUP, PAINT, {}, '400 validation_failed'],
    ['no name', GROUP, { ...CERTIFICATE, label: ' ' }, {}, '400 validation_failed'],
    ['another type', GROUP, { ...CERTIFICATE, type: 'link' }, {}, '400 validation_failed'],
    ['a group that is none', 'nothing', CERTIFICATE, {}, '400 validation_failed'],
    [
      'a role that is none',
      GROUP,
      CERTIFICATE,
      { open: [{ role: 'x', may: 'see' }] },
      '400 validation_failed',
    ],
    [
      'a field of the group in the question',
      GROUP,
      CERTIFICATE,
      { field: 'x' },
      '400 validation_failed',
    ],
    ['a name it has', GROUP, { ...CERTIFICATE, label: 'heat NO' }, {}, '409 column_name_taken'],
    ['a group the program fills in', 'ndt', CERTIFICATE, {}, '409 group_not_open'],
  ])('%s', async (_name, group, column, over, code) => {
    const untouched = await rowsOf(still)
    expect(codeIn(await send(group, column, over))).toBe(code)
    expect(await rowsOf(still)).toBe(untouched)
  })

  /** K82. */
  it('the group of a table of rules', async () => {
    expect(codeIn(await send('rates', CERTIFICATE, {}, RULES))).toBe('409 group_not_open')
  })

  /** K86. */
  it('403 whoever may not change the roles', async () => {
    const own = designer(app, still, still)
    const sent = await own.body(CERTIFICATE)
    for (const who of [crew.builder, crew.sub])
      for (const confirmed of [false, true])
        expect(
          codeIn(
            await designer(app, still, who).sendGroup(GROUP, {
              ...{ ...sent, person: who.user.id, confirmed },
            }),
          ),
        ).toBe('403 forbidden')
  })
})

it('the log never says what the field is called', () => {
  const text = log.text()
  expect(text).toContain('add_column')
  expect(text).not.toMatch(/Certificate|Batch|Paint/)
  expect(text).not.toContain('table change broken')
  expect(text).not.toContain('column rejected')
})

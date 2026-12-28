// Columns of options, of a person and of a party, over HTTP on a real database and the repository's own packages
// (decision 0031, "6b-3'ün tarifi", K44 to K48, K50, K51): what they hold and how they come and go, the roles outside
// the house they are opened to, and the list that is written for one of them. What the database takes is in
// db/tests/table-column-kinds.test.ts, what the engine lets a person open in libs/engine/tests/tables/open.test.ts, and
// what those outside are told of a column that is closed to them in outside.db.test.ts.
import { randomUUID } from 'node:crypto'
import { jsonEqual, type JsonObject } from '@qualitek/definition'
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
import { asOwner } from '../../test-support/projects.ts'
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
  PAINT,
  readyPlace,
  writer,
  type Answer,
  type Change,
  type Crew,
  type Designer,
} from '../../test-support/table-projects.ts'
import { whileWaiting } from '../../test-support/waiting.ts'

let h: DbHarness | undefined
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}
const log = captureLogger()
let app: Hono

beforeAll(async () => {
  h = await createDbHarness()
  app = h.app({ packages: packagesDeps(loadCatalog()), logger: log.logger }).app
})
afterAll(async () => {
  await h?.close()
})

const SHIFT = { ...PAINT, label: 'Shift', type: 'choice', options: ['Day', 'Night'] }
const PWHT = { ...PAINT, label: 'PWHT company', type: 'party' }
/** One name for every language of the project. */
const both = (name: string): Readonly<Record<string, string>> => ({ tr: name, en: name })
type Open = readonly { readonly role: string; readonly may: string }[]
type Role = Readonly<Record<string, unknown>>

const rowsOf = ({ projectId }: Place): Promise<string> => writtenRows(harness().db, projectId)
const latest = async ({ projectId }: Place): Promise<JsonObject> =>
  (await documentsOf(harness().db, projectId)).at(-1) as JsonObject
const listsOf = (document: JsonObject): Readonly<Record<string, { custom?: true }>> =>
  document['option_lists'] as Readonly<Record<string, { custom?: true }>>
const rolesOf = (document: JsonObject): Readonly<Record<string, Role>> =>
  document['roles'] as Readonly<Record<string, Role>>
const applied = (answer: Answer): Change => (dataIn(answer) as { change: Change }).change
const fieldsIn = ([, body]: Answer): unknown =>
  (body['error'] as { details?: { fields?: unknown } }).details?.fields
const opened = async (own: Designer, column: object, open: Open): Promise<Change> =>
  applied(await own.send(await own.body(column, { open })))

interface Scene {
  readonly place: Place
  readonly own: Designer
  readonly crew: Crew
  readonly write: ReturnType<typeof writer>
}
async function scene(): Promise<Scene> {
  const place = await readyPlace(app)
  const crew = await crewOf(app, harness().db, place)
  return {
    place,
    crew,
    own: designer(app, place, place),
    write: writer(app, place, crew.builder),
  }
}
const member = (place: Place, role: string, partyId: string): Promise<Person> =>
  newMember(app, harness().db, place, { roleKeys: [role], partyId })

interface Column {
  readonly path: string
  readonly write?: unknown
}
interface View {
  readonly columns: readonly Column[]
  readonly filters: readonly string[]
  readonly lists: Readonly<Record<string, readonly { id: string; label: object }[]>>
}
const viewOf = async (place: Place, who: Pick<Person, 'user'>): Promise<View> =>
  dataIn(await ask(app, who, place.projectId, `/views/${LOG}`)) as unknown as View
const columnIn = ({ columns }: View, field: string): Column | undefined =>
  columns.find(({ path }) => path === field)
const recordOf = async (
  place: Place,
  who: Pick<Person, 'user'>,
  id: string,
): Promise<Readonly<Record<string, unknown>>> =>
  (
    dataIn(await ask(app, who, place.projectId, `/records/weld/${id}`)) as {
      values: Readonly<Record<string, unknown>>
    }
  ).values
const historyOf = async (place: Place, who: Pick<Person, 'user'>, id: string): Promise<string> =>
  JSON.stringify(dataIn(await ask(app, who, place.projectId, `/records/weld/${id}/history`)))

describe('a column of each of the new kinds is one like any other', () => {
  /** What is written into two cells, and by which words the history tells the second. */
  interface Values {
    readonly first: string
    readonly second: string
    readonly told: string
  }
  const cases: Readonly<
    Record<string, readonly [column: object, values: (s: Scene) => Promise<Values>]>
  > = {
    'options of its own': [
      SHIFT,
      () => Promise.resolve({ first: 'option_1', second: 'option_2', told: 'Night' }),
    ],
    'options of the project': [
      { ...PAINT, label: 'Second type', type: 'choice', list: 'weld_types' },
      () => Promise.resolve({ first: 'bw', second: 'sw', told: 'sw' }),
    ],
    'a person': [
      { ...PAINT, label: 'Checked by', type: 'user' },
      ({ crew: { builder, manager } }) =>
        Promise.resolve({ first: builder.user.id, second: manager.user.id, told: manager.user.id }),
    ],
    'a party': [
      PWHT,
      async ({ place, crew: { us } }) => {
        const second = await newParty(place, 'subcontractor', 'Tavlama Taraf')
        return { first: us, second, told: 'Tavlama Taraf' }
      },
    ],
  }

  it.each(Object.keys(cases))('%s', async (name) => {
    const s = await scene()
    const { place, own, crew, write } = s
    const [column, valuesFor] = cases[name] ?? [{}, () => Promise.reject(new Error(name))]
    const { first: a, second: b, told } = await valuesFor(s)

    // Asked about, nothing is written; empty, it is taken back and leaves nothing.
    const untouched = await rowsOf(place)
    const before = await latest(place)
    const asked = await own.send(await own.body(column, { confirmed: false }))
    expect(dataIn(asked)['result']).toBe('effect')
    expect(await rowsOf(place)).toBe(untouched)
    const early = await own.add(column)
    expect(codeIn(await own.revert(early.id))).toBe('201')
    expect(jsonEqual(await latest(place), before)).toBe(true)

    // In a new row, in a cell, in the filter.
    const { id, field } = await own.add(column)
    const first = await newWeld(write, crew.us, { [field]: a })
    const second = await newWeld(write, crew.us)
    dataIn(await write.update('weld', second, 1, { [field]: b }))
    const view = await viewOf(place, crew.builder)
    expect(columnIn(view, field)?.write).toBeTruthy()
    expect(view.filters).toContain(field)
    const found = async (filter: object): Promise<readonly string[]> => {
      const body = { view: LOG, columns: [field], filter }
      const page = await ask(app, crew.builder, place.projectId, '/records/weld/query', body)
      return (dataIn(page) as { rows: readonly { id: string }[] }).rows.map((row) => row.id)
    }
    expect(await found({ field, is: a })).toEqual([first])
    expect(await found({ field, is: b })).toEqual([second])
    expect(await historyOf(place, crew.builder, second)).toContain(told)

    // Under another name, away and back: what was written stays.
    const values = (await recordOf(place, crew.builder, second))[field]
    expect(values).toBeTruthy()
    expect(codeIn(await own.revert(id))).toBe('409 column_in_use')
    await own.rename(field, 'Renamed')
    await own.archive(field)
    expect(columnIn(await viewOf(place, crew.builder), field)).toBeUndefined()
    expect(await recordOf(place, crew.builder, second)).not.toHaveProperty(field)
    const { id: back } = await own.restore(field)
    expect(columnIn(await viewOf(place, crew.builder), field)).toEqual({
      ...columnIn(view, field),
      ...{ label: both('Renamed'), name: both('Renamed') },
    })
    expect((await recordOf(place, crew.builder, second))[field]).toEqual(values)
    expect(codeIn(await own.revert(back))).toBe('201')
    await own.restore(field)
    expect((await recordOf(place, crew.builder, second))[field]).toEqual(values)
  })

  it('a value that is none of the options, no person and no party is refused', async () => {
    const { crew, own, write } = await scene()
    const weld = await newWeld(write, crew.us)
    for (const [column, wrong] of [
      [SHIFT, 'Night'],
      [{ ...PAINT, label: 'Checked by', type: 'user' }, randomUUID()],
      [PWHT, randomUUID()],
    ] as const) {
      const { field } = await own.add(column)
      expect((await write.update('weld', weld, 1, { [field]: wrong }))[0]).toBeGreaterThanOrEqual(
        400,
      )
    }
  })
})

describe('the lists a column can be given', () => {
  it('are those of the project this table may name, as they are written', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    const { lists } = dataIn(await own.design()) as {
      lists: readonly { id: string; label: object; options: readonly object[] }[]
    }
    // counted by hand in the ready packages: the weld log names 37, and none of the tasks
    expect(lists).toHaveLength(37)
    const ids = lists.map(({ id }) => id)
    expect(ids).toContain('weld_types')
    expect(ids).not.toContain('task_priorities')
    const document = (await latest(place))['option_lists'] as Readonly<
      Record<string, { label: object; items: readonly { label: object }[] }>
    >
    for (const { id, label, options } of lists) {
      expect(label, id).toEqual(document[id]?.label)
      expect(options, id).toEqual(document[id]?.items.map((item) => item.label))
    }
  })

  /** K48. */
  it('are not the one of another column, which is told of nowhere and stays while its column is away', async () => {
    const { place, own, crew, write } = await scene()
    const before = await latest(place)
    const { id, field } = await opened(own, SHIFT, [{ role: 'subcon_quality', may: 'write' }])
    const weld = await newWeld(write, crew.us)
    const added = Object.entries(listsOf(await latest(place))).filter(
      ([list]) => !Object.hasOwn(listsOf(before), list),
    )
    const [list] = added.map(([name]) => name)
    expect(added).toEqual([
      [
        expect.stringMatching(/^list_[0-9a-f]{12}$/),
        {
          label: both('Shift'),
          ...{ module: 'weld_log', custom: true },
          items: [
            { id: 'option_1', label: both('Day') },
            { id: 'option_2', label: both('Night') },
          ],
        },
      ],
    ])
    const offered = JSON.stringify(dataIn(await own.design())['lists'])
    expect(offered).not.toContain(list)
    expect(offered).not.toContain('Shift')
    // nor can it be asked for by its name
    const again = { ...PAINT, label: 'Second', type: 'choice', list }
    const refused = await own.send(await own.body(again, { confirmed: false }))
    expect([codeIn(refused), fieldsIn(refused)]).toEqual([
      '400 validation_failed',
      [{ field: 'list', rule: 'enum' }],
    ])

    // The column is called otherwise by now, and something else was done since: the old name is nobody's business.
    dataIn(await write.update('weld', weld, 1, { [field]: 'option_2' }))
    await own.rename(field, 'Turn')
    await own.add()
    const answers = async (who: Pick<Person, 'user'>): Promise<string> => {
      const paths: readonly (readonly [string, object?])[] = [
        [`/views/${LOG}`],
        ['/views/fitup_submit_grid'],
        [`/records/weld/${weld}`],
        [`/records/weld/${weld}/history`],
        ['/operations'],
        ['/records/weld/query', { view: LOG, columns: ['weld_no', field] }],
        [''],
      ]
      const all: Answer[] = []
      for (const [path, body] of paths) all.push(await ask(app, who, place.projectId, path, body))
      expect(all.map(codeIn)).toEqual(all.map(() => '200'))
      return JSON.stringify(all)
    }
    for (const who of [place, crew.builder, crew.sub]) {
      const heard = await answers(who)
      expect(heard).toContain('Turn')
      expect(heard).toContain('Night')
      expect(heard).not.toContain('Shift')
    }
    const panel = [await own.design(), await own.column(field), await own.archived()]
    expect(JSON.stringify(panel)).not.toContain('Shift')

    await own.archive(field)
    expect(listsOf(await latest(place))).toHaveProperty([list ?? ''])
    expect(JSON.stringify([await own.design(), await own.archived()])).not.toContain('Shift')
    await own.restore(field)
    expect((await recordOf(place, crew.sub, weld))[field]).toBe('option_2')
    expect(codeIn(await own.revert(id))).toBe('409 not_latest')
  })
})

describe('a role outside the house', () => {
  /** K45, K46: what each of them is told and may do. */
  it('sees or writes the column it was opened, and the others hear nothing', async () => {
    const { place, own, crew, write } = await scene()
    const asked = await own.send(await own.body(PWHT, { confirmed: false }))
    const { outside } = (
      dataIn(asked) as {
        effect: { outside: readonly { role: string; reach: string; may: unknown; gets: string }[] }
      }
    ).effect
    // By hand, from the roles of the ready packages.
    expect(
      Object.fromEntries(outside.map(({ role, reach, may, gets }) => [role, [reach, may, gets]])),
    ).toEqual({
      subcon_quality: ['own', ['see', 'write'], 'nothing'],
      client_qc: ['all', ['see'], 'nothing'],
      third_party: ['assigned', ['see'], 'nothing'],
      read_only: ['all', ['see'], 'nothing'],
      ndt_contractor: ['own', ['see'], 'nothing'],
    })
    const other = await newParty(place, 'subcontractor')
    const client = await member(place, 'client_qc', await newParty(place, 'client'))
    const guest = await member(place, 'read_only', await newParty(place, 'client'))
    const people = { sub: crew.sub, client, guest }
    const before = await Promise.all(Object.values(people).map((who) => viewOf(place, who)))
    const roles = rolesOf(await latest(place))

    const { field } = await opened(own, SHIFT, [
      { role: 'subcon_quality', may: 'write' },
      { role: 'client_qc', may: 'see' },
      { role: 'ndt_contractor', may: 'see' },
    ])
    // K50: nothing else of any role is another one.
    const now = rolesOf(await latest(place))
    const withField = (role: string, list: string): Role => {
      const all = (roles[role]?.[list] ?? {}) as Readonly<Record<string, readonly string[]>>
      return { [list]: { ...all, weld: [...(all['weld'] ?? []), field] } }
    }
    expect(now).toEqual({
      ...roles,
      client_qc: { ...roles['client_qc'], ...withField('client_qc', 'readonly_fields') },
      ndt_contractor: {
        ...roles['ndt_contractor'],
        ...withField('ndt_contractor', 'readonly_fields'),
        ...withField('ndt_contractor', 'visible_fields'),
      },
      ...Object.fromEntries(
        ['third_party', 'read_only', 'client_commissioning'].map((role) => [
          role,
          { ...roles[role], ...withField(role, 'hidden_fields') },
        ]),
      ),
    })

    const [sub, seen, closed] = await Promise.all(
      Object.values(people).map((who) => viewOf(place, who)),
    )
    expect(columnIn(sub as View, field)?.write).toBeTruthy()
    expect(columnIn(seen as View, field)).toBeDefined()
    expect(columnIn(seen as View, field)?.write).toBeFalsy()
    const paths = (view: View | undefined): readonly string[] =>
      view?.columns.map(({ path }) => path) ?? []
    expect(paths(closed)).toEqual(paths(before[2]))
    // and those it is open to see that one more and no other
    for (const [i, view] of [sub, seen].entries())
      expect(paths(view).filter((path) => path !== field)).toEqual(paths(before[i]))

    const mine = await newWeld(write, crew.us)
    const theirs = await newWeld(write, other)
    const as = (who: Person, id: string, version: number, value: string): Promise<Answer> =>
      writer(app, place, who).update('weld', id, version, { [field]: value })
    dataIn(await as(crew.sub, mine, 1, 'option_1'))
    expect((await recordOf(place, client, mine))[field]).toBe('option_1')
    expect(await recordOf(place, guest, mine)).not.toHaveProperty(field)
    // no further than its records, and as with one that is not there
    const missing = await as(crew.sub, randomUUID(), 1, 'option_1')
    expect(await as(crew.sub, theirs, 1, 'option_1')).toEqual(missing)
    expect((await as(client, mine, 2, 'option_2'))[0]).toBeGreaterThanOrEqual(400)

    // Months later somebody lets the client change the welds: this column stays as it was opened.
    const document = await latest(place)
    const { client_qc } = now
    const records = client_qc?.['records'] as Readonly<Record<string, readonly string[]>>
    const changes = { ...records, weld: [...(records['weld'] ?? []), 'update'] }
    await forceDefinition(harness().db, place, {
      ...document,
      roles: { ...now, client_qc: { ...client_qc, records: changes } },
    })
    const update = (changesOf: object): Promise<Answer> =>
      writer(app, place, client).update('weld', mine, 2, changesOf)
    expect((await update({ [field]: 'option_2' }))[0]).toBeGreaterThanOrEqual(400)
    expect(codeIn(await update({ size_inch: 4 }))).toBe('200')
    expect((await recordOf(place, client, mine))[field]).toBe('option_1')
  })

  /** K50. */
  it('sees no other record by a party in the column', async () => {
    const { place, own, crew, write } = await scene()
    const { field } = await opened(own, PWHT, [{ role: 'subcon_quality', may: 'write' }])
    const other = await newParty(place, 'subcontractor')
    const mine = await newWeld(write, crew.us)
    const theirs = await newWeld(write, other)
    const parties = (): Promise<unknown> =>
      query(
        harness().db,
        `select id, party_id, second_party_id, created_party_id from record
          where project_id = $1 order by id`,
        [place.projectId],
      )
    const seen = async (): Promise<unknown> => {
      const body = { view: LOG, columns: ['weld_no'] }
      const page = await ask(app, crew.sub, place.projectId, '/records/weld/query', body)
      return (dataIn(page) as { rows: readonly { id: string }[] }).rows.map(({ id }) => id)
    }
    const before = [await parties(), await seen()]
    expect(before[1]).toEqual([mine])
    dataIn(await write.update('weld', theirs, 1, { [field]: crew.us }))
    dataIn(await write.update('weld', mine, 1, { [field]: other }))
    expect([await parties(), await seen()]).toEqual(before)
    const path = `/records/weld/${theirs}`
    expect(codeIn(await ask(app, crew.sub, place.projectId, path))).toBe('404 not_found')
  })
})

describe('what cannot be opened', () => {
  const OPEN = [{ field: 'open', rule: 'enum' }]
  const refusedOpen = ['400 validation_failed', OPEN]
  const told = (answer: Answer): unknown => [codeIn(answer), fieldsIn(answer)]

  /** K47: one answer, whatever is wrong with it. */
  it('writing for a role that writes nothing, a role of the house, one that is not told of the records', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    const untouched = await rowsOf(place)
    const see = (role: string): Open => [{ role, may: 'see' }]
    for (const open of [
      ...['client_qc', 'read_only', 'third_party', 'ndt_contractor'].map((role) => [
        { role, may: 'write' },
      ]),
      ...['client_commissioning', 'qc_engineer', 'project_manager', 'nobody', ''].map(see),
      [...see('client_qc'), ...see('client_qc')],
      [...see('client_qc'), { role: 'client_qc', may: 'write' }],
      [...see('client_qc'), ...see('nobody')],
    ])
      expect(told(await own.send(await own.body(SHIFT, { open }))), JSON.stringify(open)).toEqual(
        refusedOpen,
      )
    expect(await rowsOf(place)).toBe(untouched)
  })

  it.each<[string, unknown]>([
    ['a name alone', ['client_qc']],
    ['no list', { client_qc: 'see' }],
    ['null', null],
    ['no role', [{ may: 'see' }]],
    ['another word', [{ role: 'client_qc', may: 'delete' }]],
    ['something more', [{ role: 'client_qc', may: 'see', party: 'x' }]],
  ])('nor is it understood: %s', async (_name, open) => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    expect(told(await own.send(await own.body(SHIFT, { open })))).toEqual([
      '400 validation_failed',
      [{ field: 'open', rule: 'invalid' }],
    ])
  })

  it('anything by the question: it says what can be opened', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    for (const open of [[], [{ role: 'client_qc', may: 'see' }]])
      expect(told(await own.send(await own.body(SHIFT, { open, confirmed: false })))).toEqual([
        '400 validation_failed',
        [{ field: 'open', rule: 'invalid' }],
      ])
  })

  /** A project whose adviser, of the client's company, may change the tables as the manager of the house may. */
  const advised = async (): Promise<Scene & { readonly adviser: Person }> => {
    const s = await scene()
    const document = await latest(s.place)
    const roles = rolesOf(document)
    const manager = roles['project_manager']
    const label = both('Adviser')
    await forceDefinition(harness().db, s.place, {
      ...document,
      roles: {
        ...roles,
        adviser: { ...manager, party_kind: 'client', label },
        // writes the welds and manages the people: a role with power
        site_office: { ...manager, party_kind: 'subcontractor', definition: 'none', label },
      },
    })
    const adviser = await member(s.place, 'adviser', await newParty(s.place, 'client'))
    return { ...s, adviser }
  }

  it('by the manager of another company: not to their own role, nor to any that gets what they have not', async () => {
    const { place, adviser } = await advised()
    const own = designer(app, place, adviser)
    const asked = await own.send(await own.body(PWHT, { confirmed: false }))
    const { outside } = (
      dataIn(asked) as { effect: { outside: readonly { role: string; may: unknown }[] } }
    ).effect
    expect(outside.map(({ role }) => role)).toContain('adviser')
    for (const { role, may } of outside) expect(may, role).toEqual([])
    const untouched = await rowsOf(place)
    for (const role of ['adviser', 'site_office', 'subcon_quality', 'client_qc'])
      for (const may of ['see', 'write'])
        expect(told(await own.send(await own.body(PWHT, { open: [{ role, may }] }))), role).toEqual(
          refusedOpen,
        )
    expect(await rowsOf(place)).toBe(untouched)
    // without that they add it, and do not see it themselves
    const { field } = await own.add(PWHT)
    expect(columnIn(await viewOf(place, adviser), field)).toBeUndefined()
  })

  it('by a manager of the house: to a role with power', async () => {
    const { place, own, crew } = await advised()
    const mine = designer(app, place, crew.manager)
    const open: Open = [{ role: 'site_office', may: 'write' }]
    expect(told(await mine.send(await mine.body(PWHT, { open })))).toEqual(refusedOpen)
    // the owner of the account may
    expect(codeIn(await own.send(await own.body(PWHT, { open })))).toBe('201')
  })

  it('by somebody who has another role when the lock comes', async () => {
    const { place, crew } = await advised()
    const own = designer(app, place, crew.manager)
    const open: Open = [{ role: 'subcon_quality', may: 'write' }]
    const roleNow = (roleKeys: readonly string[]): readonly [string, unknown[]] => [
      'update project_member set role_keys = $3 where project_id = $1 and user_id = $2',
      [place.projectId, crew.manager.user.id, roleKeys],
    ]
    /** Sent by a manager of the house, who is the adviser before the lock is given. */
    const during = async (sent: object): Promise<Answer> => {
      await asOwner(harness().db, [roleNow(['project_manager'])])
      const [answer] = await whileWaiting(
        harness().db,
        place.projectId,
        () => [own.send(sent)],
        (client) => client.query(...roleNow(['adviser'])),
      )
      if (answer === undefined) throw new Error('no answer')
      return answer
    }
    const sent = await own.body(PWHT, { open })
    const untouched = await latest(place)
    expect(told(await during(sent))).toEqual(refusedOpen)
    expect(await latest(place)).toEqual(untouched)
    // What opens nothing goes through all the same, and the refused one does when the role is back.
    await asOwner(harness().db, [roleNow(['project_manager'])])
    expect(codeIn(await own.send(sent))).toBe('201')
    expect(codeIn(await during(await own.body(SHIFT)))).toBe('201')
  })
})

/** K51. */
describe('the same request again', () => {
  const see = { role: 'client_qc', may: 'see' }
  const write = { role: 'subcon_quality', may: 'write' }

  it('one that says nothing of other companies is the one of before', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    const sent = await own.body(SHIFT)
    const first = applied(await own.send(sent))
    const [stored] = await query<{ impact: object }>(
      harness().db,
      'select impact from definition_patch where id = $1',
      [first.id],
    )
    expect(stored?.impact).toEqual({
      ...{ action: 'add_column', view: LOG, type: 'weld', field: first.field, column: SHIFT },
    })
    for (const same of [sent, { ...sent, open: [] }]) {
      const again = await own.send(same)
      expect([again[0], applied(again)]).toEqual([200, first])
    }
    expect(codeIn(await own.send({ ...sent, open: [see] }))).toBe('409 conflict')
  })

  it('is told by what is opened as well, in whichever order', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    const sent = await own.body(SHIFT, { open: [write, see] })
    const first = applied(await own.send(sent))
    const written = await rowsOf(place)
    const again = await own.send({ ...sent, open: [see, write] })
    expect([again[0], applied(again)]).toEqual([200, first])
    const silent = Object.fromEntries(Object.entries(sent).filter(([key]) => key !== 'open'))
    for (const other of [
      silent,
      { ...sent, open: [] },
      { ...sent, open: [see] },
      { ...sent, open: [see, { ...write, may: 'see' }] },
      { ...sent, open: [{ ...see, role: 'read_only' }, write] },
      { ...sent, column: { ...SHIFT, options: ['Day', 'Late'] } },
    ])
      expect(codeIn(await own.send(other)), JSON.stringify(other)).toBe('409 conflict')
    expect(await rowsOf(place)).toBe(written)
  })

  it('two clicks give one column', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    const sent = await own.body(SHIFT, { open: [see] })
    const answers = await Promise.all([own.send(sent), own.send(sent)])
    expect(answers.map(([status]) => status).toSorted()).toEqual([200, 201])
    expect(applied(answers[0])).toEqual(applied(answers[1]))
    expect(await documentsOf(harness().db, place.projectId)).toHaveLength(2)
  })
})

describe('the log', () => {
  it('never says what a column or its options are called', () => {
    const text = log.text()
    expect(text).toContain('table change')
    expect(text).not.toMatch(/Shift|PWHT|Night/)
    expect(text).not.toContain('table change broken')
    expect(text).not.toContain('column rejected')
  })
})

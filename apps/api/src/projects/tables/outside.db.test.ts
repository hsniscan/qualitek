// What somebody of another company is told of a column that was added (decision 0031 §4, K7): nothing,
// by none of the answers the database works out. libs/engine/tests/tables/outside-random.test.ts asks
// the same of everything that is worked out in memory. Each is asked for the column and for one that
// never was: the two answers are the same letter by letter. On a real database, with the ready packages.
import { randomUUID } from 'node:crypto'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadCatalog } from '../../packages/catalog.ts'
import { packagesDeps } from '../../packages/setup.ts'
import { createDbHarness, type DbHarness } from '../../test-support/db-harness.ts'
import { newMember, newParty, type Person, type Place } from '../../test-support/people-db.ts'
import {
  ask,
  codeIn,
  crewOf,
  dataIn,
  designer,
  LOG,
  newWeld,
  readyPlace,
  writer,
  type Answer,
  type Change,
  type Crew,
} from '../../test-support/table-projects.ts'

let h: DbHarness | undefined
let app: Hono
let place: Place
let crew: Crew
let column: Change
/** Of the party of `sub`; the column holds SECRET, was changed once and emptied in a second one. */
let weld: string
/** The operations that wrote nothing but the column. */
let told: readonly string[]
const NEVER = 'field_ffffffffffff'
const SECRET = 'gizlisoz'

/** Those outside the house, with a role that reads the welds of `us` or of everybody. */
let outside: Readonly<Record<string, Person>>

beforeAll(async () => {
  h = await createDbHarness()
  app = h.app({ packages: packagesDeps(loadCatalog()) }).app
  const { db } = h
  place = await readyPlace(app)
  crew = await crewOf(app, db, place)
  const [client, staff] = [
    await newParty(place, 'client'),
    await newParty(place, 'main_contractor', 'Ana Taraf'),
  ]
  const member = (role: string, partyId: string): Promise<Person> =>
    newMember(app, db, place, { roleKeys: [role], partyId })
  outside = {
    subcontractor: crew.sub,
    client: await member('client_qc', client),
    // of the house by party, and still the role may be given to anybody
    'read only': await member('read_only', staff),
  }
  column = await designer(app, place, place).add()
  const write = writer(app, place, crew.builder)
  weld = await newWeld(write, crew.us, { size_inch: 3 })
  const { field } = column
  const wrote = [
    await write.update('weld', weld, 1, { [field]: SECRET }),
    await write.update('weld', weld, 2, { [field]: `${SECRET}2` }),
  ]
  told = wrote.map((answer) => (dataIn(answer) as { operationId: string }).operationId)
})
afterAll(async () => {
  await h?.close()
})

const as = (who: Person, path: string, body?: object): Promise<Answer> =>
  ask(app, who, place.projectId, path, body)
/** The answer about the column in the words of the answer about one that never was. */
const asIfNever = (answer: Answer): unknown =>
  JSON.parse(JSON.stringify(answer).replaceAll(column.field, NEVER))

/** What is asked with the name of a field. */
const QUESTIONS: Readonly<
  Record<string, readonly [path: string, body: (field: string) => object]>
> = {
  'its values in a list': ['/records/weld/query', (field) => ({ columns: ['weld_no', field] })],
  'the order by it': ['/records/weld/query', (field) => ({ sort: [{ field }] })],
  'a filter by it': ['/records/weld/query', (field) => ({ filter: { field, is: SECRET } })],
  'a filter by its being empty': [
    '/records/weld/query',
    (field) => ({ filter: { field, is_not: null } }),
  ],
  'how many have it': ['/records/weld/count', (field) => ({ filter: { field, is_not: null } })],
  'how many of the table have it': [
    '/records/weld/count',
    (field) => ({ view: LOG, filter: { field, is: SECRET } }),
  ],
  'what a filter can be set to': ['/records/weld/options', (field) => ({ field, for: 'filter' })],
  'what can be written into it': [
    '/records/weld/options',
    (field) => ({ field, for: 'write', search: 'g' }),
  ],
  'what a text in it is': [
    '/records/weld/options',
    (field) => ({ field, for: 'write', resolve: [{ text: SECRET }] }),
  ],
}

describe('somebody of another company', () => {
  const people = ['subcontractor', 'client', 'read only'] as const
  const cases = people.flatMap((who) =>
    Object.keys(QUESTIONS).map((question) => [who, question] as const),
  )

  it.each(cases)('%s asks for %s: as of a column that never was', async (who, question) => {
    const [path, body] = QUESTIONS[question] ?? ['', () => ({})]
    const person = outside[who] as Person
    const answer = await as(person, path, body(column.field))
    expect(asIfNever(answer)).toEqual(await as(person, path, body(NEVER)))
    expect(JSON.stringify(answer)).not.toMatch(/Paint|gizlisoz/)
    // Not vacuous: whoever sees the column is told something else.
    expect(asIfNever(await as(crew.builder, path, body(column.field)))).not.toEqual(
      await as(crew.builder, path, body(NEVER)),
    )
  })

  it.each(people)(
    '%s: the table, the record, its history, the operations, the search',
    async (who) => {
      const person = outside[who] as Person
      const answers: readonly (readonly [string, object?])[] = [
        ['/views/weld_log_grid'],
        ['/views/ndt_log_grid'],
        ['/records/weld/query', { view: LOG, columns: ['weld_no', 'size_inch'] }],
        [`/records/weld/${weld}`],
        [`/records/weld/${weld}/history`],
        ['/operations'],
        ['/record-search', { text: SECRET }],
        [''],
      ]
      const hidden = [column.field, 'Paint', SECRET, column.id, column.versionId, ...told]
      for (const [path, body] of answers) {
        const answer = await as(person, path, body)
        expect(codeIn(answer), path).toBe('200')
        const text = JSON.stringify(answer)
        expect(
          hidden.filter((word) => text.includes(word)),
          path,
        ).toEqual([])
      }
      // Not vacuous either: the same record, and an operation of it, are told.
      const read = dataIn(await as(person, `/records/weld/${weld}`)) as { values: object }
      expect(read.values).toMatchObject({ size_inch: 3 })
      const seen = JSON.stringify(await as(crew.builder, `/records/weld/${weld}/history`))
      expect([column.field, SECRET, ...told].filter((word) => !seen.includes(word))).toEqual([])
      const done = JSON.stringify(await as(crew.builder, '/operations'))
      expect(told.filter((id) => !done.includes(id))).toEqual([])
    },
  )

  it('writes into it as into a field that is not there, and undoes nothing of it', async () => {
    const write = writer(app, place, crew.sub)
    const change = (field: string): Promise<Answer> =>
      write.update('weld', weld, 3, { [field]: 'x' })
    const answer = await change(column.field)
    expect(answer[0]).toBeGreaterThanOrEqual(400)
    expect(asIfNever(answer)).toEqual(await change(NEVER))
    const undo = (id: string): Promise<Answer> =>
      as(crew.sub, `/operations/${id}/revert`, {
        ...{ requestId: randomUUID(), person: crew.sub.user.id },
      })
    expect(await undo(told[1] ?? '')).toEqual(await undo(randomUUID()))
  })

  it('is not given the panel, whatever is asked of it', async () => {
    for (const person of Object.values(outside)) {
      const own = designer(app, place, person)
      expect(codeIn(await own.design())).toBe('403 forbidden')
      expect(await own.revert(column.id)).toEqual(await own.revert(randomUUID()))
      const { id } = person.user
      for (const field of [column.field, 'weld_no', NEVER]) {
        const page = `/views/${LOG}/columns/${field}?person=${id}&baseVersionId=${column.versionId}`
        expect(codeIn(await as(person, page))).toBe('403 forbidden')
        const asked = { id: randomUUID(), person: id, baseVersionId: column.versionId, field }
        const sent = { ...asked, label: 'Coating', confirmed: false }
        expect(codeIn(await own.sendName(sent))).toBe('403 forbidden')
        for (const way of ['sendArchive', 'sendRestore'] as const)
          expect(codeIn(await own[way]({ ...asked, confirmed: false }))).toBe('403 forbidden')
      }
      expect(codeIn(await own.archived())).toBe('403 forbidden')
    }
  })

  /** Last: the others ask about the column under its first name (decision 0031, 6b-2, K30). */
  it('hears neither its new name nor its old one when it is called otherwise', async () => {
    const own = designer(app, place, place)
    const paths = ['/views/weld_log_grid', `/records/weld/${weld}`, `/records/weld/${weld}/history`]
    const heard = async (person: Person): Promise<string> =>
      JSON.stringify(
        await Promise.all([...paths, '/operations', ''].map((path) => as(person, path))),
        // of the table alone it is told that the definition is another one
        (key, value: unknown) => (key === 'stamp' ? null : value),
      )
    const people = Object.values(outside)
    const before = await Promise.all(people.map(heard))
    const { id, versionId } = await own.rename(column.field, 'Coating')
    const after = await Promise.all(people.map(heard))
    expect(after).toEqual(before)
    for (const text of after)
      for (const word of ['Coating', 'Paint', column.field, id, versionId])
        expect(text).not.toContain(word)
    expect(await heard(crew.builder)).toContain('Coating')
  })
  /**
   * After that (6b-2, Adım 6): two columns are taken away and come back. One was closed to all of them, the other is
   * of the packages and was open to them.
   */
  it('hears nothing of a column that is taken away, and of one that is back what it heard before', async () => {
    const own = designer(app, place, place)
    const [OPEN, WAS_OPEN] = ['noi_no', 'acikti']
    const written = dataIn(
      await writer(app, place, crew.builder).update('weld', weld, 3, { [OPEN]: WAS_OPEN }),
    ) as { operationId: string }
    const columns = [column.field, OPEN]
    const asked = (field: string): readonly (readonly [string, object?])[] => [
      ['/views/weld_log_grid'],
      ['/views/fitup_submit_grid'],
      ['/records/weld/query', { view: LOG, columns: ['weld_no', 'size_inch'] }],
      [`/records/weld/${weld}`],
      [`/records/weld/${weld}/history`],
      ['/operations'],
      ['/record-search', { text: WAS_OPEN }],
      [''],
      ...Object.values(QUESTIONS).map(([path, body]) => [path, body(field)] as const),
      ['/records/weld/query', { columns: ['weld_no', field] }],
      ['/records/weld/query', { filter: { field, is: WAS_OPEN } }],
    ]
    const heard = async (person: Person, field: string): Promise<readonly string[]> => {
      const all: string[] = []
      for (const [path, body] of asked(field)) {
        const answer = await as(person, path, body)
        all.push(JSON.stringify(answer, (key, v: unknown) => (key === 'stamp' ? null : v)))
      }
      return all
    }
    const everybody = Object.entries(outside)
    const before = new Map<string, readonly string[]>()
    for (const [who, person] of everybody)
      for (const field of columns) before.set(`${who} ${field}`, await heard(person, field))
    // Not vacuous: each of them read the open one.
    for (const [who] of everybody)
      expect(before.get(`${who} ${OPEN}`)?.join(), who).toContain(WAS_OPEN)

    const gone = [await own.archive(column.field), await own.archive(OPEN)]
    const words = [
      ...[WAS_OPEN, SECRET, 'Paint', 'Coating', 'NOI no', 'archived', written.operationId],
      ...gone.flatMap(({ id, versionId }) => [id, versionId]),
    ]
    for (const [who, person] of everybody) {
      for (const field of columns) {
        const answers = await heard(person, field)
        // asked for by its name: as of one that never was
        const never = await heard(person, NEVER)
        expect(
          answers.map((one) => one.replaceAll(field, NEVER)),
          `${who} ${field}`,
        ).toEqual(never)
        for (const word of words) expect(answers.join(), `${who} ${word}`).not.toContain(word)
      }
      // and unasked its name is nowhere
      expect((await heard(person, NEVER)).join(), who).not.toMatch(
        new RegExp(columns.join('|'), 'u'),
      )
      expect(codeIn(await designer(app, place, person).archived())).toBe('403 forbidden')
    }

    await own.restore(OPEN)
    await own.restore(column.field)
    for (const [who, person] of everybody)
      for (const field of columns)
        expect(await heard(person, field), `${who} ${field}`).toEqual(before.get(`${who} ${field}`))
  })
})

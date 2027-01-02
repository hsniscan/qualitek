// What somebody of another company is told of a column that was added (decision 0031 §4, K7): nothing,
// by none of the answers the database works out. libs/engine/tests/tables/outside-random.test.ts asks
// the same of everything that is worked out in memory. Each is asked for the column and for one that
// never was: the two answers are the same letter by letter. On a real database, with the ready packages.
import { randomUUID } from 'node:crypto'
import type { CardLayout, JsonObject } from '@qualitek/definition'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadCatalog } from '../../packages/catalog.ts'
import { packagesDeps } from '../../packages/setup.ts'
import { createDbHarness, type DbHarness } from '../../test-support/db-harness.ts'
import { boxOf, cardDesigner, hide, intoNewBox } from '../../test-support/card-projects.ts'
import { newMember, newParty, type Person, type Place } from '../../test-support/people-db.ts'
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
  type Layout,
} from '../../test-support/table-projects.ts'

let h: DbHarness | undefined
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}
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
        ['/cards/weld'],
        [`/records/weld/${weld}/linked`],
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
        const options = { names: [], added: ['Yeni'], closed: ['bw'], opened: [] }
        for (const confirmed of [false, true])
          expect(codeIn(await own.sendOptions({ ...asked, ...options, confirmed }))).toBe(
            '403 forbidden',
          )
        const places = { names: [], added: [], removesLast: true }
        for (const confirmed of [false, true])
          expect(codeIn(await own.sendPlaces({ ...asked, ...places, confirmed }))).toBe(
            '403 forbidden',
          )
      }
      const page = `/views/${LOG}/columns/welders?person=${id}&baseVersionId=${column.versionId}`
      expect(codeIn(await as(person, page))).toBe('403 forbidden')
      const inner = { id: randomUUID(), person: id, baseVersionId: column.versionId }
      for (const group of ['sides', 'ndt', 'nowhere'])
        for (const confirmed of [false, true])
          expect(
            codeIn(
              await own.sendGroup(group, {
                ...{ ...inner, column: { label: 'Yeni', type: 'text' }, confirmed },
              }),
            ),
          ).toBe('403 forbidden')
      expect(codeIn(await own.archived())).toBe('403 forbidden')
    }
  })

  /** Last: the others ask about the column under its first name (decision 0031, 6b-2, K30). */
  it('hears neither its new name nor its old one when it is called otherwise', async () => {
    const own = designer(app, place, place)
    const paths = [
      '/views/weld_log_grid',
      '/cards/weld',
      `/records/weld/${weld}`,
      `/records/weld/${weld}/linked`,
      `/records/weld/${weld}/history`,
    ]
    const heard = async (person: Person): Promise<string> => {
      const answers: unknown[] = []
      // one after the other: a person has only so many readings at a time
      for (const path of [...paths, '/operations', '']) answers.push(await as(person, path))
      // of the table alone it is told that the definition is another one
      return JSON.stringify(answers, (key, value: unknown) => (key === 'stamp' ? null : value))
    }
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
      ['/cards/weld'],
      [`/records/weld/${weld}/linked`],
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

  /**
   * K41 (6b-6). The arrangement for everybody names columns that are closed to them, and one that was taken away. The
   * same arrangement without these names is put in its place: they hear the same.
   */
  it('hears of an arrangement nothing by which it names what is closed to them or taken away', async () => {
    const own = designer(app, place, place)
    const GONE = 'noi_no'
    const { columns } = dataIn(await own.design())['layout'] as Layout
    const paths = columns.flatMap(({ path, frozen }) => (frozen === true ? [] : [path]))
    const names = [column.field, GONE, 'wps']
    // the closed one first, the one that goes behind it: neither has a neighbour of before
    const order = [...names, ...paths.filter((path) => !names.includes(path))]
    await own.arrange({ order, hidden: names })
    await own.archive(GONE)
    const heard = async (person: Person): Promise<string> => {
      const asked: readonly (readonly [string, object?])[] = [
        [`/views/${LOG}`],
        ['/views/fitup_submit_grid'],
        [''],
        ['/operations'],
        ['/records/weld/query', { view: LOG, columns: ['weld_no', 'size_inch'] }],
        [`/records/weld/${weld}`],
        ['/cards/weld'],
        [`/records/weld/${weld}/linked`],
        [`/records/weld/${weld}/history`],
        ...Object.values(QUESTIONS).map(([at, body]) => [at, body(NEVER)] as const),
      ]
      const all: Answer[] = []
      for (const [path, body] of asked) all.push(await as(person, path, body))
      return JSON.stringify(all, (key, value: unknown) => (key === 'stamp' ? null : value))
    }
    const people = Object.values(outside)
    const told = await Promise.all(people.map(heard))
    const document = (await documentsOf(harness().db, place.projectId)).at(-1) as JsonObject
    const views = document['views'] as Readonly<Record<string, JsonObject>>
    const { id, ...lists } = views[LOG]?.['layout'] as Readonly<Record<string, string[]>>
    expect(lists['order']).toEqual(expect.arrayContaining(names))
    expect(lists['hidden']).toEqual(expect.arrayContaining(names))
    const isOpen = (path: string): boolean => path !== column.field && path !== GONE
    const without = {
      ...{ id, order: lists['order']?.filter(isOpen), hidden: lists['hidden']?.filter(isOpen) },
    }
    await forceDefinition(harness().db, place, {
      ...document,
      views: { ...views, [LOG]: { ...views[LOG], layout: without } },
    } as unknown as JsonObject)
    expect(await Promise.all(people.map(heard))).toEqual(told)
    for (const text of told) {
      for (const name of [column.field, GONE, 'Coating', 'NOI no']) expect(text).not.toContain(name)
      // Not vacuous: the one they do see starts hidden for them as well, and the table says which arrangement it is.
      expect(text).toContain('"path":"wps"')
      expect(text).toContain(`"layout":"${String(id)}"`)
    }
    // and whoever sees the closed one hears of it
    expect(await heard(crew.builder)).toContain(column.field)
  })

  /**
   * K45 (6b-3). A column with options of its own, open to one of them: that one hears of it and of nothing else, the
   * others hear what they heard before, of its list no more than of itself.
   */
  it('hears of a column that was opened to another company nothing, and of its own that alone', async () => {
    const own = designer(app, place, place)
    const both = await newWeld(writer(app, place, crew.builder), crew.us)
    const TURN = { ...PAINT, label: 'Vardiya', type: 'choice', options: ['Gunduzcu', 'Gececi'] }
    const paths: readonly (readonly [string, object?])[] = [
      [`/views/${LOG}`],
      ['/views/fitup_submit_grid'],
      ['/views/ndt_log_grid'],
      ['/records/weld/query', { view: LOG, columns: ['weld_no', 'size_inch'] }],
      [`/records/weld/${both}`],
      ['/cards/weld'],
      [`/records/weld/${both}/linked`],
      [`/records/weld/${both}/history`],
      ['/operations'],
      ['/record-search', { text: 'Gececi' }],
      [''],
    ]
    const heard = async (person: Person): Promise<readonly Answer[]> => {
      const all: Answer[] = []
      for (const [path, body] of paths) all.push(await as(person, path, body))
      // Of the table alone it is told that the definition is another one, and of the record that it was changed.
      const moves = ['stamp', 'version', 'updated_at']
      const text = JSON.stringify(all, (key, v: unknown) => (moves.includes(key) ? null : v))
      return JSON.parse(text) as readonly Answer[]
    }
    const everybody = Object.entries(outside)
    const before = new Map<string, readonly Answer[]>()
    for (const [who, person] of everybody) before.set(who, await heard(person))

    const asked = await own.body(TURN, { open: [{ role: 'client_qc', may: 'see' }] })
    const { field, id, versionId } = (dataIn(await own.send(asked)) as { change: Change }).change
    const document = (await documentsOf(harness().db, place.projectId)).at(-1) as JsonObject
    const types = document['record_types'] as Readonly<Record<string, { fields: JsonObject }>>
    const { options: list } = types['weld']?.fields[field] as { readonly options: string }
    const write = writer(app, place, crew.builder)
    const wrote = dataIn(await write.update('weld', both, 1, { [field]: 'option_2' })) as {
      operationId: string
    }
    const words = [field, list, 'Vardiya', 'Gunduzcu', 'Gececi', 'option_2', id, versionId]
    for (const [who, person] of everybody) {
      if (who === 'client') continue
      const now = await heard(person)
      const text = JSON.stringify(now)
      for (const word of [...words, wrote.operationId]) expect(text, who).not.toContain(word)
      expect(now, who).toEqual(before.get(who))
      for (const [path, body] of Object.values(QUESTIONS)) {
        const answer = JSON.stringify(await as(person, path, body(field)))
        const never = JSON.stringify(await as(person, path, body(NEVER)))
        expect(answer.replaceAll(field, NEVER), who).toBe(never)
      }
    }

    interface Told {
      readonly columns: readonly { readonly path: string }[]
      readonly filters: readonly string[]
      readonly lists: Readonly<Record<string, unknown>>
      readonly exports: { readonly columns: readonly string[] }
    }
    const client = outside['client'] as Person
    const now = await heard(client)
    const [was, is] = [before.get('client')?.[0], now[0]].map(
      (answer) => dataIn(answer as Answer) as unknown as Told,
    ) as [Told, Told]
    expect(is.columns.map(({ path }) => path)).toContain(field)
    expect(JSON.stringify(is.lists[list])).toContain('Gececi')
    // without it, the table it had before
    const lists = Object.fromEntries(Object.entries(is.lists).filter(([id]) => id !== list))
    expect({
      ...is,
      columns: is.columns.filter(({ path }) => path !== field),
      filters: is.filters.filter((path) => path !== field),
      lists,
      exports: { columns: is.exports.columns.filter((path) => path !== field) },
    }).toEqual(was)
    expect(now[1]).toEqual(before.get('client')?.[1])
    expect(now[2]).toEqual(before.get('client')?.[2])
    expect(JSON.stringify(now[5])).toContain('Gececi')
    // The list is called as the column was then; when that is called otherwise, the old name is told nobody.
    await own.rename(field, 'Nobet')
    const later = JSON.stringify(await heard(client))
    expect(later).toContain('Nobet')
    expect(later).not.toContain('Vardiya')
    for (const word of [column.field, 'Paint', 'Coating']) expect(later).not.toContain(word)
  })

  /**
   * K65 (6b-4). The options of a column that is closed to them, all four changes at once: they hear what they heard. Of
   * a list they do see the new names, and that one is closed: it stands in records they read.
   */
  it('hears of the options of a closed column nothing, and of those of its own what they are', async () => {
    const own = designer(app, place, place)
    const [TURN, SEEN] = ['Nobetci', 'weld_type']
    const shift = await own.add({
      ...PAINT,
      label: TURN,
      type: 'choice',
      options: ['Sabahci', 'Aksamci'],
    })
    const write = writer(app, place, crew.builder)
    const one = await newWeld(write, crew.us, { [shift.field]: 'option_1' })
    const paths: readonly (readonly [string, object?])[] = [
      [`/views/${LOG}`],
      ['/views/fitup_submit_grid'],
      ['/views/ndt_log_grid'],
      ['/records/weld/query', { view: LOG, columns: ['weld_no', 'size_inch'] }],
      [`/records/weld/${one}`],
      ['/cards/weld'],
      [`/records/weld/${one}/linked`],
      [`/records/weld/${one}/history`],
      ['/operations'],
      ['/record-search', { text: 'Sabahci' }],
      [''],
      ...Object.values(QUESTIONS).map(([path, body]) => [path, body(NEVER)] as const),
    ]
    const heard = async (person: Person): Promise<string> => {
      const all: Answer[] = []
      for (const [path, body] of paths) all.push(await as(person, path, body))
      return JSON.stringify(all, (key, v: unknown) => (key === 'stamp' ? null : v))
    }
    const everybody = Object.entries(outside)
    const before = new Map<string, string>()
    for (const [who, person] of everybody) before.set(who, await heard(person))
    const { id, versionId } = await own.edit(shift.field, {
      names: [{ option: 'option_1', label: 'Erkenci' }],
      ...{ added: ['Tatilci'], closed: ['option_2'] },
    })
    const document = (await documentsOf(harness().db, place.projectId)).at(-1) as JsonObject
    const types = document['record_types'] as Readonly<Record<string, { fields: JsonObject }>>
    const { options: list } = types['weld']?.fields[shift.field] as { readonly options: string }
    const words = [shift.field, list, id, versionId, TURN]
    const lists = document['option_lists'] as Readonly<Record<string, { items: { id: string }[] }>>
    // of those of before the ids are the same in every list that was written here
    words.push('Sabahci', 'Erkenci', 'Aksamci', 'Tatilci', lists[list]?.items.at(-1)?.id ?? '')
    for (const [who, person] of everybody) {
      const now = await heard(person)
      expect(now, who).toBe(before.get(who))
      for (const word of words) expect(now, `${who} ${word}`).not.toContain(word)
      for (const [path, body] of Object.values(QUESTIONS)) {
        const answer = JSON.stringify(await as(person, path, body(shift.field)))
        const never = JSON.stringify(await as(person, path, body(NEVER)))
        expect(answer.replaceAll(shift.field, NEVER), who).toBe(never)
      }
    }
    // Not vacuous: whoever sees the column hears all of it.
    expect(await heard(crew.builder)).toContain('Erkenci')

    await own.edit(SEEN, { names: [{ option: 'fw', label: 'Kose' }], closed: ['sw'] })
    for (const [who, person] of everybody) {
      const view = dataIn(await as(person, `/views/${LOG}`)) as {
        readonly lists: Readonly<Record<string, unknown>>
      }
      const text = JSON.stringify(view.lists)
      expect(text, who).toContain('Kose')
      expect(text, who).toContain('"active":false')
      expect(text, who).not.toMatch(/keptBy|usedIn|filled/)
    }
  })

  /**
   * K83 (6b-5). A field that is added to a group they see and closed to them, filled and emptied: they hear what they
   * heard, and of it by any of its names what they hear of one that never was. Of a link they see they hear the new
   * place, as everybody.
   */
  it('hears of a closed field in a group it sees nothing, and of the places of a link the new one', async () => {
    const own = designer(app, place, place)
    const write = writer(app, place, crew.builder)
    const one = await newWeld(write, crew.us, { sides: { side_1: { heat_no: 'H-1' } } })
    const [NAME, VALUE] = ['Sertifikano', 'gizlisertifika']
    type Heard = Readonly<Record<'asked' | 'told', string>>
    const saidIn = (all: readonly Heard[]): string => all.map(({ told }) => told).join()
    /** Each by itself, so that a difference says where it is. */
    const heard = async (person: Person, field: string): Promise<readonly Heard[]> => {
      const paths: readonly (readonly [string, object?])[] = [
        [`/views/${LOG}`],
        ['/views/fitup_submit_grid'],
        ['/views/ndt_log_grid'],
        ['/records/weld/query', { view: LOG, columns: ['weld_no', 'side_1.heat_no'] }],
        ['/cards/weld'],
        [`/records/weld/${one}/linked`],
        ['/record-search', { text: VALUE }],
        [''],
        ...[`side_1.${field}`, `side_2.${field}`, `sides.${field}`, field].flatMap((path) =>
          Object.values(QUESTIONS).map(([at, body]) => [at, body(path)] as const),
        ),
        ['/records/weld/query', { filter: { field: `side_1.${field}`, is: VALUE } }],
      ]
      const all: Heard[] = []
      for (const [path, body] of paths) {
        const answer = await as(person, path, body)
        const told = JSON.stringify(answer, (key, v: unknown) => (key === 'stamp' ? null : v))
        all.push({ asked: `${path} ${body === undefined ? '' : JSON.stringify(body)}`, told })
      }
      return all
    }
    const everybody = Object.entries(outside)
    const before = new Map<string, readonly Heard[]>()
    for (const [who, person] of everybody) before.set(who, await heard(person, NEVER))
    const added = await own.addTo('sides', { label: NAME, type: 'text' })
    const field = added.field.split('.')[1] ?? ''
    const put = async (version: number, value: string | null): Promise<string> =>
      (
        dataIn(
          await write.update('weld', one, version, { sides: { side_1: { [field]: value } } }),
        ) as { operationId: string }
      ).operationId
    for (const [who, person] of everybody)
      expect(await heard(person, NEVER), who).toEqual(before.get(who))
    const wrote = [await put(1, VALUE)]
    const words = [field, NAME, VALUE, added.id, added.versionId]
    for (const [who, person] of everybody) {
      // that the record was written they may know, as of every closed field
      const never = await heard(person, NEVER)
      const answers = await heard(person, field)
      expect(JSON.parse(JSON.stringify(answers).replaceAll(field, NEVER)), who).toEqual(never)
      for (const word of [NAME, VALUE, field])
        expect(saidIn(never), `${who} ${word}`).not.toContain(word)
    }
    wrote.push(await put(2, null))
    for (const [who, person] of everybody) {
      const told: Answer[] = []
      for (const path of [`/records/weld/${one}`, `/records/weld/${one}/history`, '/operations'])
        told.push(await as(person, path))
      for (const word of [...words, ...wrote])
        expect(JSON.stringify(told), `${who} ${word}`).not.toContain(word)
      const change = (name: string): Promise<Answer> =>
        writer(app, place, person).update('weld', one, 3, { sides: { side_1: { [name]: 'x' } } })
      const answer = await change(field)
      expect(answer[0], who).toBeGreaterThanOrEqual(400)
      expect(JSON.parse(JSON.stringify(answer).replaceAll(field, NEVER)), who).toEqual(
        await change(NEVER),
      )
    }
    // Not vacuous: whoever sees the group whole hears all of it.
    expect(saidIn(await heard(crew.builder, NEVER))).toContain(NAME)

    await own.place('welders', {
      added: [{ group: 'Dolgu', label: 'Welder 1', after: 'welders[1]' }],
    })
    for (const [who, person] of everybody) {
      const text = JSON.stringify(await as(person, `/views/${LOG}`))
      expect(text, who).toContain('Dolgu')
      expect(text, who).not.toMatch(/isWritten|keptBy|filled/)
    }
  })

  /**
   * Decision 0032, 7c. The arrangement of a card for everybody names what is closed to them and what was taken away, in a
   * box of its own, among others and hidden. The same arrangement without these names is put in its place: they hear the
   * same.
   */
  it('hears of the card everybody has nothing by which it names what is closed to them or taken away', async () => {
    const own = cardDesigner(app, place, place)
    const GONE = ['noi_date', 'noi_result']
    const hidden = await designer(app, place, place).add({ ...PAINT, label: 'Astar' })
    const [TITLE, BESIDE] = ['Kapali', 'Yaninda']
    await own.arrange((draft) => {
      intoNewBox(draft, BESIDE, 'thickness_mm', 'noi_result')
      intoNewBox(draft, TITLE, column.field, 'noi_date')
      hide(draft, hidden.field, 'cancel_reason')
      boxOf(draft, 'group:sides').off = true
    })
    for (const field of GONE) await designer(app, place, place).archive(field)
    const heard = async (person: Person): Promise<string> => {
      const all: Answer[] = []
      for (const path of ['/cards/weld', '/cards/isometric', `/views/${LOG}`, '/operations', ''])
        all.push(await as(person, path))
      all.push(await as(person, `/records/weld/${weld}`))
      return JSON.stringify(all, (key, value: unknown) => (key === 'stamp' ? null : value))
    }
    const people = Object.values(outside)
    const told = await Promise.all(people.map(heard))
    const document = (await documentsOf(harness().db, place.projectId)).at(-1) as JsonObject
    const types = document['record_types'] as Readonly<Record<string, JsonObject>>
    const layout = types['weld']?.['card_layout'] as unknown as CardLayout
    const names = [column.field, hidden.field, ...GONE]
    // it does hold them
    for (const name of names) expect(JSON.stringify(layout)).toContain(`"${name}"`)
    const isOpen = (name: string): boolean => !names.includes(name)
    const without = {
      tabs: layout.tabs.map((tab) => ({
        ...tab,
        boxes: tab.boxes
          .map((box) => ({ ...box, fields: box.fields.filter(isOpen) }))
          .filter(({ id, fields }) => ['rest', 'custom'].includes(id) || fields.length > 0),
      })),
      hidden: layout.hidden.filter(isOpen),
    }
    await forceDefinition(harness().db, place, {
      ...document,
      record_types: { ...types, weld: { ...types['weld'], card_layout: without } },
    })
    expect(await Promise.all(people.map(heard))).toEqual(told)
    for (const text of told) {
      for (const word of [...names, TITLE, 'Coating', 'Astar', 'NOI date', '"design"'])
        expect(text, word).not.toContain(word)
      expect(text).toContain(`"${BESIDE}"`)
    }
    // the box that is closed is not said to be there, but to who arranges the card; what was taken away is not to them
    const design = JSON.stringify(await own.sendDesign())
    expect(design).toContain('"off":true')
    expect(design).toContain(column.field)
    for (const name of GONE) expect(design, name).not.toContain(name)
  })

  it('is not given the way to arrange a card, nor what is on that of everybody', async () => {
    const good = await cardDesigner(app, place, place).arranging(() => undefined)
    for (const person of Object.values(outside)) {
      const own = cardDesigner(app, place, person)
      const sent = { ...good, person: person.user.id }
      const never = await own.sendDesign('no_such_type')
      expect(codeIn(never)).toBe('403 forbidden')
      expect(await own.sendDesign()).toEqual(never)
      for (const confirmed of [false, true])
        expect(await own.send({ ...sent, confirmed })).toEqual(never)
      expect(await own.revert(column.id)).toEqual(never)
    }
  })

  it('is not given the way to arrange the table', async () => {
    const good = await designer(app, place, place).arranging({ hidden: [], confirmed: false })
    for (const person of Object.values(outside)) {
      const sent = { ...good, person: person.user.id }
      expect(codeIn(await designer(app, place, person).sendLayout(sent))).toBe('403 forbidden')
    }
  })
})

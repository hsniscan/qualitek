// Reading records by their ids (decision 0019 §1, §2 "Sıralı yer", §3): one way for the single record, the page of a
// list and the answer of a write. What each value looks like and what is given of a linked record. Whose name is told
// to whom is in records-people.db.test.ts; who sees which record is worked out by hand in records-read-random.
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { ReadCell, ReadFields, ReadRecord } from '../../src/index.ts'
import {
  access,
  addKeys,
  addPeople,
  addRows,
  MODELS,
  nameParty,
  readAll,
  readOne,
} from './read-world.ts'
import { setPeople } from './read-world.ts'
import type { Asking } from './read-world.ts'
import { assignment, link, openTestDatabase, record } from './world.ts'
import type { TestDatabase, TestRecord, World } from './world.ts'

/** Nobody here has a right to write (read-world.ts); who has one is in records-write-change.db.test.ts. */
const NOTHING = { delete: false, assign: false, writable: [] }

let db: TestDatabase
let world: World
let us: string
let them: string
let me: string
let rival: string

beforeAll(async () => {
  db = await openTestDatabase()
})
afterAll(() => db.close())

beforeEach(async () => {
  ;[us, them, me, rival] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()]
  world = await db.project([
    { id: us, kind: 'subcontractor' },
    { id: them, kind: 'subcontractor' },
  ])
  await nameParty(db.owner, us, 'us_co', 'Bizim Firma')
  await nameParty(db.owner, them, 'them_co', 'Rakip Firma')
  await addPeople(db.owner, world, [
    { id: me, name: 'Ben Kendim', party: us },
    { id: rival, name: 'Rakip Kişi', party: them },
  ])
})

const near = (): Asking => ({ access: access(['near'], { partyId: us }), userId: me })
const wide = (): Asking => ({ access: access(['all'], { partyId: us }), userId: me })
const owner = (): Asking => ({
  access: access([], { accountOwner: true, isMember: false, partyId: null }),
  userId: me,
})
const read = (
  who: Asking,
  { type, id }: Pick<TestRecord, 'type' | 'id'>,
  fields: ReadFields = 'all',
): Promise<ReadRecord | undefined> =>
  db.inScope(world, async (tx) => (await readAll(tx, world, who, [type, [id]], { fields }))[0])
const cell = (r: ReadRecord | undefined, field: string): ReadCell => r?.values[field] as ReadCell
/** How many statements reading the records takes. */
const statementsFor = (
  who: Asking,
  one: TestRecord,
  fields: ReadFields = 'all',
  more: readonly TestRecord[] = [],
): Promise<number> =>
  db.inScope(world, async (tx) => {
    let n = 0
    const counting = tx.withPlugin({
      transformQuery: ({ node }) => ((n += 1), node),
      transformResult: ({ result }) => Promise.resolve(result),
    }) as unknown as typeof tx
    const ids = [one, ...more].map(({ id }) => id)
    await readAll(counting, world, who, [one.type, ids], { fields })
    return n
  })
const LONG_AGO = new Date('2026-03-01T08:30:00.000Z')

describe('the values of a record', () => {
  it('come in the form they are stored in, and a field without one is null', async () => {
    const thing = record('thing', {
      key: 'M1',
      party: us,
      data: {
        ...{ mark: 'M1', remark: 'iki\nsatır', weight: 0, any_number: -3.5, sure: false },
        ...{ day: '2026-12-23', moment: '2026-12-23T09:15:00.000Z', colour: 'old' },
        ...{ colours: ['red', 'blue'], span: { from: 1, to: 2.5 }, thing_seq: 'T-007', maker: us },
        ...{ ends: { left: { heat: 'H1' } }, gone_field: 'ARTIK YOK' },
      },
    })
    await db.add(world, [thing])
    await db.owner.query('update record set created_at = $2, updated_at = $2 where id = $1', [
      thing.id,
      LONG_AGO,
    ])
    await setPeople(db.owner, [{ record: thing.id, created: me, updated: me }])
    const empty = { items: [], hasHidden: false }
    expect(await read(owner(), thing)).toEqual({
      ...{ id: thing.id, version: 1, key: 'M1', closed: [], can: NOTHING },
      values: {
        ...{ mark: 'M1', remark: 'iki\nsatır', code: null, weight: 0, any_number: -3.5 },
        ...{ day: '2026-12-23', moment: '2026-12-23T09:15:00.000Z', sure: false, colour: 'old' },
        ...{ colours: ['red', 'blue'], maker: { id: us, name: 'Bizim Firma' }, by: null },
        ...{ picture: null, span: { from: 1, to: 2.5 }, size: null, reason: null, secret: null },
        // worked out by nobody yet: said to be empty, not left out
        ...{ counted: null, late_reason: null, thing_seq: 'T-007', plan: null },
        ...{ box: empty, part: empty, friends: empty, crew: empty, twin: empty, origin: empty },
        places: { ...empty, hiddenSlots: [] },
        ...{ readings: [], limits: [] },
        ends: {
          left: { heat: 'H1', shade: null, only_left: null, why: null },
          right: { heat: null, shade: null, why: null },
        },
        ...{ created_at: LONG_AGO.toISOString(), updated_at: LONG_AGO.toISOString() },
        created_by: { id: me, name: 'Ben Kendim' },
        updated_by: { id: me, name: 'Ben Kendim' },
      },
    })
  })

  it('left from another definition count as none, and an id among them is not given', async () => {
    const thing = record('thing', {
      party: us,
      data: {
        ...{ mark: 7, remark: ['x'], weight: '12', any_number: { a: 1 }, day: '2026-02-30' },
        ...{ moment: '23.12.2026', sure: 'evet', colour: ['red'], colours: 'red', span: [1, 2] },
        ...{ maker: 'Rakip Firma', by: 'rival@example.test', picture: rival },
        ...{ counted: rival, plan: rival, ends: { left: 'x', right: { heat: 5 } } },
      },
    })
    await db.add(world, [thing])
    const { values = {} } = (await read(owner(), thing)) ?? {}
    const full = Object.entries(values).filter(
      ([name, value]) =>
        value !== null && !/^(?:created|updated)_|^(?:readings|limits|ends)$/u.test(name),
    )
    // one option may have become a list of them; everything else is empty
    expect(full.filter(([, value]) => !Object.hasOwn(value as object, 'items'))).toEqual([
      ['colours', ['red']],
    ])
    expect(values['ends']).toEqual({
      left: { heat: null, shade: null, only_left: null, why: null },
      right: { heat: null, shade: null, why: null },
    })
    expect(JSON.stringify(values)).not.toMatch(new RegExp(`${rival}|Rakip|example`, 'u'))
  })

  it('of a table go by the key of their row, in their order, without those taken out', async () => {
    const thing = record('thing', { party: us })
    await db.add(world, [thing])
    const base = { record: thing.id, field: 'readings' }
    await addRows(db.owner, world, [
      {
        ...{ ...base, key: 'b', position: 1 },
        data: { point: 'P2', value: 2, who: rival, unknown: 'YOK' },
      },
      { ...base, key: 'a', position: 0, data: { point: 'P1', who: me } },
      { ...base, key: 'c', position: 2, data: { point: 'ÇIKAN' }, deleted: true },
      { ...base, field: 'limits', key: 'left', position: 0, data: { top: 4 } },
    ])
    const values = (await read(near(), thing))?.values
    expect(values?.['readings']).toEqual([
      {
        row: 'a',
        values: { point: 'P1', value: null, unit: null, who: { id: me, name: 'Ben Kendim' } },
      },
      { row: 'b', values: { point: 'P2', value: 2, unit: null, who: { other: true } } },
    ])
    expect(values?.['limits']).toEqual([{ row: 'left', values: { top: 4 } }])
  })

  it('of a hidden field are not there, not even as null', async () => {
    const thing = record('thing', { party: us, data: { secret: 'GİZLİ' } })
    await db.add(world, [thing])
    expect((await read(owner(), thing))?.values['secret']).toBe('GİZLİ')
    const values = (await read(wide(), thing))?.values ?? {}
    expect('secret' in values).toBe(false)
    expect('mark' in values).toBe(true)
    expect((await read(wide(), thing, ['mark', 'secret']))?.values).toEqual({ mark: null })
  })

  it('closed on this record only are named and not given', async () => {
    const [ours, theirs] = [record('job', { party: us }), record('job', { party: them })]
    const sheet = record('sheet', { key: 'S', party: them, data: { scan: 'dosya' } })
    await db.add(
      world,
      [ours, theirs, sheet],
      [link(sheet, 'jobs', ours), link(sheet, 'jobs', theirs)],
    )
    const r = await read(near(), sheet)
    expect(r?.closed).toEqual(['scan'])
    expect('scan' in (r?.values ?? {})).toBe(false)
  })
})

describe('which records come', () => {
  it('those that are seen, in the order they were asked, each once', async () => {
    const [a, b, theirs, gone, sheet] = [
      record('thing', { key: 'A', party: us }),
      record('thing', { key: 'B', party: us }),
      record('thing', { key: 'C', party: them }),
      record('thing', { key: 'D', party: us, deleted: true }),
      record('sheet', { key: 'S', party: us }),
    ]
    await db.add(world, [a, b, theirs, gone, sheet])
    const ids = [b, theirs, a, gone, sheet, b].map(({ id }) => id)
    const keys = (who: Asking, asked = [...ids, randomUUID()]): Promise<unknown> =>
      db.inScope(world, async (tx) =>
        (await readAll(tx, world, who, ['thing', asked])).map(({ key }) => key),
      )
    expect(await keys(near())).toEqual(['B', 'A'])
    expect(await keys(wide())).toEqual(['B', 'C', 'A'])
    expect(await keys(near(), [])).toEqual([])
  })

  it('also those that are given work, and none of another project', async () => {
    const job = record('job', { key: 'J', party: them })
    await db.add(world, [job], [], [assignment(job, us)])
    const far = { access: access(['far'], { partyId: us }), userId: me }
    expect((await read(far, job))?.key).toBe('J')
    expect(await read(near(), job)).toBeUndefined()
    const other = await db.project([{ id: randomUUID(), kind: 'subcontractor' }])
    const thing = record('thing')
    await db.add(other, [thing])
    // asked as the owner of the tables, whom no row level security stops
    const found = await db.asOwner((tx) => readAll(tx, world, owner(), ['thing', [thing.id]]))
    expect(found).toEqual([])
  })

  it('takes no more statements for many of them than for one', async () => {
    const crew = [us, them].map((party) => record('person', { party }))
    const jobs = Array.from({ length: 30 }, (_v, n) =>
      record('job', { party: us, created: n % 2 === 0 ? us : them, data: { uploader: rival } }),
    )
    const links = jobs.flatMap((j) => crew.map((p, position) => link(j, 'crew', p, { position })))
    await db.add(world, [...crew, ...jobs], links)
    await setPeople(
      db.owner,
      jobs.map(({ id }) => ({ record: id, created: rival, updated: rival })),
    )
    const [first, ...rest] = jobs
    if (first === undefined) throw new Error('no job')
    const one = await statementsFor(near(), first)
    expect(one).toBeGreaterThan(2)
    expect(await statementsFor(near(), first, 'all', rest)).toBe(one)
  })
})

describe('a linked record', () => {
  const box = (n: number): TestRecord => record('box', { key: `B${String(n)}` })

  it('is given with the link, its key and the short name beside what stands in the row already', async () => {
    const [b1, b2, p1, p2] = [
      ...[box(1), box(2)],
      ...['B1|P1', 'B2|P1'].map((key) => record('part', { key })),
    ] as [TestRecord, TestRecord, TestRecord, TestRecord]
    const [t1, t2, t3] = ['B1|P1|M1', 'B1|B2|P1|M2', '|B1|P1|M3'].map((key) =>
      record('thing', { key, party: us }),
    ) as [TestRecord, TestRecord, TestRecord]
    const links = [
      ...[link(t1, 'box', b1), link(t1, 'part', p1), link(t2, 'box', b1), link(t2, 'part', p2)],
      link(t3, 'part', p1),
    ]
    await db.add(world, [b1, b2, p1, p2, t1, t2, t3], links)
    const shown = async (t: TestRecord, fields?: ReadFields): Promise<unknown> => {
      const r = await read(wide(), t, fields)
      const names = (field: string): unknown =>
        (r?.values[field] as ReadCell | undefined)?.items.map(({ key, label }) => [key, label])
      return [r?.key, names('box'), names('part')]
    }
    expect(cell(await read(wide(), t1), 'part')).toEqual({
      items: [{ link: links[1]?.id, id: p1.id, key: 'B1 / P1', label: 'P1' }],
      hasHidden: false,
    })
    expect(await shown(t1)).toEqual(['B1 / P1 / M1', [['B1', 'B1']], [['B1 / P1', 'P1']]])
    // a part of another box says so, and so does one whose box is not in the row
    expect(await shown(t2)).toEqual(['B1 / B2 / P1 / M2', [['B1', 'B1']], [['B2 / P1', 'B2 / P1']]])
    expect(await shown(t3)).toEqual(['B1 / P1 / M3', [], [['B1 / P1', 'B1 / P1']]])
    // the box is in the row only when it was asked for
    expect(await shown(t1, ['part'])).toEqual([
      ...['B1 / P1 / M1', undefined],
      [['B1 / P1', 'B1 / P1']],
    ])
    expect(await shown(t1, ['mark', 'box', 'part'])).toEqual(await shown(t1))
  })

  it('keeps its whole name beside several records: nobody could tell under which of them it is', async () => {
    const people = ['B1', 'B2'].map((key) => record('person', { key, party: us }))
    const part = record('part', { key: 'B1|P1' })
    const thing = record('thing', { party: us })
    const friends = people.map((p, position) => link(thing, 'friends', p, { position }))
    await db.add(world, [...people, part, thing], [...friends, link(thing, 'part', part)])
    expect(cell(await read(wide(), thing), 'part').items).toMatchObject([{ label: 'B1 / P1' }])
  })

  it('has its extra fields, typed as others are, in the order of the places', async () => {
    const [p1, p2] = [
      record('person', { key: 'Ada', party: us }),
      record('person', { key: 'Can', party: us }),
    ]
    const thing = record('thing', { party: us })
    const links = [
      link(thing, 'crew', p1, { position: 1, through: { hours: 8, shade: 'red', gone: 'YOK' } }),
      link(thing, 'crew', p2, { position: 0, through: { hours: 'sekiz' } }),
      link(thing, 'crew', p1, { position: 2 }),
      link(thing, 'crew', p2, { position: 3, deleted: true }),
    ]
    await db.add(world, [p1, p2, thing], links)
    const none = { hours: null, shade: null, note: null }
    const item = (p: TestRecord, l: number, through: object): object => ({
      ...{ link: links[l]?.id, id: p.id, key: p.key, label: p.key, through },
    })
    expect(cell(await read(near(), thing), 'crew')).toEqual({
      items: [
        item(p2, 1, none),
        item(p1, 0, { ...none, hours: 8, shade: 'red' }),
        item(p1, 2, none),
      ],
      hasHidden: false,
    })
  })

  it('that is not seen is only said to be there: no id, no key, no extra field', async () => {
    const [ours, theirs] = [
      record('person', { key: 'BİZİMKİ', party: us }),
      record('person', { key: 'RAKİBİN', party: them }),
    ]
    const job = record('job', { party: us })
    const links = [
      link(job, 'crew', ours),
      link(job, 'crew', theirs, { position: 1, through: { hours: 5, remark: 'RAKİP NOTU' } }),
    ]
    await db.add(world, [ours, theirs, job], links)
    const asked = await read(near(), job, ['crew.name', 'crew.employer'])
    expect(cell(asked, 'crew')).toMatchObject({ items: [{ id: ours.id }], hasHidden: true })
    const text = JSON.stringify([asked, await read(near(), job)])
    for (const word of [theirs.id, 'RAKİBİN', 'RAKİP NOTU', links[1]?.id ?? ''])
      expect(text).not.toContain(word)
    expect(cell(await read(wide(), job), 'crew')).toMatchObject({
      items: [{ id: ours.id }, { id: theirs.id }],
      hasHidden: false,
    })
  })

  it('that was deleted is told as such to whoever sees all of its type, else as not seen', async () => {
    const gone = record('person', { key: 'SİLİNEN', party: us, deleted: true })
    const [wrong, wrongAndGone] = [
      record('doc', { key: 'BAŞKA TÜR', party: us }),
      record('doc', { key: 'BAŞKA SİLİNEN', party: us, deleted: true }),
    ]
    const [job, thing] = [record('job', { party: us }), record('thing', { party: us })]
    await db.add(
      world,
      [gone, wrong, wrongAndGone, job, thing],
      [link(job, 'crew', gone), link(thing, 'friends', wrong), link(thing, 'crew', wrongAndGone)],
    )
    const [narrow, all] = [await read(near(), job), await read(wide(), job)]
    expect(cell(narrow, 'crew')).toEqual({ items: [], hasHidden: true })
    expect(cell(all, 'crew')).toEqual({ items: [], hasHidden: false, hasDeleted: true })
    // a link to a record of another type, which nothing in the tables forbids
    const other = await read(wide(), thing)
    expect(cell(other, 'friends')).toEqual({ items: [], hasHidden: true })
    expect(cell(other, 'crew')).toEqual({ items: [], hasHidden: true })
    expect(JSON.stringify([narrow, all, other])).not.toMatch(/SİLİNEN|BAŞKA/u)
  })

  it('of a type the person reads nothing of is said to be there', async () => {
    const who = { access: access(['all_things'], { partyId: us }), userId: me }
    const p = record('person', { key: 'KAPALI TÜR', party: us })
    const thing = record('thing', { party: us })
    await db.add(
      world,
      [p, thing],
      [link(thing, 'friends', p), link(thing, 'places', p, { position: 2 })],
    )
    const r = await read(who, thing)
    expect(cell(r, 'friends')).toEqual({ items: [], hasHidden: true })
    expect(cell(r, 'places')).toEqual({ items: [], hasHidden: true, hiddenSlots: [2] })
    expect(JSON.stringify(r)).not.toContain('KAPALI TÜR')
  })

  it('of a type without a key has no name, and its id is not given as one', async () => {
    const keyless = randomUUID()
    const doc = record('doc', { id: keyless, key: keyless, party: us })
    const job = record('job', { party: us })
    await db.add(world, [doc, job], [link(job, 'doc', doc)])
    const model = MODELS.types.get('doc')
    if (model === undefined) throw new Error('no doc')
    const models = { ...MODELS, types: new Map([...MODELS.types, ['doc', { ...model, key: [] }]]) }
    const [[linked], [itself]] = await db.inScope(world, async (tx) => [
      await readAll(tx, world, near(), ['job', [job.id]], { models }),
      await readAll(tx, world, near(), ['doc', [doc.id]], { models }),
    ])
    expect(cell(linked, 'doc').items).toMatchObject([{ id: keyless, key: null, label: null }])
    expect(itself).toMatchObject({ id: keyless, key: null })
  })
})

describe('a link with places', () => {
  it('says the number of each, also of those not seen, and an empty one stays empty', async () => {
    const [ours, theirs, gone] = [
      record('person', { key: 'Ada', party: us }),
      record('person', { key: 'Rakip', party: them }),
      record('person', { key: 'Silinen', party: us, deleted: true }),
    ]
    const job = record('job', { party: us })
    const links = [
      link(job, 'places', ours, { position: 0, deleted: true }),
      link(job, 'places', ours, { position: 1 }),
      link(job, 'places', theirs, { position: 2 }),
      link(job, 'places', gone, { position: 3 }),
    ]
    await db.add(world, [ours, theirs, gone, job], links)
    const item = (p: TestRecord, slot: number): object => ({
      ...{ link: links[slot]?.id, id: p.id, key: p.key, label: p.key, slot },
    })
    expect(cell(await read(near(), job), 'places')).toEqual({
      ...{ items: [item(ours, 1)], hasHidden: true, hiddenSlots: [2, 3] },
    })
    expect(cell(await read(wide(), job), 'places')).toEqual({
      items: [item(ours, 1), item(theirs, 2)],
      ...{ hasHidden: false, hasDeleted: true, hiddenSlots: [3] },
    })
  })

  it('may have one person in several of them; a link without places says none', async () => {
    const p = record('person', { key: 'Ada', party: us })
    const job = record('job', { party: us })
    await db.add(
      world,
      [p, job],
      [link(job, 'crew', p), ...[0, 3].map((position) => link(job, 'places', p, { position }))],
    )
    const r = await read(near(), job)
    expect(cell(r, 'places').items.map(({ slot }) => slot)).toEqual([0, 3])
    expect(cell(r, 'crew').items[0]).not.toHaveProperty('slot')
    expect(cell(r, 'crew')).not.toHaveProperty('hiddenSlots')
  })
})

describe('only the fields that were asked for', () => {
  it('are given, those past a link in its item, however far', async () => {
    const doc = record('doc', { key: 'D', party: us, data: { title: 'Başlık', holder: them } })
    const far = record('job', {
      ...{ key: 'J1', party: us },
      data: { note: 'uzak', checks: { k1: { result: 'ok', reason: 'r' } } },
    })
    const middle = record('job', { key: 'J2', party: us })
    const thing = record('thing', { key: 'T', party: us, data: { mark: 'T', remark: 'r' } })
    await db.add(
      world,
      [doc, far, middle, thing],
      [link(thing, 'origin', middle), link(middle, 'origin', far), link(far, 'doc', doc)],
    )
    const r = await read(near(), thing, [
      ...['mark', 'left.heat', 'origin.origin.note', 'origin.origin.k1.result'],
      'origin.origin.doc.holder',
    ])
    expect(Object.keys(r?.values ?? {}).sort()).toEqual(['ends', 'mark', 'origin'])
    expect(r?.values['ends']).toEqual({ left: { heat: null } })
    const [first] = cell(r, 'origin').items
    expect(Object.keys(first?.values ?? {})).toEqual(['origin'])
    const [second] = (first?.values?.['origin'] as ReadCell).items
    expect(second?.values).toEqual({
      ...{ note: 'uzak', checks: { k1: { result: 'ok' } } },
      doc: {
        items: [
          expect.objectContaining({
            key: 'D',
            values: { holder: { id: them, name: 'Rakip Firma' } },
          }),
        ],
        hasHidden: false,
      },
    })
  })

  it('past a record that is not seen nothing is given, though what is behind it is ours', async () => {
    const [behind, theirs] = [
      record('job', { key: 'BİZİM', party: us, data: { note: 'BİZİM NOT' } }),
      record('job', { key: 'RAKİP', party: them, data: { note: 'RAKİP NOT' } }),
    ]
    const thing = record('thing', { party: us })
    await db.add(
      world,
      [behind, theirs, thing],
      [link(thing, 'origin', theirs), link(theirs, 'origin', behind)],
    )
    const r = await read(near(), thing, ['origin.note', 'origin.origin.note'])
    expect(r?.values).toEqual({ origin: { items: [], hasHidden: true } })
    // nor is it looked for: as many statements as when only the first link is wanted
    expect(await statementsFor(near(), thing, ['origin.origin.note'])).toBe(
      await statementsFor(near(), thing, ['origin']),
    )
    expect(await statementsFor(wide(), thing, ['origin.origin.note'])).toBeGreaterThan(
      await statementsFor(wide(), thing, ['origin']),
    )
  })

  it('without one: the id, the version and the key; one nobody knows is an error of the caller', async () => {
    const thing = record('thing', { key: 'T', party: us })
    await db.add(world, [thing])
    expect(await read(near(), thing, [])).toEqual({
      ...{ id: thing.id, version: 1, key: 'T', values: {}, closed: [], can: NOTHING },
    })
    for (const path of ['ghost', 'ends.heat', 'origin.ghost', 'constructor'])
      await expect(read(near(), thing, [path]), path).rejects.toThrow('no field')
  })
})

describe('one record', () => {
  const one = (who: Asking, { type, id }: TestRecord): ReturnType<typeof readOne> =>
    db.inScope(world, (tx) => readOne(tx, world, who, [type, id]))

  it('is the same as in a list; null when it is not seen, deleted or not there', async () => {
    const [ours, theirs, gone] = [
      record('job', { party: us }),
      record('job', { party: them }),
      record('job', { party: us, deleted: true }),
    ]
    await db.add(world, [ours, theirs, gone])
    expect(await one(near(), ours)).toEqual(await read(near(), ours))
    for (const r of [theirs, gone, record('job'), { ...ours, type: 'thing' }])
      expect(await one(near(), r)).toBeNull()
  })

  it('has the keys it had before, the newest first, each once and never the one it has', async () => {
    const thing = record('thing', { key: 'B1|M3', party: us })
    const job = record('job', { key: 'J', party: us })
    await db.add(world, [thing, job])
    expect((await one(near(), thing))?.previousKeys).toEqual([])
    await addKeys(db.owner, world, thing, ['B1|M1', 'B1|M2', 'B1|M1', 'B1|M3', '|M2'])
    expect((await one(near(), thing))?.previousKeys).toEqual([['M2'], ['B1', 'M1'], ['B1', 'M2']])
    // of a type whose earlier keys are not shown there is nothing to say
    await addKeys(db.owner, world, job, ['ESKİ'])
    expect(await one(near(), job)).not.toHaveProperty('previousKeys')
  })

  it('names in an earlier key only the own company to whoever does not see them all', async () => {
    const thing = record('thing', { key: '@us_co|W1', party: us })
    await db.add(world, [thing])
    await addKeys(db.owner, world, thing, ['@them_co|W1', '@us_co|W0', '@nobody_co|W2'])
    const other = { other: true }
    const narrow = (await one(near(), thing))?.previousKeys
    expect(narrow).toEqual([
      [other, 'W2'],
      ['Bizim Firma', 'W0'],
      [other, 'W1'],
    ])
    expect((await one(wide(), thing))?.previousKeys).toEqual([
      [other, 'W2'],
      ['Bizim Firma', 'W0'],
      ['Rakip Firma', 'W1'],
    ])
    expect(JSON.stringify(narrow)).not.toMatch(/them_co|Rakip|nobody_co/u)
  })

  it('does not say through how many other companies it went', async () => {
    const thing = record('thing', { key: '@us_co|W1', party: us })
    await db.add(world, [thing])
    // the oldest first; between the two of W3 there was one of our own
    const keys = ['@a_co|W3', '@us_co|W2', '@a_co|W3|', '@b_co|W1', '@them_co|W1', '@c_co|W1']
    await addKeys(db.owner, world, thing, keys)
    const other = { other: true }
    expect((await one(near(), thing))?.previousKeys).toEqual([
      ...[
        [other, 'W1'],
        [other, 'W3'],
        ['Bizim Firma', 'W2'],
        [other, 'W3'],
      ],
    ])
    // whoever is told of everybody sees each
    const wideKeys = (await one(wide(), thing))?.previousKeys ?? []
    expect(wideKeys).toHaveLength(6)
    expect(wideKeys).toContainEqual(['Rakip Firma', 'W1'])
  })
})

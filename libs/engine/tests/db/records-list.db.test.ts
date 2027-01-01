// The list of records and their number (decision 0019 §1): pages, orders, looking for a number, the bin. And what
// neither a filter nor an order, a number or a count may say of what the person does not see, written down by hand.
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { JsonValue } from '@qualitek/definition'
import type { Access, ListedRecord, ListRequest } from '../../src/index.ts'
import { checkDay } from '../../src/records/model/times.ts'
import { count, list, listAccess, rowsOfPage } from './list-world.ts'
import type { Asked, Lister } from './list-world.ts'
import { addKeys, addPeople, nameParty, setPeople } from './read-world.ts'
import { link, openTestDatabase, record } from './world.ts'
import type { TestDatabase, TestRecord, World } from './world.ts'

let db: TestDatabase
let world: World
let [us, them, me, mate, rival] = ['', '', '', '', '']

beforeAll(async () => {
  db = await openTestDatabase()
})
afterAll(() => db.close())

beforeEach(async () => {
  ;[us, them, me, mate, rival] = [1, 2, 3, 4, 5].map(() => randomUUID()) as [
    ...[string, string, string, string, string],
  ]
  world = await db.project([us, them].map((id) => ({ id, kind: 'subcontractor' })))
  await nameParty(db.owner, us, 'us_co', 'Ömer Yapı')
  await nameParty(db.owner, them, 'rakip_as', 'Ada Boru')
  await addPeople(db.owner, world, [
    { id: me, name: 'Ben', party: us },
    { id: mate, name: 'Arkadaş', party: us },
    { id: rival, name: 'Rakip Kişi', party: them },
  ])
})

const personIn = (roles: readonly string[]): Lister => {
  const access: Access = listAccess(roles, { partyId: us })
  return { access, userId: me }
}
const near = (): Lister => personIn(['near_things'])
const wide = (): Lister => personIn(['every'])

const ask = (who: Lister, asked: Asked = {}): ReturnType<typeof list> =>
  db.inScope(world, (tx) => list(tx, world, who, asked))
const rows = async (who: Lister, asked: Asked = {}): Promise<readonly ListedRecord[]> =>
  rowsOfPage(await ask(who, asked))
const keys = async (who: Lister, asked: Asked = {}): Promise<readonly (string | null)[]> =>
  (await rows(who, asked)).map(({ key }) => key)
const counted = async (who: Lister, asked: Asked = {}): Promise<number> => {
  const answer = await db.inScope(world, (tx) => count(tx, world, who, asked))
  if (!answer.ok) throw new Error(`refused: ${answer.code}`)
  return answer.count
}
const thing = (key: string, data: object = {}, more: Partial<TestRecord> = {}): TestRecord =>
  record('thing', { key, party: us, data: { mark: key, ...data }, ...more })

describe('a page', () => {
  it('has the columns that were asked for, and says whether there are more', async () => {
    const [box, a, b] = [
      record('box', { key: 'B1', data: { box_no: 'B1' } }),
      thing('A', { weight: 5, ends: { left: { heat: 'H1' } } }),
      thing('B'),
    ]
    await db.add(world, [box, b, a], [link(a, 'box', box)])
    const columns = ['weight', 'left.heat', 'box', 'box.box_no', 'maker']
    const page = await ask(wide(), { columns, limit: 1 })
    expect(page).toMatchObject({ ok: true, hasMore: true })
    const [first] = rowsOfPage(page)
    expect(first).toEqual({
      ...{ id: a.id, version: 1, key: 'A', closed: [] },
      can: { delete: false, assign: false, writable: [] },
      values: {
        ...{ weight: 5, maker: null, ends: { left: { heat: 'H1' } } },
        box: {
          hasHidden: false,
          items: [
            {
              ...{ id: box.id, key: 'B1', label: 'B1', values: { box_no: 'B1' } },
              link: expect.any(String) as string,
            },
          ],
        },
      },
    })
    // without columns a row is its number
    expect((await rows(wide(), { offset: 1 }))[0]).toMatchObject({ key: 'B', values: {} })
    expect(await ask(wide(), { offset: 2 })).toEqual({ ok: true, rows: [], hasMore: false })
    // as many as there are, and not one more
    expect(await ask(wide(), { limit: 2 })).toMatchObject({ hasMore: false })
  })

  it('after page is the whole list, each record once, also where all have the same value', async () => {
    const all = Array.from({ length: 23 }, (_v, n) =>
      thing(`T${String(n).padStart(2, '0')}`, { weight: n % 2, colour: 'red' }),
    )
    await db.add(world, all)
    for (const sort of [[], [{ field: 'colour' }], [{ field: 'weight', desc: true }]]) {
      const pages = await Promise.all(
        [0, 5, 10, 15, 20].map((offset) => keys(wide(), { sort, offset, limit: 5 })),
      )
      expect(new Set(pages.flat()).size).toBe(23)
      expect(pages.flat()).toEqual(await keys(wide(), { sort }))
    }
  })
})

describe('the order', () => {
  /** The keys in the order of a field, and turned round: what has no value is last both ways. */
  const both = async (who: Lister, field: string): Promise<readonly string[]> =>
    Promise.all(
      [false, true].map(async (desc) => (await keys(who, { sort: [{ field, desc }] })).join(' ')),
    )
  /** Records A, B, C ... with these values of the field; undefined: none. */
  const withValues = async (field: string, values: readonly unknown[]): Promise<void> => {
    await db.add(
      world,
      values.map((value, n) => thing(String.fromCharCode(65 + n), { [field]: value })),
    )
  }

  it.each([
    ['numbers as numbers', 'any_number', [10, 9, undefined, -1, '5'], 'D B A', 'A B D'],
    ['yes after no', 'sure', [true, undefined, false], 'C A', 'A C'],
    ['days', 'day', ['2026-12-23', '2026-02-30', '2026-03-01'], 'C A', 'A C'],
    ['options as the list has them', 'colour', ['blue', 'old', 'red', undefined], 'C A B', 'B A C'],
    [
      'the first of several options',
      'colours',
      [['old'], ['old', 'red'], ['blue'], []],
      'B C A',
      'A C B',
    ],
  ])('puts %s', async (_name, field, values, up, down) => {
    await withValues(field, values)
    const sorted = await both(wide(), field)
    expect(sorted.map((all) => all.slice(0, up.length))).toEqual([up, down])
    expect(sorted.map((all) => all.split(' ').length)).toEqual([values.length, values.length])
  })

  it('puts parties by their name, and a link by the number it points to', async () => {
    const [one, two] = [
      record('box', { key: 'Z', data: { box_no: 'Z' } }),
      record('box', { key: 'Y', data: { box_no: 'Y' } }),
    ]
    const all = [thing('A', { maker: us }), thing('B', { maker: them }), thing('C')]
    const [a, b] = all as [TestRecord, TestRecord, TestRecord]
    await db.add(world, [one, two, ...all], [link(a, 'box', one), link(b, 'box', two)])
    // by their keys it would be the other way round
    await nameParty(db.owner, us, 'a_co', 'Ömer Yapı')
    expect(await both(wide(), 'maker')).toEqual(['B A C', 'A B C'])
    expect(await both(wide(), 'box')).toEqual(['B A C', 'A B C'])
    expect(await both(wide(), 'box.box_no')).toEqual(['B A C', 'A B C'])
  })

  it('goes on with the next field where the first says the same, and works for the linked numbers as numbers', async () => {
    const targets = [thing('P', { weight: 10 }), thing('Q', { weight: 9 })]
    const all = [
      thing('A', { sure: true }),
      thing('B', { sure: true }),
      thing('C', { sure: false }),
    ]
    const [p, q] = targets as [TestRecord, TestRecord]
    const [a, b] = all as [TestRecord, TestRecord, TestRecord]
    await db.add(world, [...targets, ...all], [link(a, 'twin', p), link(b, 'twin', q)])
    const sort = [{ field: 'sure' }, { field: 'twin.weight' }]
    expect((await keys(wide(), { sort })).slice(0, 3)).toEqual(['C', 'B', 'A'])
  })
})

describe('a filter finds', () => {
  const found = async (who: Lister, filter: object): Promise<string> =>
    (await keys(who, { filter })).join(' ')

  it('a word as it is read, whatever joins its signs', async () => {
    await db.add(world, [
      thing('A', { remark: '👷\u200d♂\ufe0f baktı' }),
      thing('B', { remark: 'x' }),
    ])
    for (const part of ['👷♂', '👷\u200d♂', '♂ BAK'])
      expect(await found(wide(), { field: 'remark', contains: part }), part).toBe('A')
  })

  it('no day in a year that is not kept: the cell shows none either', async () => {
    const days = ['1899-12-31', '1900-01-01', '2200-12-31', '2201-01-01']
    await db.add(
      world,
      days.map((day, n) => thing(String.fromCharCode(65 + n), { day })),
    )
    expect(await found(wide(), { field: 'day', is_not: null })).toBe('B C')
    expect(await found(wide(), { field: 'day', is: null })).toBe('A D')
    const cells = (await rows(wide(), { columns: ['day'] })).map(({ values }) => values['day'])
    expect(cells).toEqual([null, '1900-01-01', '2200-12-31', null])
  })

  it('a moment to the thousandth, as it is shown', async () => {
    const one = thing('A')
    await db.add(world, [one])
    await db.owner.query('update record set created_at = $2 where id = $1', [
      ...[one.id, '2026-03-29T01:00:00.123456Z'],
    ])
    const shown = '2026-03-29T01:00:00.123Z'
    expect((await rows(wide(), { columns: ['created_at'] }))[0]?.values).toEqual({
      created_at: shown,
    })
    expect(await found(wide(), { field: 'created_at', is: shown })).toBe('A')
    expect(await found(wide(), { field: 'created_at', gt: shown })).toBe('')
  })

  it('a person of ours who has left', async () => {
    const gone = randomUUID()
    await addPeople(db.owner, world, [{ id: gone, name: 'Ayrılan', party: us, active: false }])
    await db.add(world, [thing('A', { by: gone }), thing('B', { by: rival })])
    expect(await found(near(), { field: 'by', is: gone })).toBe('A')
  })
})

describe('what is asked for a field', () => {
  const REFUSED = { ok: false, code: 'unknown_field' }
  /** The same question of a column, of an order and of a filter. */
  const answers = async (who: Lister, path: string): Promise<readonly unknown[]> => {
    const asked: readonly Partial<ListRequest>[] = [
      { columns: [path] },
      { sort: [{ field: path }] },
      { filter: { field: path, is: 'x' } },
      { filter: { field: path, contains: 5 } },
    ]
    const pages = await Promise.all(asked.map((one) => ask(who, one)))
    const counts = asked
      .slice(2)
      .map((one) => db.inScope(world, (tx) => count(tx, world, who, one)))
    return [...pages, ...(await Promise.all(counts))]
  }

  it('that is hidden is what a field that does not exist gets', async () => {
    const hidden = await answers(near(), 'secret')
    expect(hidden).toEqual(hidden.map(() => REFUSED))
    for (const path of [
      'no_such_field',
      'twin.secret',
      'twin.no_such_field',
      'box.box_no',
      'x'.repeat(201),
      // the links are not numbered, and the place of one would count those that are not seen
      ...['others[0]', 'others[1].weight', 'crew[0]', 'twin.friends[0]'],
      // more links than a path may have
      ...['twin.twin.twin.twin.twin', 'twin.twin.twin.twin.twin.weight'],
    ])
      expect(await answers(near(), path), path).toEqual(hidden)
    expect(await answers(wide(), 'others[0].weight')).toEqual(hidden)
    // whoever sees it asks for it
    expect((await answers(wide(), 'secret')).slice(0, 3)).toMatchObject([
      { ok: true },
      { ok: true },
      { ok: true },
    ])
  })

  it('that is closed on some records is shown as closed there, and is asked for by nobody it can be closed to', async () => {
    const [job, theirs, mixed] = [
      record('job', { party: us }),
      record('job', { party: them }),
      record('sheet', { party: them }),
    ]
    await db.add(
      world,
      [job, theirs, mixed],
      [link(mixed, 'jobs', job), link(mixed, 'jobs', theirs)],
    )
    const who = personIn(['near'])
    const [row] = await rows(who, { type: 'sheet', columns: ['scan'] })
    expect(row).toMatchObject({ id: mixed.id, values: {}, closed: ['scan'] })
    const filter = { field: 'scan', is: null }
    expect(await ask(who, { type: 'sheet', filter })).toEqual(REFUSED)
    expect(await ask(personIn(['all']), { type: 'sheet', filter })).toMatchObject({ ok: true })
  })

  it('has an order only where everybody can be told it', async () => {
    for (const field of ['by', 'created_by', 'picture', 'span', 'readings', 'plan'])
      expect(await ask(wide(), { sort: [{ field }] }), field).toEqual({
        ...{ ok: false, code: 'not_sortable', path: field },
      })
    // what is worked out later is empty and stops nothing
    expect(await ask(wide(), { sort: [{ field: 'counted' }] })).toMatchObject({ ok: true })
  })
})

describe('what is not seen', () => {
  it('is in no page and in no number, whatever is asked for', async () => {
    const [ours, theirs, nobodys] = [
      thing('BİZİM', { weight: 7 }),
      thing('RAKİP', { weight: 7 }, { party: them }),
      thing('SAHİPSİZ', { weight: 7 }, { party: null }),
    ]
    await db.add(world, [ours, theirs, nobodys])
    const asks: readonly Asked[] = [
      {},
      { filter: { field: 'weight', is: 7 } },
      { filter: { not: { field: 'weight', is: 8 } } },
      { filter: { field: 'maker', is: null } },
      {
        filter: {
          any: [
            { field: 'mark', contains: 'rak' },
            { field: 'mark', contains: 'i' },
          ],
        },
      },
    ]
    for (const one of asks) {
      expect(await keys(near(), one)).toEqual(['BİZİM'])
      expect(await counted(near(), one)).toBe(1)
      expect(await counted(wide(), one)).toBe(3)
    }
    expect(await counted(near(), { search: 'RAK' })).toBe(0)
  })

  it('counts as nothing where it is linked: neither found by its number nor put in order by it', async () => {
    const [seen, hidden] = [
      thing('GÖRÜNEN', { weight: 1 }),
      thing('GİZLİ', { weight: 2 }, { party: them }),
    ]
    const [a, b, c] = [thing('A'), thing('B'), thing('C')]
    await db.add(world, [seen, hidden, a, b, c], [link(a, 'twin', hidden), link(b, 'twin', seen)])
    const found = async (who: Lister, filter: object): Promise<string> =>
      (await keys(who, { filter: { all: [filter, { field: 'mark', in: ['A', 'B', 'C'] }] } })).join(
        ' ',
      )
    const questions = [
      { field: 'twin', is: { id: hidden.id } },
      { field: 'twin', in: [{ id: hidden.id }] },
      { field: 'twin', contains: { id: hidden.id } },
      { field: 'twin.weight', gt: 1 },
      { field: 'twin.mark', contains: 'giz' },
    ]
    for (const filter of questions) {
      expect(await found(near(), filter), JSON.stringify(filter)).toBe('')
      expect(await found(wide(), filter), JSON.stringify(filter)).toBe('A')
    }
    // as a record without the link
    expect(await found(near(), { field: 'twin', is: null })).toBe('A C')
    expect(await found(near(), { field: 'twin.weight', is_not: 1 })).toBe('A C')
    const order = async (who: Lister): Promise<string> =>
      (await keys(who, { sort: [{ field: 'twin.weight', desc: true }] })).slice(0, 2).join(' ')
    expect(await order(wide())).toBe('A B')
    expect((await order(near())).startsWith('B ')).toBe(true)
  })

  it('is not told of people either: a person of another company is found by nobody', async () => {
    const all = ['A', 'B', 'C', 'D', 'E'].map((key, n) =>
      // who opened C came to us later: that day the work was for the other company
      thing(key, { by: [me, mate, rival][n] }, { created: [us, us, them, them, null][n] ?? null }),
    )
    await db.add(world, all)
    const opened = [me, mate, mate, rival, rival]
    await setPeople(
      db.owner,
      all.map(({ id }, n) => ({ record: id, created: opened[n] ?? me, updated: rival })),
    )
    const found = async (who: Lister, filter: object): Promise<string> =>
      (await keys(who, { filter })).join(' ')
    expect(await found(near(), { field: 'created_by', is: me })).toBe('A')
    expect(await found(near(), { field: 'created_by', is: mate })).toBe('B')
    expect(await found(near(), { field: 'created_by', is: rival })).toBe('')
    expect(await found(near(), { field: 'created_by', in: [rival, null] })).toBe('')
    // the others are somebody, not nobody
    expect(await found(near(), { field: 'created_by', is_not: mate })).toBe('A C D E')
    expect(await found(near(), { field: 'created_by', is_not: rival })).toBe('A B C D E')
    expect(await found(near(), { field: 'by', is: rival })).toBe('')
    expect(await found(near(), { field: 'by', is: mate })).toBe('B')
    expect(await found(near(), { field: 'by', is: null })).toBe('D E')
    expect(await ask(near(), { filter: { field: 'updated_by', is: rival } })).toEqual({
      ...{ ok: false, code: 'not_filterable', path: 'updated_by' },
    })
    expect(await found(wide(), { field: 'created_by', is: rival })).toBe('D E')
    expect(await found(wide(), { field: 'by', is: rival })).toBe('C')
    expect(await found(wide(), { field: 'updated_by', is: rival })).toBe('A B C D E')
  })
})

describe('a number is looked for', () => {
  const NUMBERS = ['ISO-1|SP01|W01', 'ISO-12|SP02|W_1', 'ISO-3||W%9', 'İŞ\\|4|@boru|x']
  beforeEach(() =>
    db.add(
      world,
      NUMBERS.map((key) => thing(key)),
    ),
  )

  it.each([
    ['iso-1', ['ISO-1 / SP01 / W01', 'ISO-12 / SP02 / W_1']],
    ['İSO–12', ['ISO-12 / SP02 / W_1']],
    [' w01 ', ['ISO-1 / SP01 / W01']],
    // as it is read, also where an empty part stands between
    ['ISO-1 / SP01', ['ISO-1 / SP01 / W01']],
    ['1 / sp', ['ISO-1 / SP01 / W01']],
    ['ISO-3 / W', ['ISO-3 / W%9']],
    ['ISO / SP01', []],
    // the bar is typed before what stands after it, and is one
    ['ISO-1 /', ['ISO-1 / SP01 / W01']],
    ['ISO-3 / ', ['ISO-3 / W%9']],
    ['/ SP02', ['ISO-12 / SP02 / W_1']],
    ['/ sp01 /', ['ISO-1 / SP01 / W01']],
    ['/ SP', ['ISO-1 / SP01 / W01', 'ISO-12 / SP02 / W_1']],
    ['P01 /', ['ISO-1 / SP01 / W01']],
    ['W01 /', []],
    ['/ ISO-1', []],
    // no sign means anything but itself
    ['_', ['ISO-12 / SP02 / W_1']],
    ['%', ['ISO-3 / W%9']],
    ['.*', []],
    ['1 / .*', []],
    ['iş|4', ['İŞ|4 / boru / x']],
    ['|', ['İŞ|4 / boru / x']],
  ])('%s', async (search, expected) => {
    // a party nobody knows stands in the last one
    const found = (await keys(wide(), { search })).map((key) => key?.replace('?', 'boru'))
    expect(found.toSorted()).toEqual(expected.toSorted())
    expect(await counted(wide(), { search })).toBe(expected.length)
  })

  it('and for nothing the list is what it is', async () => {
    expect(await counted(wide(), { search: ' \u200d ' })).toBe(NUMBERS.length)
  })
})

describe('an earlier number', () => {
  it('finds its record and is told, a company in it neither found nor told to the others', async () => {
    const paper = record('paper', { key: 'W-2|@us_co', party: us, data: { paper_no: 'W-2' } })
    const other = record('paper', { key: 'X-1|@us_co', party: us, data: { paper_no: 'X-1' } })
    await db.add(world, [paper, other])
    await addKeys(db.owner, world, paper, ['W-0|@rakip_as', 'W-1|@rakip_as', 'W-2|@rakip_as'])
    const find = (who: Lister, search: string): Promise<readonly ListedRecord[]> =>
      rows(who, { type: 'paper', search })
    expect(await find(near(), 'w-1')).toMatchObject([
      { key: 'W-2 / Ömer Yapı', oldKey: ['W-1', { other: true }] },
    ])
    expect(await find(wide(), 'w-0')).toMatchObject([{ oldKey: ['W-0', 'Ada Boru'] }])
    // the number of today says it already
    for (const text of ['W-2', 'w-'])
      for (const row of await find(near(), text)) expect(row).not.toHaveProperty('oldKey')
    for (const text of ['rakip', '@', 'us_co', 'ada', '|'])
      for (const who of [near(), wide()])
        expect(await counted(who, { type: 'paper', search: text }), text).toBe(0)
    expect(await counted(near(), { type: 'paper', search: '-1' })).toBe(2)
  })

  it('is none of a record that is not seen, and a type without numbers is not found by its ids', async () => {
    const theirs = record('paper', { key: 'P-9|@rakip_as', party: them })
    const scrap = record('scrap', { party: us, id: '0190a000-0000-7000-8000-0000000000aa' })
    await db.add(world, [theirs, { ...scrap, key: scrap.id }])
    await addKeys(db.owner, world, theirs, ['P-8|@us_co'])
    expect(await counted(near(), { type: 'paper', search: 'P-8' })).toBe(0)
    expect(await counted(wide(), { type: 'paper', search: 'P-8' })).toBe(1)
    expect(await counted(near(), { type: 'scrap' })).toBe(1)
    expect(await counted(near(), { type: 'scrap', search: '0190a000' })).toBe(0)
  })
})

it('an earlier number is not looked for where the type does not keep it', async () => {
  const box = record('box', { key: 'T-2', data: { box_no: 'T-2' } })
  await db.add(world, [box])
  await addKeys(db.owner, world, box, ['T-1'])
  expect(await counted(wide(), { type: 'box', search: 'T-1' })).toBe(0)
  expect(await counted(wide(), { type: 'box', search: 'T-2' })).toBe(1)
})

describe('the bin', () => {
  it('has the deleted records of whoever may delete them, without their links, and nothing else', async () => {
    const gone = { deleted: true }
    const box = record('box', { key: 'B1' })
    const [ours, theirs, live] = [
      thing('SİLİNEN', { weight: 3 }, gone),
      thing('RAKİBİN', { weight: 3 }, { ...gone, party: them }),
      thing('DURAN', { weight: 3 }),
    ]
    await db.add(world, [box, ours, theirs, live], [link(ours, 'box', box, gone)])
    const [narrow, all] = [personIn(['near_deletes']), personIn(['all_deletes'])]
    const asked: Asked = { bin: true, columns: ['weight', 'box'] }
    expect(await rows(narrow, asked)).toMatchObject([
      { key: 'SİLİNEN', values: { weight: 3, box: { items: [], hasHidden: false } } },
    ])
    expect(await counted(narrow, { bin: true })).toBe(1)
    expect(await keys(all, { bin: true, sort: [{ field: 'weight' }], search: 'i' })).toHaveLength(2)
    expect(await keys(all, { bin: true, filter: { field: 'box', is_not: null } })).toEqual([])
    expect(await keys(all, { bin: true, filter: { field: 'weight', lt: 3 } })).toEqual([])
    // and the list has none of them
    expect(await keys(narrow)).toEqual(['DURAN'])
    expect(await counted(all)).toBe(1)
  })

  it('is only of what the person may delete, though they read more', async () => {
    const access = listAccess(['every', 'near_deletes'], { partyId: us })
    await db.add(world, [
      thing('BİZİM', {}, { deleted: true }),
      thing('RAKİBİN', {}, { deleted: true, party: them }),
    ])
    expect(await keys({ access, userId: me }, { bin: true })).toEqual(['BİZİM'])
  })
})

describe('a day', () => {
  const asksDay = { field: 'moment', lte: '2026-12-23' }
  const zone = (name: string): Promise<unknown> =>
    db.owner.query('update project set timezone = $2 where id = $1', [world.projectId, name])

  it('is one in the project: all of it is in "until" that day, and none of the next', async () => {
    await db.add(world, [
      thing('SON', { moment: '2026-12-23T20:59:59.999Z' }),
      thing('ERTESİ', { moment: '2026-12-23T21:00:00.000Z' }),
    ])
    await zone('Europe/Istanbul')
    expect(await keys(wide(), { filter: asksDay })).toEqual(['SON'])
    expect(await keys(wide(), { filter: { field: 'moment', is: '2026-12-24' } })).toEqual([
      'ERTESİ',
    ])
    await zone('UTC')
    expect(await counted(wide(), { filter: asksDay })).toBe(2)
  })

  it('is read by the database as by the program, whatever stands in its place', async () => {
    const days = ['2026-12-23', '1900-01-01', '2200-12-31', '2028-02-29']
    const others: readonly JsonValue[] = [
      ...['2026-02-30', '2027-02-29', '2026-13-01', '2026-00-10', '2026-03-00', '1899-12-31'],
      // the database would take these for a day
      ...[
        '2026-03-8 ',
        '2026-3-28 ',
        ' 2026-3-28',
        '2026-3-028',
        '2026-Mar-8',
        '2026-03-28 ',
        '2026.03.28',
      ],
      ...[
        '20260328',
        '0026-03-28',
        '2026-03-28\n',
        '2026-03-28 BC',
        'infinity',
        'today',
        'now',
        'x',
      ],
      ...['----------', '2026-03-2٨', '２026-03-28', '12026-03-2', '2201-01-01', '', 'null'],
      ...[2026, 20260328, 2026.1234567, true, null, {}, [], ['2026-03-28'], { day: '2026-03-28' }],
    ]
    for (const other of others)
      expect(typeof other === 'string' ? checkDay(other) : null).toBeNull()
    const at = (value: JsonValue): object => ({
      day: value,
      ends: { left: { loaded_day: value } },
    })
    await db.add(world, [
      ...days.map((day) => thing(day, at(day))),
      ...others.map((other, n) => thing(`OTHER ${String(n)}`, at(other))),
      thing('NOTHING'),
    ])
    for (const field of ['day', 'left.loaded_day'])
      expect(await keys(wide(), { filter: { not: { field, is: null } } })).toEqual([...days].sort())
  })

  // the first is known to the database alone, the second to nobody
  it.each(['Factory', 'Nowhere/Town'])(
    'in %s is refused, and everything else goes on',
    async (name) => {
      await db.add(world, [thing('A', { moment: '2026-12-23T10:00:00.000Z', day: '2026-12-23' })])
      await zone(name)
      const refused = { ok: false, code: 'time_zone_unknown' }
      const inside = { not: { any: [asksDay, { field: 'weight', is: 1 }] } }
      for (const filter of [asksDay, inside]) {
        expect(await ask(wide(), { filter })).toEqual(refused)
        expect(await db.inScope(world, (tx) => count(tx, world, wide(), { filter }))).toEqual(
          refused,
        )
      }
      for (const filter of [
        { field: 'moment', is: '2026-12-23T10:00:00.000Z' },
        { field: 'day', is: '2026-12-23' },
        { field: 'moment', is_not: null },
      ])
        expect(await counted(wide(), { filter })).toBe(1)
    },
  )
})

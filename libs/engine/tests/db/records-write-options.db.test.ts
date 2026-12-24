// What a cell can be set to (decision 0019 §1, `for: "write"`; decision 0024 §3, §7 S4): only of a field the person
// writes, only the records that fit the rest of the row, and beside the number what tells them apart. What is closed is
// told by none of it.
import { randomUUID } from 'node:crypto'
import type { JsonObject } from '@qualitek/definition'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { compileAccess, compileRecords, effectiveAccess, fieldOptions } from '../../src/index.ts'
import type { FieldOptions, OptionsRefused, OptionsRequest } from '../../src/index.ts'
import { ENTRY, RECORDS, writerWith } from '../entry-fixture.ts'
import { change, person, role } from '../support.ts'
import { named } from '../view-fixture.ts'
import { addPeople, nameParty } from './read-world.ts'
import { link, openTestDatabase, record } from './world.ts'
import type { TestDatabase, TestRecord, World } from './world.ts'

let db: TestDatabase
let world: World
const [us, them, main] = [randomUUID(), randomUUID(), randomUUID()]
const [me, gone] = [randomUUID(), randomUUID()]
const plan = (no: string, data = {}, more = {}): TestRecord =>
  record('plan', { key: no, data: { plan_no: no, ...data }, ...more })
const piece = (key: string): TestRecord => record('piece', { key })
const [p1, p2, bare] = [plan('P-1', { zone: 'north', keeper: us }), plan('P-2'), plan('P-3')]
const shut = plan('P-9', {}, { deleted: true })
const [a, b, c, d] = [piece('P-1|A'), piece('P-1|B'), piece('P-2|A'), piece('P-9|A')]
const hand = (no: string, party: string, data = {}): TestRecord =>
  record('hand', { key: no, party, data: { hand_no: no, firm: party, ...data } })
const [ours, theirs] = [hand('H-1', us, { nick: 'Usta' }), hand('H-2', them, { nick: 'Rakip' })]

beforeAll(async () => {
  db = await openTestDatabase()
  world = await db.project([
    { id: us, kind: 'subcontractor' },
    { id: them, kind: 'third_party' },
    { id: main, kind: 'main_contractor' },
  ])
  await nameParty(db.owner, us, 'us_co', 'Örnek İnşaat')
  await nameParty(db.owner, them, 'them_co', 'Rakip Yapı')
  await nameParty(db.owner, main, 'main_co', 'Uydurma Ana Firma')
  await addPeople(db.owner, world, [
    { id: me, name: 'Ben Kendim', party: us },
    { id: gone, name: 'Giden Kişi', party: us, active: false },
  ])
  await db.add(
    world,
    [p1, p2, bare, shut, a, b, c, d, ours, theirs],
    [
      ...[link(a, 'plan', p1), link(b, 'plan', p1), link(c, 'plan', p2), link(d, 'plan', shut)],
      // it stood on the other plan before
      link(c, 'plan', p1, { deleted: true }),
    ],
  )
})
afterAll(() => db.close())

type Asked = Partial<OptionsRequest> & { readonly field: string }
interface By {
  readonly roles?: readonly string[]
  readonly definition?: JsonObject
}
function options(
  request: Asked,
  { roles = ['writer'], definition = ENTRY }: By = {},
): Promise<FieldOptions | OptionsRefused> {
  const access = effectiveAccess(compileAccess(definition), person(roles, { partyId: us }))
  const grant = access.record('joint', 'read')
  if (grant === null) throw new Error('no grant')
  const reader = { access, models: compileRecords(definition), userId: me, at: world }
  const asked = { limit: 50, for: 'write', ...request } as const
  return db.inScope(world, (tx) => fieldOptions(tx, reader, grant, asked))
}
async function names(request: Asked, by: By = {}): Promise<readonly string[]> {
  const found = await options(request, by)
  if (!found.ok) throw new Error(found.code)
  return found.options.map(({ label }) => label)
}
const PIECES = ['P-1 / A', 'P-1 / B', 'P-2 / A', 'P-9 / A']

describe('the records that fit the row', () => {
  it('are those that stand on what its other link points to', async () => {
    expect(await names({ field: 'piece' })).toEqual(PIECES)
    expect(await names({ field: 'piece', with: { plan: p1.id } })).toEqual(PIECES.slice(0, 2))
    expect(await names({ field: 'piece', with: { plan: p2.id } })).toEqual(['P-2 / A'])
    expect(await names({ field: 'piece', with: { plan: bare.id } })).toEqual([])
    expect(await names({ field: 'piece', search: 'b', with: { plan: p1.id } })).toEqual(['P-1 / B'])
  })

  it('are none beside a record that is deleted, of another type or not there', async () => {
    for (const id of [shut.id, a.id, randomUUID()])
      expect(await names({ field: 'piece', with: { plan: id } })).toEqual([])
  })

  it('are all where the row says nothing of them, whatever else it names', async () => {
    for (const row of [{}, { zone: p1.id }, { nowhere: p1.id }, { constructor: p1.id }])
      expect(await names({ field: 'piece', with: row })).toEqual(PIECES)
    expect(await names({ field: 'plan', with: { plan: p1.id, piece: a.id } })).toHaveLength(3)
    // the names of what stands in a cell already
    const kept = { field: 'piece', ids: [c.id], with: { plan: p1.id } }
    expect(await names(kept)).toEqual(['P-2 / A'])
  })

  it('do not tell what a link says that the person does not see: it is one nobody knows', async () => {
    const definition = change(ENTRY, writerWith({ hidden_fields: { joint: ['plan'] } }))
    expect(await names({ field: 'piece', with: { plan: p2.id } }, { definition })).toEqual(PIECES)
    // a plan they do not see leaves nothing, as one that is not there
    const set = role({ records: { ...RECORDS, plan: [] } })
    const blind = change(ENTRY, { at: ['roles', 'writer'], set })
    const found = await names({ field: 'piece', with: { plan: p1.id } }, { definition: blind })
    expect(found).toEqual([])
  })
})

describe('what stands beside the number', () => {
  const describePlan = {
    columns: [
      { path: 'zone', label: named('zone'), type: 'choice', list: 'zones' },
      { path: 'keeper', label: named('keeper'), type: 'party' },
    ],
    lists: {
      zones: [
        { id: 'north', label: named('north'), active: true },
        { id: 'south', label: named('south'), active: true },
      ],
    },
  }

  it('is what the type describes itself by, of those that have it', async () => {
    expect(await options({ field: 'plan' })).toEqual({
      ...{ ok: true, hasMore: false, describe: describePlan },
      options: [
        {
          ...{ id: p1.id, label: 'P-1' },
          values: { zone: 'north', keeper: { id: us, name: 'Örnek İnşaat' } },
        },
        { id: p2.id, label: 'P-2' },
        { id: bare.id, label: 'P-3' },
      ],
    })
    // a type that says nothing of itself, and a filter, which asks for names alone
    expect(await options({ field: 'piece' })).not.toHaveProperty('describe')
    const filter = await options({ field: 'plan', for: 'filter' })
    expect(filter).not.toHaveProperty('describe')
    expect(JSON.stringify(filter)).not.toContain('north')
  })

  it('of a place of a link is the same as of any link', async () => {
    const found = await options({ field: 'hands[1]', search: 'h-1' })
    expect(found).toMatchObject({ options: [{ label: 'H-1', values: { nick: 'Usta' } }] })
    expect(await options({ field: 'hands', search: 'h-1' })).toEqual(found)
  })

  it('leaves out what is closed, and the answer is the one of a type that never had it', async () => {
    const closed = change(ENTRY, writerWith({ hidden_fields: { plan: ['zone'] } }))
    const never = change(ENTRY, { at: ['record_types', 'plan', 'describe'], set: ['keeper'] })
    const answer = await options({ field: 'plan' }, { definition: closed })
    expect(answer).toEqual(await options({ field: 'plan' }, { definition: never }))
    expect(JSON.stringify(answer)).not.toMatch(/zone|north/)
    const both = change(ENTRY, writerWith({ hidden_fields: { plan: ['zone', 'keeper'] } }))
    const none = change(ENTRY, { at: ['record_types', 'plan', 'describe'], remove: true })
    const nothing = await options({ field: 'plan' }, { definition: both })
    expect(nothing).toEqual(await options({ field: 'plan' }, { definition: none }))
    expect(nothing).not.toHaveProperty('describe')
  })

  it('is nothing to whoever sees the type only at the end of a link', async () => {
    const set = role({ modules: ['jobs', 'site'], records: RECORDS })
    const definition = change(ENTRY, { at: ['roles', 'writer'], set })
    expect(await options({ field: 'plan' }, { definition })).toEqual({
      ...{ ok: true, hasMore: false },
      options: [p1, p2, bare].map(({ id, key }) => ({ id, label: key })),
    })
  })

  it('and the numbers are only of records the person sees', async () => {
    const by = { roles: ['own_writer'] }
    const found = await options({ field: 'hands[0]' }, by)
    expect(found).toMatchObject({ options: [{ id: ours.id, values: { nick: 'Usta' } }] })
    expect(JSON.stringify(found)).not.toMatch(/Rakip|H-2/)
    expect(await names({ field: 'hands[0]', ids: [theirs.id] }, by)).toEqual([])
  })
})

describe('companies and people', () => {
  it('are all companies of the project, with those marked that open the record to others', async () => {
    const all = [
      { id: us, label: 'Örnek İnşaat' },
      { id: them, label: 'Rakip Yapı' },
      { id: main, label: 'Uydurma Ana Firma' },
    ]
    expect(await options({ field: 'tester' })).toEqual({ ok: true, options: all, hasMore: false })
    const owners = all.map((one) => (one.id === main ? { ...one, shares: true } : one))
    expect(await options({ field: 'firm' })).toEqual({ ok: true, options: owners, hasMore: false })
    // whoever writes the field may name any of them (decision 0019 §1); a filter tells less
    const by = { roles: ['own_writer'] }
    expect(await names({ field: 'tester' }, by)).toHaveLength(3)
    expect(await names({ field: 'tester', for: 'filter' }, by)).toEqual(['Örnek İnşaat'])
  })

  it('are the members of today', async () => {
    expect(await names({ field: 'boss' })).toEqual(['Ben Kendim'])
  })
})

describe('a field', () => {
  const readOnly = (path: string): object => ({ ok: false, code: 'field_read_only', path })

  it('that the person does not write says so, and one they do not see is not there', async () => {
    for (const field of ['plan', 'piece', 'hands[0]', 'tester', 'boss'])
      expect(await options({ field }, { roles: ['looker'] })).toEqual(readOnly(field))
    const fields = { readonly_fields: { joint: ['piece'] }, hidden_fields: { joint: ['tester'] } }
    const definition = change(ENTRY, writerWith(fields))
    expect(await options({ field: 'piece' }, { definition })).toEqual(readOnly('piece'))
    for (const field of ['tester', 'nowhere', 'constructor', ''])
      expect(await options({ field }, { definition })).toEqual({ ok: false, code: 'unknown_field' })
  })

  it('is written by whoever opens records, and by whoever changes them', async () => {
    for (const one of ['opener', 'fixer'])
      expect(await names({ field: 'plan' }, { roles: [one] })).toHaveLength(3)
    // they do not choose whose the record is
    expect(await options({ field: 'firm' }, { roles: ['own_writer'] })).toEqual(readOnly('firm'))
  })

  it('of a linked record, or one the engine writes, is nobody’s to write', async () => {
    for (const field of ['plan.keeper', 'plan.zone', 'created_by', 'volume'])
      expect(await options({ field })).toEqual(readOnly(field))
  })

  it('without such options is refused by its name', async () => {
    for (const field of ['zone', 'size', 'joint_no', 'left.heat'])
      expect(await options({ field })).toEqual({ ok: false, code: 'not_filterable', path: field })
  })
})

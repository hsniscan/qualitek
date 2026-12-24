// What a filter can be set to (decision 0019 §1, "Seçenek kutusu"): records, companies and people, and of them only what
// the person may be shown. What is left out is left out of the names as well, and nothing says that it is there.
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { compileAccess, compileRecords, fieldOptions } from '../../src/index.ts'
import type { FieldOptions, OptionsRefused, OptionsRequest } from '../../src/index.ts'
import { f } from '../records/made-up.ts'
import { change, role } from '../support.ts'
import { LIST_DEFINITION, listAccess } from './list-world.ts'
import { addPeople, nameParty } from './read-world.ts'
import { openTestDatabase, record } from './world.ts'
import type { TestDatabase, TestRecord, World } from './world.ts'

const DEFINITION = change(
  LIST_DEFINITION,
  ...['near_things', 'every'].map((role) => ({
    at: ['roles', role, 'records', 'job'],
    set: ['read'],
  })),
  // beside a role of one company: every record of the one type, and of no other
  ...['thing', 'job'].map((type) => ({
    at: ['roles', `every_${type}`],
    set: role({ records: { [type]: ['read'] } }),
  })),
  { at: ['record_types', 'thing', 'fields', 'by'], set: f('user') },
  { at: ['record_types', 'thing', 'fields', 'chief'], set: f('user', { roles: ['every'] }) },
  { at: ['record_types', 'thing', 'fields', 'sheet'], set: f('link', { to: 'paper' }) },
  { at: ['record_types', 'thing', 'fields', 'rest'], set: f('link', { to: 'scrap' }) },
)
const compiled = compileAccess(DEFINITION)
const models = compileRecords(DEFINITION)

let db: TestDatabase
let world: World
const [us, them] = [randomUUID(), randomUUID()]
const [me, mate, left, rival] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()]
let ours: TestRecord
let theirs: TestRecord
let gone: TestRecord

beforeAll(async () => {
  db = await openTestDatabase()
  world = await db.project([
    { id: us, kind: 'subcontractor' },
    { id: them, kind: 'subcontractor' },
  ])
  await nameParty(db.owner, us, 'us_co', 'Örnek İnşaat')
  await nameParty(db.owner, them, 'them_co', 'Rakip Yapı')
  await addPeople(db.owner, world, [
    { id: me, name: 'Ben Kendim', party: us },
    { id: mate, name: 'Işıl Bizden', party: us },
    { id: left, name: 'Giden Kişi', party: us, active: false },
    { id: rival, name: 'Rakip Kişi', party: them },
  ])
  await db.owner.query(`update project_member set role_keys = '{every}' where user_id = $1`, [mate])
  ours = record('job', { key: 'İŞ-1', party: us })
  theirs = record('job', { key: 'İŞ-2', party: them })
  gone = record('job', { key: 'İŞ-3', party: us, deleted: true })
  await db.add(world, [
    ...[ours, theirs, gone],
    ...Array.from({ length: 5 }, (_, n) => record('job', { key: `NO-${String(n)}`, party: us })),
    record('paper', { key: 'WPS-1|@them_co', party: them }),
    record('scrap', { party: us }),
  ])
})
afterAll(() => db.close())

type Asked = Partial<OptionsRequest> & { readonly field: string }
/** `roles`: one, or several with a space between them. */
function options(roles: string, request: Asked): Promise<FieldOptions | OptionsRefused> {
  const access = listAccess(roles.split(' '), { partyId: us }, compiled)
  const grant = access.record('thing', 'read')
  if (grant === null) throw new Error('no grant')
  const reader = { access, models, userId: me, at: world }
  return db.inScope(world, (tx) => fieldOptions(tx, reader, grant, { limit: 50, ...request }))
}
async function names(role: string, request: Asked): Promise<readonly string[]> {
  const found = await options(role, request)
  if (!found.ok) throw new Error(found.code)
  return found.options.map(({ label }) => label)
}

describe('the records a link can point to', () => {
  it('are those the person sees, by their numbers', async () => {
    expect(await names('every', { field: 'origin', search: 'iş' })).toEqual(['İŞ-1', 'İŞ-2'])
    expect(await names('near_things', { field: 'origin', search: 'iş' })).toEqual(['İŞ-1'])
    expect(await names('near_things', { field: 'origin', search: 'iş-2' })).toEqual([])
  })

  it('come a page at a time, and say when there are more', async () => {
    const first = await options('every', { field: 'origin', search: 'no-', limit: 3 })
    expect(first).toMatchObject({ ok: true, hasMore: true })
    const all = await options('every', { field: 'origin', search: 'no-', limit: 5 })
    expect(all).toMatchObject({ ok: true, hasMore: false })
    expect(all.ok && all.options).toHaveLength(5)
  })

  it('by their ids are named to whoever sees them; closed, deleted and never there are one answer', async () => {
    const ids = [ours.id, theirs.id, gone.id, randomUUID()]
    expect(await options('near_things', { field: 'origin', ids })).toEqual({
      ...{ ok: true, hasMore: false },
      options: [{ id: ours.id, label: 'İŞ-1' }],
    })
    expect(await names('every', { field: 'origin', ids })).toEqual(['İŞ-1', 'İŞ-2'])
  })

  it('are called what a cell calls them, and without a number they are not offered', async () => {
    expect(await names('every', { field: 'sheet' })).toEqual(['WPS-1 / Rakip Yapı'])
    expect(await names('near_things', { field: 'sheet' })).toEqual([])
    // the name of a company is not looked for in a number
    expect(await names('every', { field: 'sheet', search: 'them_co' })).toEqual([])
    expect(await names('every', { field: 'rest' })).toEqual([])
  })
})

describe('companies and people', () => {
  it('of somebody of one company are their own', async () => {
    expect(await names('every', { field: 'maker' })).toEqual(['Örnek İnşaat', 'Rakip Yapı'])
    expect(await names('near_things', { field: 'maker' })).toEqual(['Örnek İnşaat'])
    expect(await names('near_things', { field: 'maker', ids: [them, us] })).toEqual([
      'Örnek İnşaat',
    ])
    const wide = await names('every', { field: 'by' })
    expect(wide).toEqual(['Ben Kendim', 'Işıl Bizden', 'Rakip Kişi'])
    for (const field of ['by', 'created_by'])
      expect(await names('near_things', { field })).toEqual(['Ben Kendim', 'Işıl Bizden'])
    expect(await names('near_things', { field: 'by', ids: [rival, mate] })).toEqual(['Işıl Bizden'])
  })

  it('are found by a part of the name, however it is typed', async () => {
    expect(await names('every', { field: 'maker', search: 'INSAAT' })).toEqual([])
    expect(await names('every', { field: 'maker', search: 'örnek i' })).toEqual(['Örnek İnşaat'])
    expect(await names('every', { field: 'by', search: 'IŞIL' })).toEqual(['Işıl Bizden'])
    const page = await options('every', { field: 'by', limit: 2 })
    expect(page).toMatchObject({ ok: true, hasMore: true })
  })

  it('of a linked record are those told of on that record, not on the one the filter is of', async () => {
    const [ours, all] = [['Örnek İnşaat'], ['Örnek İnşaat', 'Rakip Yapı']]
    const [mates, everybody] = [
      ['Ben Kendim', 'Işıl Bizden'],
      ['Ben Kendim', 'Işıl Bizden', 'Rakip Kişi'],
    ]
    for (const [roles, onThing, onJob] of [
      ['near_things', false, false],
      ['near_things every_thing', true, false],
      ['near_things every_job', false, true],
    ] as const) {
      expect(await names(roles, { field: 'maker' }), roles).toEqual(onThing ? all : ours)
      expect(await names(roles, { field: 'origin.checker' }), roles).toEqual(onJob ? all : ours)
      expect(await names(roles, { field: 'by' }), roles).toEqual(onThing ? everybody : mates)
      const uploader = await names(roles, { field: 'origin.uploader' })
      expect(uploader, roles).toEqual(onJob ? everybody : mates)
      const byId = await names(roles, { field: 'origin.uploader', ids: [rival, mate] })
      expect(byId, roles).toEqual(onJob ? ['Işıl Bizden', 'Rakip Kişi'] : ['Işıl Bizden'])
    }
  })

  it('who left are not offered, and keep the name of a filter that asks for them', async () => {
    expect(await names('every', { field: 'by', search: 'giden' })).toEqual([])
    expect(await names('every', { field: 'by', ids: [left] })).toEqual(['Giden Kişi'])
  })

  it('are those of the roles the field asks for', async () => {
    expect(await names('every', { field: 'chief' })).toEqual(['Işıl Bizden'])
  })
})

describe('a field', () => {
  it('that is hidden is one that is not there', async () => {
    for (const field of ['secret', 'nowhere', 'origin[0]', 'constructor'])
      expect(await options('near_things', { field })).toEqual({ ok: false, code: 'unknown_field' })
  })

  it('without such options is refused by its name', async () => {
    for (const field of ['mark', 'colour', 'weight', 'part.box.box_no'])
      expect(await options('every', { field })).toEqual({
        ...{ ok: false, code: 'not_filterable', path: field },
      })
    // who changed a record last is not asked for by somebody of one company (decision 0019 §1)
    expect(await options('near_things', { field: 'updated_by' })).toMatchObject({
      code: 'not_filterable',
    })
    expect(await names('every', { field: 'updated_by', search: 'ben' })).toEqual(['Ben Kendim'])
  })
})

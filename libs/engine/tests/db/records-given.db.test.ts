// What a linked record gives to a new row (decision 0024 §5.1) comes with the answer that says which record is meant:
// with the list a cell is set from, and with what a typed number is. Nothing is told that the person does not see there
// or may not write here; the answer is the one of a definition that never said it.
import { randomUUID } from 'node:crypto'
import type { JsonObject } from '@qualitek/definition'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  compileAccess,
  compileRecords,
  effectiveAccess,
  fieldOptions,
  resolveTexts,
} from '../../src/index.ts'
import type {
  FieldOptions,
  OptionsRefused,
  RecordGrant,
  RecordReader,
  ResolvedTexts,
} from '../../src/index.ts'
import { ENTRY, JOINT_VIEW, RECORDS, writerWith } from '../entry-fixture.ts'
import { change, person, role } from '../support.ts'
import { named } from '../view-fixture.ts'
import { nameParty } from './read-world.ts'
import { link, openTestDatabase, record } from './world.ts'
import type { TestDatabase, TestRecord, World } from './world.ts'

const lead = { type: 'link', to: 'hand', label: named('lead') }
const tables = (...also: readonly unknown[]): JsonObject =>
  change(
    ENTRY,
    { at: ['record_types', 'plan', 'fields', 'lead'], set: lead },
    { at: ['record_types', 'joint', 'fields', 'lead'], set: lead },
    {
      at: ['views', 'joints'],
      set: {
        ...{ ...JOINT_VIEW, columns: [...JOINT_VIEW.columns, 'lead'] },
        new_row: { carry: [{ field: 'plan', with: ['piece', ...also] }] },
      },
    },
  )
const same = (field: string): object => ({ field, from: field })
const GIVEN = tables(same('zone'), same('lead'))
const ALONG = tables('zone', 'lead')

let db: TestDatabase
let world: World
const [us, them] = [randomUUID(), randomUUID()]
const plan = (no: string, data = {}): TestRecord =>
  record('plan', { key: no, data: { plan_no: no, ...data } })
const hand = (no: string, party: string, more = {}): TestRecord =>
  record('hand', { key: no, party, data: { hand_no: no, firm: party }, ...more })
const [whole, bare, half] = [plan('P-1', { zone: 'north' }), plan('P-2'), plan('P-3')]
const [ours, gone] = [hand('H-1', us), hand('H-2', them, { deleted: true })]

beforeAll(async () => {
  db = await openTestDatabase()
  world = await db.project([
    { id: us, kind: 'subcontractor' },
    { id: them, kind: 'third_party' },
  ])
  await nameParty(db.owner, us, 'us_co', 'Örnek İnşaat')
  await db.add(
    world,
    [whole, bare, half, ours, gone],
    [link(whole, 'lead', ours), link(half, 'lead', gone)],
  )
})
afterAll(() => db.close())

interface By {
  readonly roles?: readonly string[]
  readonly definition?: JsonObject
}
interface Reads {
  readonly grant: RecordGrant<'read'>
  readonly reader: RecordReader
}
function reads({ roles = ['writer'], definition = GIVEN }: By): Reads {
  const access = effectiveAccess(compileAccess(definition), person(roles, { partyId: us }))
  const grant = access.record('joint', 'read')
  if (grant === null) throw new Error('no grant')
  const reader = { access, models: compileRecords(definition), userId: randomUUID(), at: world }
  return { grant, reader }
}
const listed = (
  by: By = {},
  more: object = {},
  field = 'plan',
): Promise<FieldOptions | OptionsRefused> => {
  const { grant, reader } = reads(by)
  const asked = { field, limit: 50, for: 'write', ...more } as const
  return db.inScope(world, (tx) => fieldOptions(tx, reader, grant, asked))
}
const typed = (
  texts: readonly string[],
  by: By = {},
  field = 'plan',
): Promise<ResolvedTexts | OptionsRefused> => {
  const { grant, reader } = reads(by)
  const resolve = texts.map((text) => ({ text }))
  return db.inScope(world, (tx) => resolveTexts(tx, reader, grant, { field, resolve }))
}
const LEAD = {
  items: [expect.objectContaining({ id: ours.id, key: 'H-1' })] as unknown,
  hasHidden: false,
}
const WHOLE = { zone: 'north', lead: LEAD }

describe('what the linked record gives', () => {
  it('comes with what a typed number is', async () => {
    expect(await typed(['P-1', 'P-2', 'P-9'])).toEqual({
      ok: true,
      resolved: [{ id: whole.id, gives: WHOLE }, { id: bare.id }, { missing: true }],
    })
  })

  it('comes with the list, beside what tells the records apart, and by their ids', async () => {
    for (const more of [{}, { ids: [whole.id, bare.id, half.id] }])
      expect(await listed({}, more)).toMatchObject({
        options: [{ id: whole.id, values: { zone: 'north' }, gives: WHOLE }, {}, {}],
      })
    const found = await listed()
    if (!found.ok) throw new Error(found.code)
    expect(found.options.slice(1).filter((one) => 'gives' in one)).toEqual([])
    // a filter gives nothing, nor does another link of the row
    expect(JSON.stringify(await listed({}, { for: 'filter' }))).not.toContain('gives')
    expect(JSON.stringify(await listed({}, {}, 'lead'))).not.toContain('gives')
    expect(await typed(['H-1'], {}, 'lead')).toEqual({ ok: true, resolved: [{ id: ours.id }] })
  })

  it('names no record that is not shown: it is as if nothing stood there', async () => {
    expect(await typed(['P-3'])).toEqual({ ok: true, resolved: [{ id: half.id }] })
    expect(JSON.stringify(await listed())).not.toMatch(/H-2|hasDeleted/)
  })
})

describe('is told to nobody who does not see it there or may not write it here', () => {
  const answers = async (definition: JsonObject): Promise<readonly string[]> =>
    [await listed({ definition }), await typed(['P-1', 'P-3'], { definition })].map((one) =>
      JSON.stringify(one),
    )
  const CASES = {
    'the field of the linked record is hidden': writerWith({ hidden_fields: { plan: ['zone'] } }),
    'the field of the row is hidden': writerWith({ hidden_fields: { joint: ['zone'] } }),
    'the field of the row is only read': writerWith({ readonly_fields: { joint: ['zone'] } }),
  }
  it.each(Object.entries(CASES))('%s', async (_name, closed) => {
    const never = tables('zone', same('lead'))
    expect(await answers(change(GIVEN, closed))).toEqual(await answers(change(never, closed)))
    const [, resolved] = await answers(change(GIVEN, closed))
    expect(resolved).not.toMatch(/zone|north/)
    expect(resolved).toContain('lead')
  })

  it('who sees the linked records only by their number', async () => {
    const at = ['roles', 'writer']
    const set = role({ modules: ['jobs', 'site'], records: { ...RECORDS, plan: [] } })
    const seen = await answers(change(GIVEN, { at, set }))
    expect(seen).toEqual(await answers(change(ALONG, { at, set })))
    expect(seen.join()).not.toMatch(/gives|north/)
  })

  it('and in a definition from before nobody', async () => {
    expect((await answers(ALONG)).join()).not.toContain('gives')
  })
})

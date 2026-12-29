// The card of a record over HTTP on a real database and the repository's own packages (decision 0032, part A; K2, K3):
// what it is made of, the record with what says nothing on it, and what points to it. A record that is not seen, is in
// the bin or was never there has one answer, and what is not seen is not counted.
import { randomUUID } from 'node:crypto'
import type { Hono } from 'hono'
import type { CardDefinition, CellWrite, LinkedGroup } from '@qualitek/engine'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { loadCatalog } from '../packages/catalog.ts'
import { packagesDeps } from '../packages/setup.ts'
import { createDbHarness, type DbHarness } from '../test-support/db-harness.ts'
import { call } from '../test-support/fakes.ts'
import { failure, installed, ownedProject } from '../test-support/installs.ts'
import {
  newMember,
  newParty,
  personOf,
  query,
  type Person,
  type Place,
} from '../test-support/people-db.ts'
import { asOwner } from '../test-support/projects.ts'

vi.setConfig({ testTimeout: 60_000 })

const NOT_FOUND = failure('not_found')
const WRONG_PAGE = failure('validation_failed', { fields: [{ field: 'after', rule: 'invalid' }] })

let h: DbHarness | undefined
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}
let app: Hono
let place: Place
let sub: Person
let rival: Person
let lab: Person
let labAndInspector: Person
let parties: Readonly<Record<'us' | 'them' | 'main' | 'lab', string>>

interface Made {
  readonly type: string
  readonly key: string
  readonly party?: string
  readonly second?: string
  readonly data?: object
}
async function add({ type, key, party, second, data = {} }: Made): Promise<string> {
  const id = randomUUID()
  await asOwner(harness().db, [
    [
      `insert into record (id, account_id, project_id, type, key, party_id, second_party_id, data,
                           definition_version_id, created_by, updated_by)
       select $1, p.account_id, p.id, $3, $4, $5, $6, $7, p.current_definition_id, $8, $8
         from project p where p.id = $2`,
      [
        id,
        place.projectId,
        type,
        key,
        party ?? null,
        second ?? null,
        JSON.stringify(data),
        place.user.id,
      ],
    ],
  ])
  return id
}
const link = (from: string, field: string, to: string, position = 0): Promise<unknown> =>
  asOwner(harness().db, [
    [
      `insert into record_link (account_id, project_id, from_id, field, to_id, position, created_by)
       select account_id, project_id, id, $2, $3, $4, created_by from record where id = $1`,
      [from, field, to, position],
    ],
  ])
const remove = (id: string): Promise<unknown> =>
  asOwner(harness().db, [
    ['update record set deleted_at = now(), deleted_by = created_by where id = $1', [id]],
  ])

type Asker = Pick<Person, 'user'>
const ask = ({ user }: Asker, path: string): Promise<Response> =>
  call(app, `/api/projects/${place.projectId}/${path}`, { cookie: user.cookie })
/** Status and body: what of an answer could tell one from another. */
const said = async (who: Asker, path: string): Promise<readonly [number, unknown]> => {
  const res = await ask(who, path)
  return [res.status, await res.json()]
}
async function given<T>(who: Asker, path: string): Promise<T> {
  const [status, body] = await said(who, path)
  expect(status, path).toBe(200)
  return (body as { data: T }).data
}
interface Linked {
  readonly groups: readonly LinkedGroup[]
  readonly stamp: string
}
const linkedTo = (who: Asker, type: string, id: string, rest = ''): Promise<Linked> =>
  given<Linked>(who, `records/${type}/${id}/linked${rest}`)
const counts = ({ groups }: Linked): object =>
  Object.fromEntries(groups.map(({ type, field, count }) => [`${type}.${field}`, count]))
const further = (group: string, after: string): string => `?group=${group}&after=${after}`

beforeAll(async () => {
  h = await createDbHarness()
  app = h.app({ packages: packagesDeps(loadCatalog()) }).app
  const own = await ownedProject(app)
  await installed(app, own, ['core', 'welding', 'piping'])
  place = { ...own, page: personOf(app, own.user).page }
  parties = {
    us: await newParty(place, 'subcontractor'),
    them: await newParty(place, 'subcontractor'),
    main: await newParty(place, 'main_contractor'),
    lab: await newParty(place, 'third_party'),
  }
  const member = (roleKeys: string[], partyId: string): Promise<Person> =>
    newMember(app, harness().db, place, { roleKeys, partyId })
  sub = await member(['subcon_quality'], parties.us)
  rival = await member(['subcon_quality'], parties.them)
  lab = await member(['ndt_contractor'], parties.lab)
  labAndInspector = await member(['ndt_contractor', 'third_party'], parties.lab)
})
afterAll(async () => {
  await h?.close()
})

/** A line with a weld of ours and two of the rival; the NDT company was asked for ours and for one of the rival's. */
async function madeLine(): Promise<
  Readonly<Record<'line' | 'iso' | 'ours' | 'theirs' | 'third' | 'request' | 'welder', string>>
> {
  const tag = randomUUID().slice(0, 8)
  const { us, them } = parties
  const line = await add({ type: 'line', key: `L-${tag}`, data: { line_no: `L-${tag}` } })
  const iso = await add({ type: 'isometric', key: `ISO-${tag}`, party: us })
  const welder = await add({ type: 'welder', key: `K-${tag}`, party: us, data: { name: 'Ada' } })
  const weld = (no: string, party: string, data: object = {}): Promise<string> =>
    add({ type: 'weld', key: `ISO-${tag}||${no}`, party, data: { weld_no: no, ...data } })
  const ours = await weld('W1', us, { size_inch: 6, weld_type: 'bw' })
  const theirs = await weld('W2', them)
  const third = await weld('W3', them)
  await link(iso, 'line', line)
  for (const id of [ours, theirs, third]) {
    await link(id, 'line', line)
    await link(id, 'iso', iso)
  }
  // twice in our weld, once in that of the rival
  await link(ours, 'welders', welder, 0)
  await link(ours, 'welders', welder, 2)
  await link(theirs, 'welders', welder, 1)
  const request = await add({
    type: 'ndt_request',
    key: `R-${tag}`,
    party: us,
    second: parties.lab,
  })
  await link(request, 'welds', ours, 0)
  await link(request, 'welds', theirs, 1)
  return { line, iso, ours, theirs, third, request, welder }
}

describe('what a card is made of', () => {
  it('comes with the person and the stamp of the table, the record and what is linked', async () => {
    const { ours } = await madeLine()
    const card = await given<CardDefinition & { stamp: string; person: string }>(sub, 'cards/weld')
    expect(card).toMatchObject({ type: 'weld', person: sub.user.id })
    expect(card.tabs.map(({ id }) => id)).toContain('general')
    const table = await given<{ stamp: string }>(sub, 'views/weld_log_grid')
    const record = await given<{ stamp: string }>(sub, `records/weld/${ours}`)
    const { stamp } = await linkedTo(sub, 'weld', ours)
    expect([record.stamp, stamp, card.stamp]).toEqual([table.stamp, table.stamp, table.stamp])
    expect((await given<{ stamp: string }>(rival, 'cards/weld')).stamp).not.toBe(card.stamp)
  })

  it('is not there for a type the person does not read, as for one that is none', async () => {
    const none = await said(lab, 'cards/no_such_type')
    expect(none).toEqual([404, NOT_FOUND])
    for (const type of ['pqr', 'wps', 'welder', 'constructor'])
      expect(await said(lab, `cards/${type}`), type).toEqual(none)
    expect((await said(lab, 'cards/Weld'))[0]).toBe(400)
  })

  it('names nothing that is closed to the person', async () => {
    const [ownCard, labCard] = [await said(place, 'cards/weld'), await said(lab, 'cards/weld')]
    const names = (body: unknown): string => JSON.stringify(body)
    expect(names(ownCard)).toMatch(/linked:penalty_assignment\.source_weld/)
    expect(names(labCard)).not.toMatch(/penalty_assignment|repair_of|noi_no|test_package/)
  })
})

/** What is written into a field of the first tab, by its path; of a group that of its column. */
const writesOn = ({ tabs }: CardDefinition): Readonly<Record<string, CellWrite>> =>
  Object.fromEntries(
    (tabs[0]?.boxes ?? []).flatMap((box) => {
      const fields = box.kind === 'group' ? box.columns : 'fields' in box ? box.fields : []
      return fields.flatMap(({ path, write }) => (write === undefined ? [] : [[path, write]]))
    }),
  )

describe('what is written on a card', () => {
  it('is what the person changes, as the table says it', async () => {
    const mine = writesOn(await given<CardDefinition>(sub, 'cards/weld'))
    expect(mine['weld_date']).toEqual({
      ...{ field: 'weld_date', required: false, only: 'update', happened: true },
    })
    expect(mine['heat_no']).toMatchObject({ field: 'sides.heat_no' })
    expect(mine['heat_no']).not.toHaveProperty('item')
    expect(mine['welders[1]']).toMatchObject({ field: 'welders', slot: 1 })
    // its own welds, which it gives to nobody else
    expect(mine).not.toHaveProperty('company')
    const looks = await said(lab, 'cards/weld')
    expect(looks[0]).toBe(200)
    expect(JSON.stringify(looks)).not.toContain('"write"')
  })

  it('is nothing in an archived project, and all of it again when it is brought back', async () => {
    const before = await given<CardDefinition>(place, 'cards/weld')
    expect(Object.keys(writesOn(before)).length).toBeGreaterThan(20)
    const become = (status: string): Promise<unknown> =>
      asOwner(harness().db, [
        ['update project set status = $2 where id = $1', [place.projectId, status]],
      ])
    await become('archived')
    try {
      for (const type of ['weld', 'isometric', 'wps']) {
        const [status, body] = await said(place, `cards/${type}`)
        expect(status).toBe(200)
        expect(JSON.stringify(body), type).not.toContain('"write"')
      }
    } finally {
      await become('active')
    }
    expect(await given(place, 'cards/weld')).toEqual(before)
  })
})

describe('the record of a card', () => {
  it('says which fields say nothing on it, and only of those the person sees', async () => {
    const weld = await add({ type: 'weld', key: `I-${randomUUID()}||W1`, party: parties.us })
    const again = await add({
      ...{ type: 'weld', key: `I-${randomUUID()}||W2`, party: parties.us },
      data: { is_repair: true, cancel_flag: 'cancelled', cancel_reason: 'x' },
    })
    const unmet = async (who: Asker, id: string): Promise<readonly string[]> =>
      (await given<{ unmet: readonly string[] }>(who, `records/weld/${id}`)).unmet
    expect(await unmet(place, weld)).toEqual(expect.arrayContaining(['cancel_reason', 'repair_of']))
    const all = await unmet(place, again)
    expect(all).not.toContain('repair_of')
    expect(all).not.toContain('cancel_reason')
  })
})

describe('what points to a record', () => {
  it('is counted and told of what the person sees, each record once', async () => {
    const { line, welder, ours } = await madeLine()
    expect(counts(await linkedTo(place, 'line', line))).toEqual({
      ...{ 'weld.line': 3, 'isometric.line': 1 },
    })
    expect(counts(await linkedTo(sub, 'line', line))).toMatchObject({ 'weld.line': 1 })
    const { groups } = await linkedTo(sub, 'line', line)
    const welds = groups.find(({ type }) => type === 'weld')
    expect(welds).toMatchObject({ type: 'weld', field: 'line', count: 1, hasMore: false })
    expect(welds).not.toHaveProperty('isMore')
    expect(welds?.records.map(({ id }) => id)).toEqual([ours])
    expect(welds?.records[0]?.key).toMatch(/^ISO-.*W1$/)
    // the values are those of the columns, and nothing more
    const heads = welds?.columns.map(({ path }) => path.split(/[.[]/u)[0])
    expect(Object.keys(welds?.records[0]?.values ?? {}).toSorted()).toEqual(
      [...new Set(heads)].toSorted(),
    )
    // our welder stands in two places of one weld
    expect(counts(await linkedTo(place, 'welder', welder))).toEqual({ 'weld.welders': 2 })
    expect(counts(await linkedTo(sub, 'welder', welder))).toEqual({ 'weld.welders': 1 })
  })

  it('is so for an NDT company, and for whoever has two roles', async () => {
    const { ours, request } = await madeLine()
    for (const who of [lab, labAndInspector]) {
      const { groups } = await linkedTo(who, 'weld', ours)
      expect(counts({ groups, stamp: '' })).toEqual({ 'ndt_request.welds': 1 })
      expect(groups[0]?.records.map(({ id }) => id)).toEqual([request])
    }
  })

  it('leaves out what is in the bin, and a link that was taken away', async () => {
    const { line, theirs, third } = await madeLine()
    await remove(theirs)
    await asOwner(harness().db, [
      [
        `update record_link set deleted_at = now(), deleted_by = created_by where from_id = $1 and field = 'line'`,
        [third],
      ],
    ])
    expect(counts(await linkedTo(place, 'line', line))).toMatchObject({ 'weld.line': 1 })
  })

  it('goes on after the last one, fifty at a time, in the order of the numbers', async () => {
    const tag = randomUUID().slice(0, 8)
    const line = await add({ type: 'line', key: `L-${tag}` })
    // both companies see the line, by an isometric of theirs on it
    for (const party of [parties.us, parties.them])
      await link(await add({ type: 'isometric', key: `I-${tag}-${party}`, party }), 'line', line)
    await asOwner(harness().db, [
      [
        `with w as (
           insert into record (id, account_id, project_id, type, key, party_id, data, definition_version_id,
                               created_by, updated_by)
           select gen_random_uuid(), p.account_id, p.id, 'weld', $2 || '||' || lpad(n::text, 4, '0'),
                  case when n % 10 = 0 then $4::uuid else $3::uuid end, '{}', p.current_definition_id, $5, $5
             from project p, generate_series(1, 1120) n where p.id = $1 returning *)
         insert into record_link (account_id, project_id, from_id, field, to_id, position, created_by)
         select account_id, project_id, id, 'line', $6, 0, created_by from w`,
        [place.projectId, `M-${tag}`, parties.us, parties.them, place.user.id, line],
      ],
    ])
    const welds = ({ groups }: Linked): LinkedGroup | undefined =>
      groups.find(({ type }) => type === 'weld')
    // so many are counted, and that there are more
    for (const who of [place, sub])
      expect(welds(await linkedTo(who, 'line', line))).toMatchObject({
        ...{ count: 1000, isMore: true, hasMore: true },
      })
    const ofRival = welds(await linkedTo(rival, 'line', line))
    expect(ofRival).toMatchObject({ count: 112, hasMore: true })
    expect(ofRival).not.toHaveProperty('isMore')
    const keys: (string | null)[] = []
    const sizes: number[] = []
    for (let group = ofRival; group !== undefined;) {
      sizes.push(group.records.length)
      keys.push(...group.records.map(({ key }) => key))
      if (!group.hasMore) break
      const after = group.records.at(-1)?.id ?? ''
      const { groups } = await linkedTo(rival, 'line', line, further('weld.line', after))
      expect(groups).toHaveLength(1)
      expect(groups[0]).not.toHaveProperty('count')
      group = groups[0]
    }
    expect(sizes).toEqual([5, 50, 50, 7])
    expect(keys).toEqual(keys.toSorted())
    expect(new Set(keys).size).toBe(112)
  })

  it('says one thing of a page that cannot be, whatever is wrong with it', async () => {
    const { line, iso, ours, theirs, welder } = await madeLine()
    const asked = (who: Asker, group: string, after: string): Promise<readonly [number, unknown]> =>
      said(who, `records/line/${line}/linked${further(group, after)}`)
    for (const [why, group, after] of [
      ['no such type', 'nothing.line', ours],
      ['no such field', 'weld.nothing', ours],
      ['a field that is no link here', 'weld.iso', ours],
      ['a group closed to the person', 'ncr.line', ours],
      ['a group with nothing in it', 'ncr.line', randomUUID()],
      ['a record nobody has', 'weld.line', randomUUID()],
      ['one the person does not see', 'weld.line', theirs],
      ['one of another group', 'weld.line', iso],
      ['one that does not point here', 'weld.line', welder],
      ['no group', 'weld', ours],
      ['no id', 'weld.line', 'x'],
    ] as const)
      expect(await asked(sub, group, after), why).toEqual([400, WRONG_PAGE])
    const alone = `records/line/${line}/linked?group=weld.line`
    expect(await said(sub, alone)).toEqual([400, WRONG_PAGE])
    expect(await said(sub, `records/line/${line}/linked?after=${ours}`)).toEqual([400, WRONG_PAGE])
    expect((await asked(sub, 'weld.line', ours))[0]).toBe(200)
    await remove(ours)
    expect(await asked(sub, 'weld.line', ours)).toEqual([400, WRONG_PAGE])
  })
})

it('a record that is not seen, is in the bin or never was has one answer everywhere', async () => {
  const { theirs, third, ours } = await madeLine()
  await remove(third)
  const own = await madeLine()
  await remove(own.ours)
  for (const id of [theirs, third, own.ours, randomUUID()])
    for (const rest of ['', '/linked', `/linked${further('ndt_request.welds', randomUUID())}`])
      expect(await said(sub, `records/weld/${id}${rest}`), rest).toEqual([404, NOT_FOUND])
  // of a type the person does not read, whatever the id
  for (const id of [ours, randomUUID()])
    expect(await said(lab, `records/pqr/${id}/linked`)).toEqual([404, NOT_FOUND])
})

it('nothing of it writes: no operation and no change is there afterwards', async () => {
  const { ours } = await madeLine()
  const rows = (): Promise<readonly { n: string }[]> =>
    query(
      harness().db,
      `select (select count(*) from operation where project_id = $1) || ' ' ||
              (select count(*) from record_change where project_id = $1) as n`,
      [place.projectId],
    )
  const before = await rows()
  for (const path of ['cards/weld', `records/weld/${ours}`, `records/weld/${ours}/linked`])
    await given(sub, path)
  expect(await rows()).toEqual(before)
})

// One record over HTTP on a real database and the repository's own packages (decision 0019 §1, §7),
// read with the page's own client: short names, the places of a link, whose name is told to whom, and
// that nothing of what is closed is anywhere in the answer.
import { randomUUID } from 'node:crypto'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { ReadRecord, RecordCell } from '../../../web/src/api/records-client.ts'
import { loadCatalog } from '../packages/catalog.ts'
import { packagesDeps } from '../packages/setup.ts'
import { createDbHarness, type DbHarness } from '../test-support/db-harness.ts'
import { call } from '../test-support/fakes.ts'
import { failure, installed, ownedProject } from '../test-support/installs.ts'
import {
  dataOf,
  newMember,
  newParty,
  personOf,
  query,
  type Person,
  type Place,
} from '../test-support/people-db.ts'
import { asOwner } from '../test-support/projects.ts'

let h: DbHarness | undefined
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}
let app: Hono
let place: Place
let sub: Person
let rival: Person
let inspector: Person
let parties: Readonly<Record<'us' | 'them' | 'main', string>>

interface Made {
  readonly type: string
  readonly key: string
  readonly party?: string
  readonly by?: Person
  readonly data?: object
}

/** As the owner of the tables: the functions that write records come with 5-4a. */
async function add({ type, key, party, by, data = {} }: Made): Promise<string> {
  const id = randomUUID()
  const user = (by ?? place).user.id
  const openedFor = by === undefined ? null : by === rival ? parties.them : parties.us
  await asOwner(harness().db, [
    [
      `insert into record (id, account_id, project_id, type, key, party_id, created_party_id, data,
                           definition_version_id, created_by, updated_by)
       select $1, p.account_id, p.id, $3, $4, $5, $6, $7, p.current_definition_id, $8, $8
         from project p where p.id = $2`,
      [id, place.projectId, type, key, party ?? null, openedFor, JSON.stringify(data), user],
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
const one = (who: Pick<Person, 'page'>, type: string, id: string): Promise<ReadRecord> =>
  dataOf(who.page.record(place.projectId, type, id))
const ask = ({ user }: Pick<Person, 'user'>, path: string): Promise<Response> =>
  call(app, `/api/projects/${place.projectId}/records/${path}`, { cookie: user.cookie })
const cell = (r: ReadRecord, field: string): RecordCell => r.values[field] as RecordCell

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
  }
  const member = (role: string, partyId: string): Promise<Person> =>
    newMember(app, harness().db, place, { roleKeys: [role], partyId })
  sub = await member('subcon_quality', parties.us)
  rival = await member('subcon_quality', parties.them)
  inspector = await member('qc_inspector', parties.main)
})
afterAll(async () => {
  await h?.close()
})

const nameOf = async ({ user }: Person): Promise<string> => {
  const [row] = await query<{ display_name: string }>(
    harness().db,
    'select display_name from app_user where id = $1',
    [user.id],
  )
  return row?.display_name ?? ''
}

describe('one weld', () => {
  /** A weld of ours with a welder of ours in the second place and one of the rival in the third. */
  const made = async (): Promise<Readonly<Record<'weld' | 'ours' | 'theirs', string>>> => {
    const tag = randomUUID().slice(0, 8)
    const [us, them] = [parties.us, parties.them]
    const iso = await add({ type: 'isometric', key: `ISO-${tag}`, party: us })
    const spool = await add({ type: 'spool', key: `ISO-${tag}|SP01`, party: us })
    const ours = await add({ type: 'welder', key: `K-${tag}`, party: us, data: { name: 'Ada' } })
    const theirs = await add({ type: 'welder', key: `RAKİP-${tag}`, party: them })
    const weld = await add({
      ...{ type: 'weld', key: `ISO-${tag}|SP01|W01`, party: us, by: rival },
      data: { weld_no: 'W01', size_inch: 6, company: us, sides: { side_1: { heat_no: 'H1' } } },
    })
    await link(weld, 'iso', iso)
    await link(weld, 'spool', spool)
    await link(spool, 'iso', iso)
    await link(weld, 'welders', ours, 1)
    await link(weld, 'welders', theirs, 2)
    return { weld, ours, theirs }
  }

  it('comes with its short names, its places and nobody of another company', async () => {
    const { weld, ours, theirs } = await made()
    const r = await one(sub, 'weld', weld)
    expect(r.key).toMatch(/^ISO-\w+ \/ SP01 \/ W01$/u)
    expect(r.previousKeys).toEqual([])
    expect(cell(r, 'spool').items).toMatchObject([{ label: 'SP01' }])
    expect(cell(r, 'iso').items[0]?.label).toMatch(/^ISO-/u)
    expect(cell(r, 'welders')).toMatchObject({
      ...{ items: [{ id: ours, slot: 1 }], hasHidden: true, hiddenSlots: [2] },
    })
    expect(r.values).toMatchObject({
      ...{ weld_no: 'W01', size_inch: 6, weld_date: null, inspection_state: null },
      ...{ company: { id: parties.us }, created_by: { other: true } },
      sides: { side_1: { heat_no: 'H1' }, side_2: { heat_no: null } },
    })
    const text = JSON.stringify(r)
    for (const word of [theirs, 'RAKİP-', rival.user.id, await nameOf(rival), '@'])
      expect(text).not.toContain(word)
    // whoever sees all of them is told of everybody
    const all = await one(inspector, 'weld', weld)
    expect(cell(all, 'welders')).toMatchObject({ hasHidden: false, hiddenSlots: [] })
    expect(all.values['created_by']).toEqual({ id: rival.user.id, name: await nameOf(rival) })
  })

  it('that is not seen, not there, of another type or of another project is the same answer', async () => {
    const { weld, theirs } = await made()
    const answer = async (who: Pick<Person, 'user'>, path: string): Promise<unknown> => {
      const res = await ask(who, path)
      return [res.status, await res.json()]
    }
    const none = [404, failure('not_found')]
    expect(await answer(rival, `weld/${weld}`)).toEqual(none)
    expect(await answer(sub, `welder/${theirs}`)).toEqual(none)
    expect(await answer(sub, `weld/${randomUUID()}`)).toEqual(none)
    expect(await answer(sub, `spool/${weld}`)).toEqual(none)
    expect(await answer(sub, `no_such_type/${weld}`)).toEqual(none)
    expect(await answer(sub, `constructor/${weld}`)).toEqual(none)
    const stranger = await ownedProject(app)
    expect(await answer(stranger, `weld/${weld}`)).toEqual(none)
    await asOwner(harness().db, [
      ['update record set deleted_at = now(), deleted_by = created_by where id = $1', [weld]],
    ])
    expect(await answer(sub, `weld/${weld}`)).toEqual(none)
  })
})

describe('a WPS whose owner was put right', () => {
  it('tells the subcontractor only that it was another company’s before', async () => {
    const [us, them] = await Promise.all(
      [parties.us, parties.them].map(async (id) => {
        const [row] = await query<{ key: string; name: string }>(
          harness().db,
          'select key, name from party where id = $1',
          [id],
        )
        return row ?? { key: '', name: '' }
      }),
    )
    const wps = await add({
      ...{ type: 'wps', key: `WPS-001|@${us?.key ?? ''}`, party: parties.us },
    })
    const operation = randomUUID()
    await asOwner(harness().db, [
      [
        `insert into operation (id, account_id, project_id, kind, actor_id, created_by, definition_version_id)
         select $1, account_id, project_id, 'edit', created_by, created_by, definition_version_id
           from record where id = $2`,
        [operation, wps],
      ],
      [
        `insert into record_key_history (account_id, project_id, record_id, old_key, operation_id, created_by)
         select account_id, project_id, id, $2, $3, created_by from record where id = $1`,
        [wps, `WPS-001|@${them?.key ?? ''}`, operation],
      ],
    ])
    const narrow = await one(sub, 'wps', wps)
    expect(narrow.key).toBe(`WPS-001 / ${us?.name ?? ''}`)
    expect(narrow.previousKeys).toEqual([['WPS-001', { other: true }]])
    expect(JSON.stringify(narrow)).not.toContain(them?.name)
    const wide = await one(inspector, 'wps', wps)
    expect(wide.previousKeys).toEqual([['WPS-001', them?.name]])
  })
})

// The rates a rule table gives a record, over HTTP on a real database and the repository's own packages (decision 0030):
// what each person is answered, also one who sees neither the rules nor the rates. Which rule counts and what is undone
// is tested in the engine (records-fills*.db.test.ts there).
import { randomUUID } from 'node:crypto'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadCatalog } from '../packages/catalog.ts'
import { packagesDeps } from '../packages/setup.ts'
import { createDbHarness, type DbHarness } from '../test-support/db-harness.ts'
import { call, captureLogger } from '../test-support/fakes.ts'
import { installed, ownedProject } from '../test-support/installs.ts'
import {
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
const { logger, text: logged } = captureLogger()
let app: Hono
let place: Place
let builder: Person
let quality: Person
let sub: Person
let blind: Person
let us = ''

const RATES = ['ndt.group_rate', 'ndt.group_rule', 'vt_rate', 'vt_rule']

beforeAll(async () => {
  h = await createDbHarness()
  app = h.app({ packages: packagesDeps(loadCatalog()), logger }).app
  const own = await ownedProject(app)
  await installed(app, own, ['core', 'welding', 'piping'])
  place = { ...own, page: personOf(app, own.user).page }
  us = await newParty(place, 'subcontractor')
  const staff = await newParty(place, 'main_contractor')
  const member = (role: string, partyId: string): Promise<Person> =>
    newMember(app, harness().db, place, { roleKeys: [role], partyId })
  builder = await member('project_manager', staff)
  quality = await member('qc_engineer', staff)
  sub = await member('subcon_quality', us)
  blind = await member('construction_engineer', staff)
  // a role that sees no rate; and the numbers opened to the quality engineer, as a change of the roles may do
  const version = randomUUID()
  await asOwner(harness().db, [
    [
      `insert into definition_version (id, account_id, project_id, version_no, schema_version, document,
                                       parent_id, source, created_by)
       select $1, v.account_id, v.project_id, v.version_no + 1, v.schema_version,
              jsonb_set(jsonb_set(v.document, '{roles,construction_engineer,hidden_fields}',
                                  coalesce(v.document #> '{roles,construction_engineer,hidden_fields}', '{}') || $3::jsonb),
                        '{record_types,weld,fields,vt_rule,editable_by}', '["qc_engineer"]'),
              v.id, 'screen', v.created_by
         from definition_version v join project p on p.current_definition_id = v.id where p.id = $2`,
      [version, own.projectId, JSON.stringify({ weld: RATES })],
    ],
    ['update project set current_definition_id = $1 where id = $2', [version, own.projectId]],
  ])
})
afterAll(async () => {
  await h?.close()
})

type Answer = readonly [status: number, body: { readonly data?: unknown; readonly error?: unknown }]
async function ask(who: Person, path: string, body?: object): Promise<Answer> {
  const res = await call(app, `/api/projects/${place.projectId}/${path}`, {
    ...(body === undefined
      ? {}
      : { body: { requestId: randomUUID(), person: who.user.id, ...body } }),
    cookie: who.user.cookie,
  })
  return [res.status, (await res.json()) as Answer[1]]
}

let count = 0
async function there(who: Person, type: string, values: object): Promise<string> {
  const id = randomUUID()
  const [status, body] = await ask(who, `records/${type}/create`, { id, values })
  expect([status, body.error ?? null]).toEqual([201, null])
  return id
}
async function weld(values: object): Promise<string> {
  count += 1
  const iso = await there(builder, 'isometric', {
    ...{ iso_no: `ISO-${String(count)}`, revision: '0', fabrication_company: us },
  })
  return there(builder, 'weld', { company: us, iso: { id: iso }, weld_no: 'W01', ...values })
}
const COLUMNS = ['size_inch', 'vt_rate', 'vt_rule', 'rt.group_rate', 'rt.group_rule']
const change = (who: Person, id: string, version: number, changes: object): Promise<Answer> =>
  ask(who, `records/weld/${id}/update`, { version, changes })
/** What the person of the quality department reads: 'rate number' of RT, and of VT. */
async function rates(id: string): Promise<readonly string[]> {
  const [row] = await query<{ data: Record<string, unknown> }>(
    harness().db,
    'select data from record where id = $1',
    [id],
  )
  const { vt_rate, vt_rule, ndt } = (row?.data ?? {}) as Record<string, unknown> & {
    ndt?: { rt?: { group_rate?: number; group_rule?: string } }
  }
  const text = (...all: unknown[]): string =>
    all.map((one) => (one === undefined ? '-' : (one as string))).join(' ')
  return [text(ndt?.rt?.group_rate, ndt?.rt?.group_rule), text(vt_rate, vt_rule)]
}

/** [id of a rule, how many live welds have its number beside a rate], in the order of the numbers. */
async function usedByHand(): Promise<readonly (readonly [string, number])[]> {
  const rows = await query<{ id: string; type: string; key: string; data: object }>(
    harness().db,
    `select id, type, key, data from record
      where project_id = $1 and type in ('weld', 'ndt_rule') and deleted_at is null order by key`,
    [place.projectId],
  )
  const numbersOf = ({ data }: { readonly data: object }): readonly unknown[] => {
    const { vt_rule, ndt = {} } = data as { vt_rule?: string; ndt?: Record<string, object> }
    return [
      vt_rule,
      ...Object.values(ndt).map((one) => (one as { group_rule?: string }).group_rule),
    ]
  }
  const all: (readonly [string, number])[] = []
  for (const { id, type, key } of rows) {
    if (type !== 'ndt_rule') continue
    let welds = 0
    for (const row of rows) if (row.type === 'weld' && numbersOf(row).includes(key)) welds += 1
    if (welds > 0) all.push([id, welds])
  }
  return all
}

describe('a weld that is written by somebody who sees no rule', () => {
  it('gets the rates of the rules, which tell the person nothing but the rates', async () => {
    await there(quality, 'ndt_rule', {
      ...{ weld_types: ['bw'], size_min: 2, note: 'only for us' },
      ...{ vt_rate: 50, rates: { rt: { percent: 10 } } },
    })
    const id = await weld({ weld_type: 'bw', size_inch: 1 })
    expect(await rates(id)).toEqual(['- -', '100 -'])
    const [status, body] = await change(sub, id, 1, { size_inch: 4 })
    expect(status).toBe(200)
    expect(await rates(id)).toEqual(['10 NDT-001', '50 NDT-001'])
    expect(JSON.stringify(body)).not.toContain('only for us')
    // and the cells beside the one that was typed into come with the answer
    const [, wide] = await ask(sub, `records/weld/${id}/update`, {
      ...{ version: 2, changes: { size_inch: 5 }, columns: COLUMNS },
    })
    expect(JSON.stringify(wide)).toContain('NDT-001')
    expect((await ask(sub, 'records/ndt_rule/list', {}))[0]).toBe(404)
  })

  it('says nothing of the rates to somebody they are closed to: not when it is written, undone or asked', async () => {
    const id = await weld({ weld_type: 'bw', size_inch: 1 })
    const [status, body] = await change(blind, id, 1, { size_inch: 4 })
    expect([status, await rates(id)]).toEqual([200, ['10 NDT-001', '50 NDT-001']])
    const operation = (body.data as { operationId: string }).operationId
    const told = [
      body,
      ...[(await ask(blind, `records/weld/${id}/history`))[1]],
      ...[(await change(quality, id, 2, { vt_rate: 70 }))[0]],
      ...[(await ask(blind, `operations/${operation}/revert`, {}))[1]],
      ...[(await ask(blind, `records/weld/${id}/history`))[1]],
    ]
    // the one that was typed since stays, the other goes with the size
    expect(await rates(id)).toEqual(['- -', '70 -'])
    const said = JSON.stringify(told)
    for (const word of ['vt_rate', 'vt_rule', 'group_rate', 'group_rule', 'NDT-001', 'ndt_rule'])
      expect(said, word).not.toContain(word)
    // asked for by its name it is not there either
    const [code, asked] = await ask(blind, `records/weld/${id}/update`, {
      ...{ version: 4, changes: { size_inch: 3 }, columns: COLUMNS },
    })
    expect([code, JSON.stringify(asked).match(/vt_rate|vt_rule|group_r|NDT-/gu)]).toEqual([
      200,
      null,
    ])
    expect(await rates(id)).toEqual(['10 NDT-001', '70 -'])
  })
})

describe('the number of the rule', () => {
  it('is written by nobody, not by a role it is open to either', async () => {
    const id = await weld({ weld_type: 'bw', size_inch: 4 })
    const refused = async (who: Person): Promise<unknown> => {
      const [status, { error }] = await change(who, id, 1, { vt_rule: 'by hand' })
      const { code, details } = error as { code: string; details?: { fields?: unknown } }
      return [status, code, details?.fields]
    }
    const readOnly = [400, 'validation_failed', [{ path: 'vt_rule', code: 'field_read_only' }]]
    expect(await refused(quality)).toEqual(readOnly)
    expect(await refused(sub)).toEqual(readOnly)
    expect(await refused(blind)).toEqual([
      ...[400, 'validation_failed', [{ path: 'vt_rule', code: 'unknown_field' }]],
    ])
    expect(await rates(id)).toEqual(['10 NDT-001', '50 NDT-001'])
    const [, view] = await ask(quality, 'views/weld_log_grid')
    const columns = (view.data as { columns: { path: string; write?: object }[] }).columns
    const writes = (path: string): boolean =>
      columns.find((one) => one.path === path)?.write !== undefined
    expect([writes('vt_rate'), writes('vt_rule')]).toEqual([true, false])
  })
})

describe('the welds that stand when a rule changes', () => {
  interface Counted {
    readonly types: readonly {
      readonly type: string
      readonly changes: number
      readonly kept: number
      readonly used: readonly { readonly id: string; readonly records: number }[]
    }[]
    readonly seen: string
  }
  const counted = async (): Promise<Counted> => {
    const [status, { data }] = await ask(quality, 'fills/ndt_rule')
    expect(status).toBe(200)
    return data as Counted
  }
  const applied = (who: Person, seen: string, more: object = {}): Promise<Answer> =>
    ask(who, 'fills/ndt_rule/apply', { seen, ...more })
  const codeOf = ([status, { error }]: Answer): readonly unknown[] => [
    ...[status, (error as { code?: string } | undefined)?.code],
  ]
  const refused = [403, 'forbidden']

  it('are counted for whoever keeps the rules, and changed and undone as one', async () => {
    const id = await weld({ weld_type: 'bw', size_inch: 4 })
    const typed = await weld({ weld_type: 'bw', size_inch: 4 })
    expect((await change(quality, typed, 1, { vt_rate: 70 }))[0]).toBe(200)
    // the welds of the tests before are as the rules say
    expect((await counted()).types).toMatchObject([{ type: 'weld', changes: 0 }])
    await there(quality, 'ndt_rule', {
      weld_types: ['bw'],
      size_min: 2,
      vt_rate: 80,
      rates: { rt: { percent: 20 } },
    })
    const { types, seen } = await counted()
    const { changes, kept, used } = types[0] ?? { changes: 0, kept: 0, used: [] }
    // the first rule alone has given anything so far
    expect(used).toHaveLength(1)
    expect([types.length, changes >= 2, kept >= 1]).toEqual([1, true, true])
    expect(await rates(id)).toEqual(['10 NDT-001', '50 NDT-001'])

    const requestId = randomUUID()
    const [status, { data }] = await applied(quality, seen, { requestId })
    const { operationId } = data as { operationId: string }
    expect([status, data]).toEqual([
      ...[200, { operationId, types: [{ type: 'weld', changed: changes }] }],
    ])
    expect(await rates(id)).toEqual(['20 NDT-002', '80 NDT-002'])
    expect(await rates(typed)).toEqual(['20 NDT-002', '70 -'])
    // a weld whose two values are of one rule is one weld, and so is one with a value of a person beside it
    const [after] = (await counted()).types
    expect(after).toMatchObject({ type: 'weld', changes: 0, kept })
    const byHand = await usedByHand()
    expect(after?.used.map(({ id: rule, records }) => [rule, records])).toEqual(byHand)
    expect(byHand.length).toBeGreaterThan(0)
    const [, again] = await applied(quality, seen, { requestId })
    expect(again.data).toEqual({ ...(data as object), replayed: true })

    // a subcontractor may change the weld, and still not undo it
    const revert = `operations/${operationId}/revert`
    expect(codeOf(await ask(sub, revert, {}))).toEqual(refused)
    // whoever sees no rate is told of no such operation
    expect(codeOf(await ask(blind, revert, {}))).toEqual([404, 'not_found'])
    expect(await rates(id)).toEqual(['20 NDT-002', '80 NDT-002'])
    const [undone, { data: back }] = await ask(builder, revert, {})
    expect([undone, back]).toMatchObject([200, { reverted: changes, skipped: [] }])
    expect(await rates(id)).toEqual(['10 NDT-001', '50 NDT-001'])
    expect((await counted()).types).toEqual([{ type: 'weld', changes, kept, used }])
  })

  it('are no business of anybody else: one answer, whatever there is and whoever asks', async () => {
    const { seen } = await counted()
    for (const who of [sub, blind]) {
      expect(codeOf(await ask(who, 'fills/ndt_rule'))).toEqual(refused)
      const said = JSON.stringify(await applied(who, seen))
      expect(said).toBe(JSON.stringify(await ask(who, 'fills/no_such_table')))
      const [, { data }] = await ask(who, 'views/weld_log_grid')
      expect(JSON.stringify(data)).not.toContain('"fills"')
    }
    expect(codeOf(await ask(quality, 'fills/weld'))).toEqual(refused)
    const [, { data }] = await ask(quality, 'views/ndt_rules_grid')
    expect(data).toMatchObject({ fills: true })
  })

  it('are not written by rules nobody has seen, on behalf of another person or without saying so', async () => {
    const { seen } = await counted()
    await there(quality, 'ndt_rule', { weld_types: ['sw'], size_min: 2, vt_rate: 30 })
    const now = await counted()
    expect(now.seen).not.toBe(seen)
    // how many it is now is asked for by itself, not worked out while the project is locked
    const [status, { error }] = await applied(quality, seen)
    expect([status, error]).toEqual([409, { code: 'rules_changed' }])
    expect(codeOf(await applied(quality, now.seen, { person: builder.user.id }))).toEqual([
      ...[409, 'person_changed'],
    ])
    expect(codeOf(await applied(quality, 'nothing'))).toEqual([400, 'validation_failed'])
    expect(codeOf(await ask(quality, 'fills/ndt_rule/apply', {}))).toEqual([
      400,
      'validation_failed',
    ])
    expect(codeOf(await ask(quality, 'fills/NDT-RULE'))).toEqual([400, 'validation_failed'])
  })
})

describe('the page of the rules', () => {
  it('says that they are put to what is written and not yet to what stands', async () => {
    const [status, { data }] = await ask(quality, 'views/ndt_rules_grid')
    expect([status, (data as { waits: string }).waits]).toEqual([200, 'standing'])
  })

  it('writes the record without a value its field does not take, and the log names the rule and the field', async () => {
    expect(logged()).not.toContain('values of rules')
    const id = await weld({ weld_type: 'bw', size_inch: 1 })
    const limit = async (max: number): Promise<void> => {
      await asOwner(harness().db, [
        [
          `update definition_version
              set document = jsonb_set(document, '{record_types,weld,field_groups,ndt,fields,group_rate,max}', $2)
            where id = (select current_definition_id from project where id = $1)`,
          [place.projectId, JSON.stringify(max)],
        ],
      ])
    }
    // a version never changes while the server runs: another app reads it as it is now
    await limit(5)
    const fresh = harness().app({ packages: packagesDeps(loadCatalog()), logger }).app
    const res = await call(fresh, `/api/projects/${place.projectId}/records/weld/${id}/update`, {
      body: {
        ...{ requestId: randomUUID(), person: builder.user.id },
        ...{ version: 1, changes: { size_inch: 4 } },
      },
      cookie: builder.user.cookie,
    })
    await limit(100)
    expect([res.status, await rates(id)]).toEqual([200, ['- -', '80 NDT-002']])
    expect(logged()).toContain('values of rules')
    expect(logged()).toMatch(/"rules":\["[a-z_]+: ndt\.group_rate"\]/u)
  })

  it('says the same in an archived project', async () => {
    await asOwner(harness().db, [
      [`update project set status = 'archived' where id = $1`, [place.projectId]],
    ])
    const [status, { data }] = await ask(quality, 'views/ndt_rules_grid')
    expect([status, (data as { waits: string }).waits]).toEqual([200, 'standing'])
    // nothing is written there any more, so nothing can be put to the welds
    expect('fills' in (data as object)).toBe(false)
    expect((await ask(quality, 'fills/ndt_rule'))[0]).toBe(403)
    const [code, { error }] = await ask(quality, 'fills/ndt_rule/apply', { seen: 'a'.repeat(64) })
    expect([code, error]).toMatchObject([409, { code: 'project_archived' }])
  })

  it('leaves no value in the log', () => {
    expect(logged()).not.toMatch(/only for us|by hand|"NDT-00/u)
  })
})

// Several columns at once, over HTTP on a real database and the repository's own packages (decision 0036; N2 to N4, N6, N8,
// N9): one after the other in one transaction or none, who sees them, those that come back, and, after an upload is undone,
// taking the empty ones away again.
import { randomUUID } from 'node:crypto'
import { applyPatch, jsonEqual, validateDefinition, type JsonObject } from '@qualitek/definition'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadCatalog } from '../../packages/catalog.ts'
import { packagesDeps } from '../../packages/setup.ts'
import { createDbHarness, type DbHarness } from '../../test-support/db-harness.ts'
import { captureLogger } from '../../test-support/fakes.ts'
import { call } from '../../test-support/fakes.ts'
import { newMember, newParty, query, type Place } from '../../test-support/people-db.ts'
import { asOwner } from '../../test-support/projects.ts'
import { whileWaiting } from '../../test-support/waiting.ts'
import {
  ask,
  crewOf,
  dataIn,
  designer,
  documentsOf,
  LOG,
  newWeld,
  PAINT,
  readyPlace,
  writer,
  type Answer,
  type Who,
} from '../../test-support/table-projects.ts'
import { CHANGE_LIMIT } from '../roles/change-sql.ts'

let h: DbHarness | undefined
const db = (): DbHarness['db'] => {
  if (h === undefined) throw new Error('harness not ready')
  return h.db
}
const log = captureLogger()
let app: Hono
beforeAll(async () => {
  h = await createDbHarness()
  const packages = packagesDeps(loadCatalog())
  app = h.app({ packages, logger: log.logger }).app
})
afterAll(async () => {
  await h?.close()
})

interface New {
  readonly label: string
  readonly type: string
  readonly [more: string]: unknown
}
interface Done {
  readonly versionId: string | null
  readonly columns: readonly { readonly field: string; readonly isRestored: boolean }[]
  readonly kept: readonly { readonly field: string; readonly why: string }[]
}
const text = (label: string): New => ({ label, type: 'text' })
const errorIn = ([, body]: Answer): { code: string; details: { columns: object[] } } =>
  body['error'] as never
const codeOf = (answer: Answer): string => errorIn(answer).code
const done = (answer: Answer): Done => dataIn(answer) as unknown as Done

/** Of the ready packages; the role for any company is in none of them. */
const GROUPS = [
  { group: 'subcontractor', roles: [{ role: 'subcon_quality' }] },
  {
    group: 'client',
    roles: expect.arrayContaining([expect.objectContaining({ role: 'client_qc' })]) as [],
  },
  {
    group: 'third_party',
    roles: expect.arrayContaining([expect.objectContaining({ role: 'ndt_contractor' })]) as [],
  },
]
interface Page {
  readonly facts: () => Promise<Answer>
  readonly base: () => Promise<unknown>
  readonly add: (columns: readonly unknown[], more?: object) => Promise<Answer>
  readonly remove: (fields: readonly string[], more?: object) => Promise<Answer>
}
function pageOf(place: Place, who: Who = place): Page {
  const at = (path: string, body?: object): Promise<Answer> =>
    ask(app, who, place.projectId, `/views/${LOG}${path}`, body)
  const person = who.user.id
  const facts = (): Promise<Answer> => at(`/new-columns?person=${person}`)
  const base = async (): Promise<unknown> =>
    dataIn(await designer(app, place, place).design())['baseVersionId']
  const add = async (columns: readonly unknown[], more: object = {}): Promise<Answer> =>
    at('/columns/many', {
      ...{ id: randomUUID(), person, baseVersionId: await base(), columns },
      ...{ open: [], confirmed: true, ...more },
    })
  const remove = async (fields: readonly string[], more: object = {}): Promise<Answer> =>
    at('/columns/archive-many', {
      ...{ id: randomUUID(), person, baseVersionId: await base(), fields, ...more },
    })
  return { facts, base, add, remove }
}
const latest = async ({ projectId }: Place): Promise<JsonObject> =>
  (await documentsOf(db(), projectId)).at(-1) ?? {}
const rolesHiding = (document: JsonObject, field: string): readonly string[] =>
  Object.entries(document['roles'] as Record<string, { hidden_fields?: { weld?: string[] } }>)
    .filter(([, role]) => role.hidden_fields?.weld?.includes(field) === true)
    .map(([id]) => id)

describe('several columns in one transaction', () => {
  it('are versions one after the other, each valid and each the patch of the one before', async () => {
    const place = await readyPlace(app)
    const before = (await documentsOf(db(), place.projectId)).length
    const columns = [
      { label: 'Hydro', type: 'number', unit: 'bar', decimals: 1 },
      { label: 'Result', type: 'choice', options: ['OK', 'Repair'] },
      text('Remark 2'),
      { label: 'Tested on', type: 'date' },
    ]
    const asked = dataIn(await pageOf(place).add(columns, { confirmed: false }))
    expect(asked).toMatchObject({
      result: 'effect',
      effect: {
        ...{ kind: 'many', endsInstallUndo: true, othersUploading: 0 },
        columns: columns.map(({ label }) => ({ label: { tr: label, en: label }, restores: null })),
        groups: GROUPS,
      },
    })
    expect(await documentsOf(db(), place.projectId)).toHaveLength(before)

    const answer = await pageOf(place).add(columns)
    expect(answer[0]).toBe(201)
    const fields = done(answer).columns.map(({ field }) => field)
    const documents = await documentsOf(db(), place.projectId)
    expect(documents).toHaveLength(before + columns.length)
    const patches = await query<{ patch: unknown; operations: number }>(
      db(),
      `select p.patch, (select count(*)::int from operation o
          where o.source_ref = 'definition_patch:' || p.id) as operations
         from definition_patch p join definition_version v on v.id = p.result_version_id
        where p.project_id = $1 order by v.version_no`,
      [place.projectId],
    )
    for (const i of columns.keys()) {
      const [was, now] = [documents[before - 1 + i] ?? {}, documents[before + i] ?? {}]
      expect(validateDefinition(now).filter(({ kind }) => kind !== 'info')).toEqual([])
      const patch = patches[before + i]
      expect(patch?.operations).toBe(1)
      const made = applyPatch(was, patch?.patch)
      expect(made.ok && jsonEqual(made.definition, now)).toBe(true)
    }
    // at the end, in the order of the file
    const own = (documents.at(-1)?.['views'] as Record<string, { columns: unknown[] }>)[LOG]
    expect(own?.columns.slice(-columns.length)).toEqual(fields)
  }, 60_000)

  it('the seventeenth of thirty is refused: none is added, and it is said which and why', async () => {
    const place = await readyPlace(app)
    const before = await documentsOf(db(), place.projectId)
    const columns = Array.from({ length: 30 }, (_, i) => text(`New ${String(i)}`))
    const taken = columns.with(16, text('Weld no'))
    const refused = await pageOf(place).add(taken)
    expect(refused[0]).toBe(409)
    expect(errorIn(refused)).toMatchObject({
      code: 'columns_refused',
      details: { columns: [{ at: 16, code: 'column_name_taken' }] },
    })
    const twice = await pageOf(place).add(columns.with(16, text('NEW 3')))
    expect(errorIn(twice).details.columns).toEqual([{ at: 16, code: 'column_name_twice' }])
    const wrong = await pageOf(place).add(columns.with(16, { label: 'x', type: 'link' }))
    expect(errorIn(wrong).details.columns).toMatchObject([{ at: 16, code: 'validation_failed' }])
    expect(codeOf(await pageOf(place).add([...columns, text('One more')]))).toBe(
      'validation_failed',
    )
    expect(await documentsOf(db(), place.projectId)).toEqual(before)
  }, 60_000)

  it('the same request gets the same answer, another one under its id does not', async () => {
    const place = await readyPlace(app)
    const page = pageOf(place)
    const [id, baseVersionId] = [randomUUID(), await page.base()]
    const columns = [text('One'), text('Two')]
    const same = { id, baseVersionId }
    const first = await page.add(columns, same)
    const again = await page.add(columns, same)
    expect([first[0], again[0]]).toEqual([201, 200])
    expect(dataIn(again)).toEqual(dataIn(first))
    for (const [other, more] of [
      [columns.slice(0, 1), {}],
      [[text('One'), text('Three')], {}],
      [columns, { open: ['subcontractor'] }],
    ] as const)
      expect(codeOf(await page.add(other, { ...same, ...more }))).toBe('conflict')
    // nor is it the answer to a request for one column
    const one = { id, person: place.user.id, baseVersionId, confirmed: true }
    const single = { ...one, column: { ...text('One'), after: 'weld_no' } }
    expect(codeOf(await ask(app, place, place.projectId, `/views/${LOG}/columns`, single))).toBe(
      'conflict',
    )
    // two at the same time from one version
    const base = { baseVersionId: await page.base() }
    const both = await Promise.all([page.add([text('A1')], base), page.add([text('B1')], base)])
    expect(both.map(([status]) => status).toSorted()).toEqual([201, 409])
    expect(codeOf(both.find(([status]) => status === 409) ?? both[0])).toBe('definition_changed')
  }, 60_000)

  it('thirty of them are one change of the day, and are there within the time that is promised', async () => {
    const place = await readyPlace(app)
    const page = pageOf(place)
    const columns = Array.from({ length: 30 }, (_, i) => text(`New ${String(i)}`))
    const baseVersionId = await page.base()
    // what others wait for meanwhile
    const timed = async (what: string, request: () => Promise<Answer>): Promise<[Done, number]> => {
      let [longest, last, isOn] = [0, performance.now(), true]
      const beat = (): void => {
        const now = performance.now()
        longest = Math.max(longest, now - last)
        last = now
        if (isOn) setTimeout(beat, 5)
      }
      beat()
      const start = performance.now()
      const answer = done(await request())
      const took = performance.now() - start
      isOn = false
      const [all, wait] = [took, longest].map((ms) => String(Math.round(ms)))
      process.stdout.write(`${what}: ${all ?? ''} ms, others wait ${wait ?? ''} ms\n`)
      return [answer, took]
    }
    const [added, took] = await timed('30 columns', () => page.add(columns, { baseVersionId }))
    expect(added.columns).toHaveLength(30)
    // the whole limit is for this machine with nothing else on it; a test only says that it is not ten times that
    expect(took).toBeLessThan(20_000)

    const fields = added.columns.map(({ field }) => field)
    const [removed] = await timed('taken away', () => page.remove(fields))
    expect(removed).toMatchObject({ kept: [] })
    expect(removed.columns).toHaveLength(30)

    // two are counted: as many single ones as are left go through, and no more
    await asOwner(db(), [
      [
        `insert into definition_patch (id, account_id, project_id, base_version_id, result_version_id, patch,
                                       status, impact, decided_by, decided_at, created_by, about_table)
         select gen_random_uuid(), p.account_id, p.project_id, p.base_version_id, p.result_version_id, '[]',
                'applied', '{}', p.decided_by, now(), p.created_by, true
           from definition_patch p, generate_series(1, $2::int)
          where p.project_id = $1 and p.id = (select id from definition_patch where project_id = $1
            and about_table order by id limit 1)`,
        [place.projectId, CHANGE_LIMIT - 3],
      ],
    ])
    expect(dataIn(await page.facts())).toMatchObject({ retryAfterSeconds: null })
    expect((await page.add([text('Last')]))[0]).toBe(201)
    expect(codeOf(await page.add([text('Too many')]))).toBe('table_change_limit_reached')
    expect(dataIn(await page.facts())['retryAfterSeconds']).toBeGreaterThan(0)
  }, 120_000)
})

describe('who sees them', () => {
  it('nobody outside with nothing chosen; else the groups that are, alone and together, and none writes', async () => {
    const place = await readyPlace(app)
    const { sub, builder } = await crewOf(app, db(), place)
    const member = async (role: string, kind: 'client' | 'third_party'): Promise<Who> =>
      newMember(app, db(), place, { roleKeys: [role], partyId: await newParty(place, kind) })
    const people = {
      subcontractor: sub,
      client: await member('client_qc', 'client'),
      third_party: await member('ndt_contractor', 'third_party'),
    }
    const page = pageOf(place)
    expect(dataIn(await page.facts())).toMatchObject({
      ...{ isOutdated: false, atOnce: 30, othersUploading: 0, retryAfterSeconds: null },
      groups: GROUPS,
    })
    const choices = [
      [],
      ['subcontractor'],
      ['client'],
      ['third_party'],
      ['third_party', 'subcontractor'],
      ['subcontractor', 'client', 'third_party'],
    ]
    const fields: string[] = []
    for (const [i, open] of choices.entries()) {
      const [one] = done(await page.add([text(`Seen ${String(i)}`)], { open })).columns
      fields.push(one?.field ?? '')
    }
    const [shut = ''] = fields
    const document = await latest(place)
    const roles = document['roles'] as Record<string, Record<string, unknown>>
    const outside = Object.entries(roles).filter(
      ([, r]) => r['party_scope'] !== 'all' || r['party_kind'] !== 'main_contractor',
    )
    expect(outside.some(([, r]) => r['party_kind'] === 'any')).toBe(true)
    for (const [i, open] of choices.entries()) {
      const hiding = rolesHiding(document, fields[i] ?? '')
      // a role that does not read these records stays closed, whatever its group
      for (const [id, role] of outside)
        if (!open.includes(String(role['party_kind']))) expect(hiding).toContain(id)
    }
    const weld = await newWeld(
      writer(app, place, builder),
      (await ownParty(place)) ?? '',
      Object.fromEntries(fields.map((field) => [field, 'x'])),
    )
    for (const [group, who] of Object.entries(people)) {
      const told = dataIn(await ask(app, who, place.projectId, `/views/${LOG}`))
      const columns = told['columns'] as { path: string; write?: unknown }[]
      for (const [i, open] of choices.entries()) {
        const field = fields[i] ?? ''
        const column = columns.find(({ path }) => path === field)
        expect([group, open, column !== undefined]).toEqual([group, open, open.includes(group)])
        expect(column?.write ?? null).toBeNull()
        if (column === undefined) expect(JSON.stringify(told)).not.toContain(field)
      }
    }
    const told = JSON.stringify(await ask(app, sub, place.projectId, `/records/weld/${weld}`))
    expect(told).not.toContain(shut)

    // the house, a role for any company, one that is not known, one twice, and the tick of before
    for (const open of [['main_contractor'], ['any'], ['x'], ['client', 'client'], true])
      expect(codeOf(await page.add([text('Wrong')], { open }))).toBe('validation_failed')

    // whoever may not change the roles is refused, whatever they ask, and is told of no column
    for (const who of [sub, builder]) {
      const theirs = pageOf(place, who)
      for (const answer of [
        await theirs.facts(),
        await theirs.add([text('Shut')]),
        await theirs.remove([shut]),
      ]) {
        expect([answer[0], codeOf(answer)]).toEqual([403, 'forbidden'])
        expect(JSON.stringify(answer)).not.toContain(shut)
      }
    }
  }, 90_000)

  it('what somebody can open is asked again under the lock, with the roles of that moment', async () => {
    const place = await readyPlace(app)
    const { manager } = await crewOf(app, db(), place)
    const page = pageOf(place, manager)
    const baseVersionId = await page.base()
    const before = await documentsOf(db(), place.projectId)
    const roles = 'update project_member set role_keys = $3 where project_id = $1 and user_id = $2'
    const during = async (open: readonly string[]): Promise<Answer> => {
      const [answer] = await whileWaiting(
        db(),
        place.projectId,
        () => [page.add([text('Opened')], { baseVersionId, open })],
        // still a manager, but nobody opens a column to a role of his own
        (client) =>
          client.query(roles, [
            place.projectId,
            manager.user.id,
            ['project_manager', 'subcon_quality'],
          ]),
      )
      if (answer === undefined) throw new Error('no answer')
      return answer
    }
    const refused = await during(['subcontractor'])
    expect(errorIn(refused)).toMatchObject({
      code: 'validation_failed',
      details: { fields: [{ field: 'open', rule: 'enum' }] },
    })
    expect(await documentsOf(db(), place.projectId)).toEqual(before)
    // it was the opening: with nothing opened it goes through
    expect((await during([]))[0]).toBe(201)
  }, 60_000)

  it('one that comes back is closed to every role outside, whatever it was open to and whatever is ticked', async () => {
    const place = await readyPlace(app)
    const own = designer(app, place, place)
    const { builder } = await crewOf(app, db(), place)
    const sent = await own.body(PAINT, {
      open: [
        { role: 'client_qc', may: 'see' },
        { role: 'subcon_quality', may: 'write' },
      ],
    })
    const added = dataIn(await own.send(sent)) as { change: { field: string } }
    const { field } = added.change
    await newWeld(writer(app, place, builder), (await ownParty(place)) ?? '', { [field]: 'red' })
    expect(rolesHiding(await latest(place), field)).not.toContain('subcon_quality')
    await own.archive(field)

    const page = pageOf(place)
    const wanted = [{ label: 'paint', type: 'text' }, text('Beside')]
    expect(dataIn(await page.add(wanted, { confirmed: false }))).toMatchObject({
      effect: {
        columns: [
          { label: { en: 'Paint' }, restores: { filled: 1 } },
          { label: { en: 'Beside' }, restores: null },
        ],
      },
    })
    // of another kind: another name has to be chosen
    const other = await page.add([{ label: 'Paint', type: 'number', unit: 'mm' }])
    expect(errorIn(other)).toMatchObject({
      code: 'columns_refused',
      details: { columns: [{ at: 0, code: 'column_kind_differs', archived: { type: 'text' } }] },
    })
    const [back, beside] = done(
      await page.add(wanted, { open: ['subcontractor', 'client'] }),
    ).columns
    expect(back).toEqual({ field, isRestored: true })
    const document = await latest(place)
    const roles = document['roles'] as Record<string, Record<string, unknown>>
    for (const [id, role] of Object.entries(roles)) {
      const isOutside = role['party_scope'] !== 'all' || role['party_kind'] !== 'main_contractor'
      expect([id, rolesHiding(document, field).includes(id)]).toEqual([id, isOutside])
    }
    for (const role of ['subcon_quality', 'client_qc'])
      expect(rolesHiding(document, beside?.field ?? '')).not.toContain(role)
    expect(validateDefinition(document).filter(({ kind }) => kind !== 'info')).toEqual([])
  }, 90_000)
})

const ownParty = async ({ projectId }: Place): Promise<string | undefined> =>
  (
    await query<{ id: string }>(
      db(),
      `select id from party where project_id = $1 and kind = 'subcontractor' limit 1`,
      [projectId],
    )
  )[0]?.id

describe('with an upload', () => {
  interface Upload {
    readonly run: string
    readonly opened: Answer
    readonly write: (...rows: readonly object[]) => Promise<Answer>
    readonly undo: () => Promise<Record<string, unknown>>
  }
  const uploads = async (place: Place, who: Who, newFields: readonly string[]): Promise<Upload> => {
    const company = (await ownParty(place)) ?? ''
    const run = randomUUID()
    const at = async (path: string, body: object, method = 'POST'): Promise<Answer> => {
      const address = `/api/projects/${place.projectId}/imports/${path}`
      const sent = { method, cookie: who.user.cookie, body: { person: who.user.id, ...body } }
      const res = await call(app, address, sent)
      return [res.status, (await res.json()) as Answer[1]]
    }
    const iso = await writer(app, place, who).create('isometric', {
      ...{ iso_no: `ISO-${run.slice(0, 8)}`, revision: '0', fabrication_company: company },
    })
    const opened = await at(
      run,
      {
        ...{ type: 'weld', importId: 'weld_log_import', mappingId: null, fileName: 'log.xlsx' },
        ...{ fileHash: 'a'.repeat(64), fileRows: 1, newFields },
      },
      'PUT',
    )
    const write = (...rows: readonly object[]): Promise<Answer> =>
      at(`${run}/chunks/1`, {
        ...{ planned: rows.length, last: true },
        rows: rows.map((values, i) => ({
          ...{ op: 'create', id: randomUUID(), type: 'weld', row: i + 1, texts: {} },
          values: {
            ...{ company, iso: { id: iso }, weld_no: `W0${String(i + 1)}`, weld_type: 'bw' },
            ...values,
          },
        })),
      })
    const undo = async (by: Who = who, part = 1): Promise<Record<string, unknown>> =>
      dataIn(
        await ask(app, by, place.projectId, `/imports/${run}/undo`, { person: by.user.id, part }),
      )['run'] as Record<string, unknown>
    return { run, opened, write, undo }
  }
  const listedRun = async (place: Place, who: Who, run: string): Promise<unknown> => {
    const told = dataIn(await ask(app, who, place.projectId, '/operations?limit=50&bulk=true'))
    const all = told['operations'] as { import: { id: string; emptyColumns?: unknown } | null }[]
    const found = all.find((one) => one.import?.id === run)
    expect(found).toBeDefined()
    return found?.import?.emptyColumns
  }

  it('added, uploaded, undone, taken away, uploaded again: the column is never there twice', async () => {
    const place = await readyPlace(app)
    await crewOf(app, db(), place)
    const boss = await newMember(app, db(), place, {
      roleKeys: ['project_manager', 'construction_engineer'],
      partyId: null,
    })
    const page = pageOf(place, boss)
    let known = ''
    for (const isFirst of [true, false]) {
      const [one] = done(await page.add([text('Preheat')])).columns
      const field = one?.field ?? ''
      expect(one?.isRestored).toBe(!isFirst)
      if (!isFirst) expect(field).toBe(known)
      known = field
      const upload = await uploads(place, boss, [field, 'weld_no'])
      expect(upload.opened[0]).toBe(200)
      expect((await upload.write({ [field]: '150' }))[0]).toBe(200)
      expect(await listedRun(place, boss, upload.run)).toBeUndefined()
      const empty = {
        view: LOG,
        columns: [{ field, label: { tr: 'Preheat', en: 'Preheat' } }],
      }
      // what the page said of a column nobody added is not kept: only the other is asked about
      expect(await upload.undo()).toMatchObject({ status: 'undone', emptyColumns: empty })
      expect(await listedRun(place, boss, upload.run)).toEqual(empty)
      // who uploads it, and may not take it away any more, is told nothing of it
      const become = (...roles: string[]): Promise<void> =>
        asOwner(db(), [
          [
            'update project_member set role_keys = $3 where project_id = $1 and user_id = $2',
            [place.projectId, boss.user.id, roles],
          ],
        ])
      await become('construction_engineer')
      expect(await listedRun(place, boss, upload.run)).toBeUndefined()
      await become('project_manager', 'construction_engineer')
      const id = randomUUID()
      const baseVersionId = await page.base()
      const gone = await page.remove([field], { id, baseVersionId })
      expect(done(gone)).toMatchObject({ columns: [{ field }], kept: [] })
      expect(dataIn(await page.remove([field], { id, baseVersionId }))).toEqual(dataIn(gone))
      expect(codeOf(await page.remove([field, 'x'], { id, baseVersionId }))).toBe('conflict')
      expect(await listedRun(place, boss, upload.run)).toBeUndefined()
    }
    const types = (await latest(place))['record_types'] as Record<string, Record<string, object>>
    expect(Object.keys(types['weld']?.['archived_fields'] ?? {})).toEqual([known])
  }, 120_000)

  it('what somebody else wrote, a text, a question and another bin keep a column; the others go', async () => {
    const place = await readyPlace(app)
    const { builder } = await crewOf(app, db(), place)
    const boss = await newMember(app, db(), place, {
      roleKeys: ['project_manager', 'construction_engineer'],
      partyId: null,
    })
    const page = pageOf(place, boss)
    const columns = [
      ...[text('Untouched'), text('Erased'), text('Binned'), text('Asked')],
      { label: 'Red', type: 'number' },
    ]
    const fields = done(await page.add(columns)).columns.map(({ field }) => field)
    const [untouched = '', erased = '', binned = '', asked = '', red = ''] = fields
    const upload = await uploads(place, boss, fields)
    const wrote = dataIn(await upload.write({ [untouched]: 'a' }, { [binned]: 'x' }))
    // the second of them goes into the bin by hand, and not with the upload
    const other = (wrote['written'] as { id: string }[])[1]?.id
    const hand = writer(app, place, builder)
    const company = (await ownParty(place)) ?? ''
    const weld = await newWeld(hand, company, { [erased]: 'by hand' })
    expect((await hand.update('weld', weld, 1, { [erased]: null }))[0]).toBe(200)
    await newWeld(hand, company)
    await asOwner(db(), [
      [
        `update record set deleted_at = now(), deleted_by = $2 where id = $1`,
        [other, boss.user.id],
      ],
      [
        `update record set data = data || jsonb_build_object('$text', jsonb_build_object($2::text, 'n/a'))
          where id = $1`,
        [weld, red],
      ],
      [
        `insert into value_proposal (account_id, project_id, record_type, record_id, record_seq, path, value,
                                     created_by)
         values ($1, $2, 'weld', $3, 0, $4, '"y"', $5)`,
        [place.accountId, place.projectId, weld, asked, boss.user.id],
      ],
    ])
    expect(await upload.undo()).toMatchObject({
      emptyColumns: { columns: [{ field: untouched }] },
    })
    const removed = done(await page.remove([...fields, 'weld_no']))
    expect(removed.columns).toEqual([{ field: untouched, isRestored: false }])
    expect(removed.kept.map(({ field, why }) => [field, why])).toEqual(
      [erased, binned, asked, red, 'weld_no'].map((field) => [field, 'filled']),
    )
  }, 120_000)

  it('one the project needs stays and is said, the others go', async () => {
    const place = await readyPlace(app)
    const page = pageOf(place)
    const [one] = done(await page.add([text('Free')])).columns
    const removed = done(await page.remove(['weld_no', one?.field ?? '']))
    expect(removed.columns.map(({ field }) => field)).toEqual([one?.field])
    expect(removed.kept).toMatchObject([{ field: 'weld_no', why: 'used' }])
  }, 60_000)

  it('one that is filled while the request waits for the lock stays, the other goes', async () => {
    const place = await readyPlace(app)
    const { builder } = await crewOf(app, db(), place)
    const page = pageOf(place)
    const added = done(await page.add([text('Filled'), text('Free')])).columns
    const [filled = '', free = ''] = added.map(({ field }) => field)
    const weld = await newWeld(writer(app, place, builder), (await ownParty(place)) ?? '')
    const baseVersionId = await page.base()
    const [answer] = await whileWaiting(
      db(),
      place.projectId,
      () => [page.remove([filled, free], { baseVersionId })],
      (client) =>
        client.query(
          'update record set data = data || jsonb_build_object($2::text, $3::text) where id = $1',
          [weld, filled, 'x'],
        ),
    )
    if (answer === undefined) throw new Error('no answer')
    expect(done(answer)).toMatchObject({
      columns: [{ field: free }],
      kept: [{ field: filled, why: 'filled' }],
    })
  }, 60_000)

  it('another person is told that somebody uploads; of an upload left for a day nobody is', async () => {
    const place = await readyPlace(app)
    const { builder } = await crewOf(app, db(), place)
    const page = pageOf(place)
    const [theirs] = done(await page.add([text('Not theirs')])).columns
    const upload = await uploads(place, builder, [theirs?.field ?? ''])
    // what somebody else added is not kept as theirs
    const kept = 'select new_fields from import_run where id = $1'
    expect(await query(db(), kept, [upload.run])).toEqual([{ new_fields: [] }])
    expect(dataIn(await page.facts())['othersUploading']).toBe(1)
    const asked = dataIn(await page.add([text('X1')], { confirmed: false }))
    expect(asked['effect']).toMatchObject({ othersUploading: 1 })
    await asOwner(db(), [
      [`update import_run set chunk_at = now() - interval '25 hours' where id = $1`, [upload.run]],
    ])
    expect(dataIn(await page.facts())['othersUploading']).toBe(0)
  }, 60_000)
})

// A number that is not in the program, over HTTP on a real database and the repository's own packages (decision 0024
// §10.4, §7 S9 and S10): what the table says can be opened from its cells, and what the number may have been meant to
// be. Beside the ready roles stands one that opens drawings of its own company only: what it does not see changes
// nothing of any answer.
import { randomUUID } from 'node:crypto'
import type { JsonObject } from '@qualitek/definition'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { readRealDefinition } from '../../../../libs/engine/tests/support.ts'
import { createDbHarness, type DbHarness } from '../test-support/db-harness.ts'
import { call, captureLogger } from '../test-support/fakes.ts'
import { failure, installed, ownedProject } from '../test-support/installs.ts'
import {
  newMember,
  newParty,
  personOf,
  type Person,
  type Place,
} from '../test-support/people-db.ts'
import { definitionPackages } from '../test-support/role-projects.ts'

/** The quality engineer of a subcontractor, who here also opens drawings and spools. */
function withOwnBuilder(definition: JsonObject): JsonObject {
  const roles = definition['roles'] as Record<string, JsonObject>
  const sub = roles['subcon_quality'] as JsonObject
  const opens = ['read', 'create', 'update']
  const records = {
    ...(sub['records'] as JsonObject),
    ...{ isometric: opens, spool: opens, weld: opens },
  }
  const builder = { ...sub, records }
  return { ...definition, roles: { ...roles, own_builder: builder } }
}

let h: DbHarness | undefined
let app: Hono
let place: Place
let us: string
let them: string
const people: Partial<Record<'wide' | 'own' | 'inspector' | 'reader', Person>> = {}
const who = (name: keyof typeof people): Person => {
  const found = people[name]
  if (found === undefined) throw new Error('nobody yet')
  return found
}
const { logger, text: logged } = captureLogger()

beforeAll(async () => {
  h = await createDbHarness()
  const packages = definitionPackages(withOwnBuilder(readRealDefinition()))
  app = h.app({ packages, logger }).app
  const { db } = h
  const own = await ownedProject(app)
  await installed(app, own, ['base'])
  place = { ...own, page: personOf(app, own.user).page }
  us = await newParty(place, 'subcontractor')
  them = await newParty(place, 'subcontractor')
  const staff = await newParty(place, 'main_contractor')
  const member = (role: string, partyId: string): Promise<Person> =>
    newMember(app, db, place, { roleKeys: [role], partyId })
  people.wide = await member('construction_engineer', staff)
  people.own = await member('own_builder', us)
  people.inspector = await member('qc_inspector', staff)
  people.reader = await member('read_only', staff)
})
afterAll(async () => {
  await h?.close()
})

type Answer = readonly [status: number, body: Readonly<Record<string, unknown>>]
async function send(name: keyof typeof people, path: string, body?: object): Promise<Answer> {
  const res = await call(app, `/api/projects/${place.projectId}/${path}`, {
    ...{ cookie: who(name).user.cookie, ...(body === undefined ? {} : { body }) },
  })
  return [res.status, (await res.json()) as Answer[1]]
}
const dataIn = ([status, body]: Answer): Readonly<Record<string, unknown>> => {
  if (status >= 300) throw new Error(`${String(status)} ${JSON.stringify(body)}`)
  return body['data'] as Answer[1]
}
const create = (name: keyof typeof people, type: string, values: object): Promise<Answer> =>
  send(name, `records/${type}/create`, {
    ...{ requestId: randomUUID(), person: who(name).user.id, id: randomUUID(), values },
  })
async function there(type: string, values: object): Promise<string> {
  const { record } = dataIn(await create('wide', type, values))
  return (record as { readonly id: string }).id
}
const drawing = (iso_no: string, company: string): Promise<string> =>
  there('isometric', { iso_no, revision: '0', fabrication_company: company })
const near = (
  name: keyof typeof people,
  field: string,
  text: string,
  more: object = {},
): Promise<Answer> =>
  send(name, 'records/weld/options', { field, for: 'write', near: { text, ...more } })

interface Said {
  readonly same: readonly string[]
  readonly meant: readonly string[]
  readonly like: unknown
}
async function said(...asked: Parameters<typeof near>): Promise<Said> {
  const { same, meant, like } = dataIn(await near(...asked))
  const labels = (all: unknown): readonly string[] =>
    (all as readonly { readonly label: string }[]).map(({ label }) => label)
  return { same: labels(same), meant: labels(meant), like }
}
const NOTHING: Said = { same: [], meant: [], like: null }

describe('the cell of a number', () => {
  type Column = { readonly path: string; readonly write?: { readonly opens?: JsonObject } }
  const opensOf = async (
    name: keyof typeof people,
  ): Promise<Readonly<Record<string, JsonObject>>> => {
    const { columns } = dataIn(await send(name, 'views/weld_log_grid'))
    return Object.fromEntries(
      (columns as readonly Column[]).flatMap(({ path, write }) =>
        write?.opens === undefined ? [] : [[path, write.opens]],
      ),
    )
  }

  it('says what is opened from it, to whoever may, and nothing to anybody else', async () => {
    const wide = await opensOf('wide')
    expect(Object.keys(wide)).toEqual(['iso', 'spool'])
    expect(wide['iso']).toMatchObject({ type: 'isometric', number: { path: 'iso_no' } })
    expect(wide['spool']).toMatchObject({ type: 'spool', number: { path: 'spool_no' }, on: 'iso' })
    expect(Object.values(wide).some((one) => 'preset' in one)).toBe(false)
    expect(await opensOf('inspector')).toEqual({})
    expect(await opensOf('reader')).toEqual({})
  })

  it('tells whoever opens only their own that it is theirs, and what it asks is enough', async () => {
    const { iso } = await opensOf('own')
    expect(iso?.['preset']).toEqual({ path: 'fabrication_company', value: us, locked: true })
    const iso_no = `ISO-${randomUUID().slice(0, 8)}`
    const { record } = dataIn(await create('own', 'isometric', { iso_no, revision: '2' }))
    expect(record).toMatchObject({
      ...{ key: iso_no, values: { fabrication_company: { id: us }, revision: '2' } },
    })
  })
})

describe('a number that is not there', () => {
  it('is told of those the person sees, with the stamp of their rights', async () => {
    const id = await drawing('ISO-01013', us)
    await drawing('ISO-01014', us)
    const { stamp } = dataIn(await send('wide', 'views/weld_log_grid'))
    const found = dataIn(await near('wide', 'iso', 'ISO-1013'))
    expect(found).toMatchObject({ same: [{ id, label: 'ISO-01013' }], meant: [], like: null })
    expect(found['stamp']).toBe(stamp)
    expect(await said('wide', 'iso', '1013')).toEqual({ ...NOTHING, meant: ['ISO-01013'] })
    expect(await said('wide', 'iso', 'ISO-01031')).toEqual(NOTHING)
    expect(await said('wide', 'iso', 'iso-01031')).toEqual({ ...NOTHING, like: 'ISO-01014' })
    expect(await said('own', 'iso', 'ISO-1013')).toEqual({ ...NOTHING, same: ['ISO-01013'] })
  })

  it('of another company is answered as one that nobody has, to the letter', async () => {
    await drawing('ISO-05077', them)
    expect(await said('wide', 'iso', 'ISO-5077')).toEqual({ ...NOTHING, same: ['ISO-05077'] })
    for (const [theirs, nobodys] of [
      ['ISO-5077', 'ISO-5088'],
      ['5077', '5088'],
      ['ISO-05077', 'ISO-05088'],
      ['iso.5077', 'iso.5088'],
    ] as const)
      expect(await near('own', 'iso', theirs)).toEqual(await near('own', 'iso', nobodys))
    // only opening it says that the number is taken, and not by what or whom
    const values = { iso_no: 'ISO-05077', revision: '0' }
    const [status, { error }] = await create('own', 'isometric', values)
    expect([status, (error as JsonObject)['code']]).toEqual([409, 'key_taken'])
    expect(JSON.stringify(error)).not.toMatch(/"record"|ISO-05077/u)
  })

  it('of a spool is looked for in its own drawing, and a hidden drawing is none', async () => {
    const mine = await drawing('ISO-07001', us)
    const theirs = await drawing('ISO-07002', them)
    for (const iso of [mine, theirs])
      await there('spool', { iso: { id: iso }, spool_no: 'SP-03', company: us })
    const on = (iso: string): object => ({ with: { iso } })
    expect(await said('own', 'spool', 'SP3', on(mine))).toEqual({
      ...NOTHING,
      same: ['ISO-07001 / SP-03'],
    })
    expect(await said('wide', 'spool', 'SP3', on(theirs))).toEqual({
      ...NOTHING,
      same: ['ISO-07002 / SP-03'],
    })
    for (const text of ['SP3', '3', 'x'])
      expect(await near('own', 'spool', text, on(theirs))).toEqual(
        await near('own', 'spool', text, on(randomUUID())),
      )
    expect(await said('own', 'spool', 'x', on(theirs))).toEqual(NOTHING)
    expect(await said('own', 'spool', 'x')).toEqual(NOTHING)
  })
})

describe('is refused', () => {
  const invalidPart = (field: string): Answer => [
    400,
    failure('validation_failed', { fields: [{ field, rule: 'invalid' }] }) as Answer[1],
  ]
  const TOO_MANY = Object.fromEntries(
    Array.from({ length: 21 }, (_v, n) => [`link_${String(n)}`, randomUUID()]),
  )
  it.each<[string, keyof typeof people, object, readonly [number, unknown]]>([
    ['who opens no drawing', 'inspector', { field: 'iso' }, [403, failure('forbidden')]],
    ['who opens no spool', 'inspector', { field: 'spool' }, [403, failure('forbidden')]],
    [
      'who writes no weld',
      'reader',
      { field: 'iso' },
      [403, failure('field_read_only', { path: 'iso' })],
    ],
    ['who opens no WPS', 'wide', { field: 'wps' }, [403, failure('forbidden')]],
    [
      'a field that names no record',
      'wide',
      { field: 'location' },
      [400, failure('not_filterable', { path: 'location' })],
    ],
    ['a field nobody has', 'wide', { field: 'nowhere' }, [400, failure('unknown_field')]],
    ['a filter', 'wide', { field: 'iso', for: 'filter' }, invalidPart('for')],
    ['a limit', 'wide', { field: 'iso', limit: 5 }, invalidPart('body')],
    ['no text', 'wide', { field: 'iso', near: {} }, invalidPart('near')],
    [
      'a text the database cannot hold',
      'wide',
      { field: 'iso', near: { text: '\0' } },
      invalidPart('near'),
    ],
    [
      'a text too long for any number',
      'wide',
      { field: 'iso', near: { text: 'x'.repeat(1001) } },
      invalidPart('near'),
    ],
    [
      'more links than a row has',
      'wide',
      { field: 'spool', near: { text: 'x', with: TOO_MANY } },
      invalidPart('near'),
    ],
  ])('%s', async (_what, name, body, answer) => {
    const asked = { for: 'write', near: { text: 'ISO-1' }, ...body }
    expect(await send(name, 'records/weld/options', asked)).toEqual(answer)
  })

  it('whoever is not signed in any more, before the project is opened', async () => {
    const body = { field: 'iso', for: 'write', near: { text: 'ISO-1' } }
    const [status, answer] = await send('own', 'records/weld/options', {
      ...{ ...body, person: who('wide').user.id },
    })
    expect([status, (answer['error'] as JsonObject)['code']]).toEqual([409, 'person_changed'])
    const own = { ...body, person: who('own').user.id }
    expect((await send('own', 'records/weld/options', own))[0]).toBe(200)
  })
})

it('what was typed stands in no line of the log', async () => {
  const word = `YAZILAN-${randomUUID()}`
  await near('wide', 'iso', word)
  await near('inspector', 'iso', word)
  expect(logged()).not.toContain(word)
})

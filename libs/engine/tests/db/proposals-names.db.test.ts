// What the places are called that values wait for (decision 0034 §7): a page shows them over tables that have no column
// for them. Who is told which name is written by hand; what is closed to a person is told as if it did not exist.
import { afterAll, beforeAll, expect, it } from 'vitest'
import type { JsonObject } from '@qualitek/definition'
import {
  compileAccess,
  compileRecords,
  effectiveAccess,
  groupProposals,
  listProposals,
} from '../../src/index.ts'
import type { ProposalGroups, ProposalPage, ProposalsAsked } from '../../src/index.ts'
import { change, person, role } from '../support.ts'
import { ASKING_DEFINITION, askingIn, filed } from './asking-world.ts'
import type { Asking } from './asking-world.ts'
import { named } from './definition.ts'
import { openWriteDatabase } from './write-world.ts'
import type { WriteDatabase, Writer } from './write-world.ts'

const NAMED = named(ASKING_DEFINITION)

let db: WriteDatabase
let here: Asking
beforeAll(async () => {
  db = await openWriteDatabase(NAMED)
  here = await askingIn(db)
  const id = await here.crate({ stamp: 'A', sealed_on: '2026-01-01' })
  const run = await here.up.open(here.sub)
  const changes = {
    ...{ stamp: 'B', sealed_on: '2026-01-02', outcome: 'blue' },
    looks: { left: { outcome: 'blue', depth: 3 } },
  }
  const sent = await here.up.send(here.sub, run, 1, [filed(id, changes)], {
    ...{ last: true, proposes: true },
  })
  if (sent.outcome !== 'written') throw new Error(sent.outcome)
})
afterAll(() => db.close())

interface Both {
  readonly page: ProposalPage | null
  readonly groups: ProposalGroups
}
/** As somebody is told who works by this definition. */
function told(
  who: Writer,
  { definition, asked = {} }: { definition?: JsonObject; asked?: ProposalsAsked } = {},
): Promise<Both> {
  return db.write(here.at, who, async (tx, writer) => {
    const reader =
      definition === undefined
        ? writer
        : {
            ...writer,
            access: effectiveAccess(compileAccess(definition), person(['main'], { partyId: null })),
            models: compileRecords(definition),
          }
    const grant = reader.access.record('crate', 'read')
    if (grant === null) throw new Error('reads no crates')
    return {
      page: await listProposals(tx, reader, grant, asked),
      groups: await groupProposals(tx, reader, grant),
    }
  })
}

const PLAIN = {
  stamp: { en: 'crate.stamp en', type: 'text' },
  sealed_on: { en: 'crate.sealed_on en', type: 'date' },
  outcome: { en: 'crate.outcome en', type: 'choice', list: 'colours' },
}
const LOOKS = {
  'left.outcome': { en: 'left en, crate.looks.outcome en', type: 'choice', list: 'colours' },
  'left.depth': { en: 'left en, crate.looks.depth en', type: 'number' },
}
const said = ({ fields }: Pick<ProposalPage, 'fields'>): object =>
  Object.fromEntries(
    Object.entries(fields).map(([path, { name, ...more }]) => [path, { en: name['en'], ...more }]),
  )

it('each person is told the names of what they see waiting, and no other', async () => {
  const blind = await db.person(here.at, ['blind_sub'], here.at.us)
  const others = await db.person(here.at, ['sub'], here.at.them)
  const table: readonly [Writer, list: object, groups: object][] = [
    [here.main, { ...PLAIN, ...LOOKS }, { ...PLAIN, ...LOOKS }],
    [here.sub, { ...PLAIN, ...LOOKS }, {}],
    [here.colleague, { ...PLAIN, ...LOOKS }, {}],
    [blind, { sealed_on: PLAIN.sealed_on, ...LOOKS }, {}],
    [others, {}, {}],
  ]
  for (const [who, list, groups] of table) {
    const { page, groups: heads } = await told(who)
    expect(page && said(page)).toEqual(list)
    expect(said(heads)).toEqual(groups)
    expect(Object.keys(page?.lists ?? {})).toEqual('left.outcome' in list ? ['colours'] : [])
    expect(Object.keys(heads.lists)).toEqual('left.outcome' in groups ? ['colours'] : [])
  }
})

it('only of the places of the answer', async () => {
  const { page } = await told(here.main, { asked: { path: 'left.depth' } })
  expect(page).toMatchObject({ lists: {} })
  expect(page && said(page)).toEqual({ 'left.depth': LOOKS['left.depth'] })
})

const gone = (...path: string[]): object => ({
  at: ['record_types', 'crate', ...path],
  remove: true,
})
const every = ['read', 'create', 'update', 'delete', 'import']
it.each<[closed: string, without: object, name: string]>([
  ['stamp', gone('fields', 'stamp'), 'stamp'],
  ['outcome', gone('fields', 'outcome'), 'crate.outcome'],
  ['looks.depth', gone('field_groups', 'looks', 'fields', 'depth'), 'depth'],
  ['looks.outcome', gone('field_groups', 'looks', 'fields', 'outcome'), 'looks.outcome'],
  ['looks', gone('field_groups', 'looks'), 'left'],
])('%s: hidden it is what it is where there is no such field', async (closed, without, name) => {
  const as = (definition: JsonObject, hidden: readonly string[]): Promise<Both> => {
    const main = role({
      records: { crate: every, box: ['read', 'create'], inspection: ['read'] },
      hidden_fields: { crate: hidden },
    })
    return told(here.main, { definition: change(definition, { at: ['roles', 'main'], set: main }) })
  }
  const answer = JSON.stringify(await as(NAMED, [closed]))
  expect(answer).toBe(JSON.stringify(await as(change(NAMED, without as never), [])))
  expect(JSON.stringify(await as(NAMED, []))).toContain(name)
  expect(answer).not.toContain(name)
})

it('with every field of a list the list is gone', async () => {
  const main = role({ records: { crate: every }, hidden_fields: { crate: ['outcome', 'looks'] } })
  const answer = await told(here.main, {
    definition: change(NAMED, { at: ['roles', 'main'], set: main }),
  })
  expect(answer.page?.lists).toEqual({})
  expect(answer.groups.lists).toEqual({})
  expect(JSON.stringify(answer)).not.toContain('colours')
})

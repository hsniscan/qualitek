// Whose name a person is told (decision 0019 §7): their own, that of who worked for their company that day, and
// everybody's for whoever sees everything or the list of people.
import { inspect } from 'node:util'
import { describe, expect, it } from 'vitest'
import * as engine from '../src/index.ts'
import { actorFor, nameableId } from '../src/access/actor.ts'
import type { NameablePerson } from '../src/access/actor.ts'
import type { Access } from '../src/index.ts'
import { access } from './db/definition.ts'
import { US } from './support.ts'

const [ME, SOMEBODY] = [
  '11111111-0000-4000-8000-000000000001',
  '11111111-0000-4000-8000-000000000002',
]
const RIVAL = '22222222-0000-4000-8000-000000000001'

/** The id of the person when it may be told, or 'other'. */
const told = (who: Access, userId: string, partyId: string | null, seesPeople = false): string => {
  const actor = actorFor({ access: who, userId: ME, seesPeople })({ userId, partyId })
  return 'other' in actor ? 'other' : nameableId(actor)
}

describe('somebody with a scope of their own', () => {
  const near = access(['near'])

  it('is told of themselves and of their company, by the company of that day', () => {
    expect(told(near, SOMEBODY, US)).toBe(SOMEBODY)
    expect(told(near, SOMEBODY, RIVAL)).toBe('other')
    // of the main contractor, who works for no company of the list
    expect(told(near, SOMEBODY, null)).toBe('other')
    // what they did themselves for the company they were with before
    expect(told(near, ME, RIVAL)).toBe(ME)
    expect(told(near, ME, null)).toBe(ME)
  })

  it('and of everybody when they see the list of people', () => {
    for (const party of [US, RIVAL, null]) expect(told(near, SOMEBODY, party, true)).toBe(SOMEBODY)
  })
})

it('whoever sees all records of every type they read is told of everybody, of some types not', () => {
  for (const who of [access(['all'], { partyId: null }), access(['all_jobs'], { partyId: null })])
    expect(told(who, SOMEBODY, RIVAL)).toBe(SOMEBODY)
  const mixed = access(['all_jobs', 'far'])
  expect(told(mixed, SOMEBODY, RIVAL)).toBe('other')
  expect(told(mixed, SOMEBODY, US)).toBe(SOMEBODY)
})

it('whoever reads nothing is told of themselves only', () => {
  const nobody = access([], { partyId: US })
  expect(told(nobody, SOMEBODY, US)).toBe('other')
  expect(told(nobody, SOMEBODY, null)).toBe('other')
  expect(told(nobody, ME, null)).toBe(ME)
})

describe('a person who may be named', () => {
  const actor = actorFor({ access: access(['near']), userId: ME, seesPeople: false })({
    ...{ userId: ME, partyId: null },
  })

  it('gives no id away, neither as JSON nor to whoever looks into it', () => {
    expect(JSON.stringify({ actor })).toBe('{"actor":{}}')
    expect(Reflect.ownKeys(actor)).toEqual([])
    expect(inspect(actor, { showHidden: true })).not.toContain(ME)
  })

  it('is made and read inside of the access layer', () => {
    for (const name of ['NameablePerson', 'nameableId', 'actorFor'])
      expect(Object.keys(engine)).not.toContain(name)
    for (const forged of [{}, { id: ME }, Object.create(Object.getPrototypeOf(actor) as object)])
      expect(() => nameableId(forged as NameablePerson)).toThrow(TypeError)
  })
})

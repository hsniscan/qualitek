import { describe, expect, it } from 'vitest'
import type { JsonValue } from '@qualitek/definition'
import { roleNeedsParty, roleProblem } from '../src/access/role.ts'
import { readJson, role } from './support.ts'

describe('roleNeedsParty', () => {
  const { cases } = readJson('tools', 'fixtures', 'role_needs_party.json') as {
    cases: { id: string; role: JsonValue; needs_party: boolean }[]
  }
  it.each(cases.map((c) => [c.id, c] as const))('%s', (_id, c) => {
    expect(roleNeedsParty(c.role)).toBe(c.needs_party)
  })
})

describe('roleProblem', () => {
  it.each<[string, object]>([
    ['the smallest role', role()],
    ['a kind of the future: it needs a party, it is not broken', role({ party_kind: 'venture' })],
    [
      'every list',
      role({ hidden_fields: { job: ['note'] }, readonly_fields: {}, visible_fields: {} }),
    ],
  ])('accepts %s', (_label, r) => {
    expect(roleProblem(r as JsonValue)).toBeUndefined()
  })

  it.each<[string, unknown]>([
    ['null', null],
    ['text', 'viewer'],
    ['a list', []],
    ['an unknown party_scope', role({ party_scope: 'every' })],
    ['no party_scope', role({ party_scope: undefined })],
    ['modules as text', role({ modules: 'jobs' })],
    ['a module that is a number', role({ modules: ['jobs', 1] })],
    ['records as a list', role({ records: ['job'] })],
    ['actions as text', role({ records: { job: 'read' } })],
    ['an unknown action', role({ records: { job: ['read', 'approve'] } })],
    ['an unknown definition level', role({ definition: 'admin' })],
    ['no definition level', role({ definition: undefined })],
    ['ai_spend as text', role({ ai_spend: 'yes' })],
    ['manage_users as text', role({ manage_users: 'true' })],
    ['hidden_fields as a list', role({ hidden_fields: ['note'] })],
    ['hidden_fields null', role({ hidden_fields: null })],
    ['a hidden list as text', role({ hidden_fields: { job: 'note' } })],
    ['a hidden path that is a number', role({ hidden_fields: { job: [1] } })],
    ['readonly_fields as text', role({ readonly_fields: 'job' })],
    ['visible_fields null for a type', role({ visible_fields: { job: null } })],
  ])('refuses %s', (_label, r) => {
    // undefined means the key is absent, as in JSON
    expect(roleProblem(JSON.parse(JSON.stringify(r)) as JsonValue)).toBeDefined()
  })
})

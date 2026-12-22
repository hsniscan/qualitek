// Which roles give power over the project (decision 0014 §1, §12), by the rows the database function answers as well.
import { adminRoleKeys, isAdminRole } from '@qualitek/definition'
import type { JsonValue } from '@qualitek/definition'
import { describe, expect, it } from 'vitest'
import { isRestrictedRole } from '../../src/index.ts'
import { readJson } from '../support.ts'

const { cases } = readJson('tools', 'fixtures', 'role_power.json') as {
  cases: { id: string; role: JsonValue; restricted: boolean; admin: boolean }[]
}

describe('a restricted role and an admin role', () => {
  it.each(cases.map((c) => [c.id, c] as const))('%s', (_id, { role, restricted, admin }) => {
    expect(isRestrictedRole(role)).toBe(restricted)
    expect(isAdminRole(role)).toBe(admin)
    expect(adminRoleKeys({ roles: { r: role } })).toEqual(admin ? ['r'] : [])
  })

  it('every admin role is restricted, and not the other way round', () => {
    expect(cases.length).toBeGreaterThan(30)
    expect(cases.filter((c) => c.admin && !c.restricted)).toEqual([])
    expect(cases.filter((c) => c.admin).length).toBeGreaterThan(1)
    expect(cases.some((c) => c.restricted && !c.admin)).toBe(true)
  })

  it('no role at all is restricted', () => {
    expect(isRestrictedRole(undefined)).toBe(true)
  })
})

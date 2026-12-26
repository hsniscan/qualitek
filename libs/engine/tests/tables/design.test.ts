// Who is told that the table can be changed (decision 0031 §1): the page asks nothing else and works nothing out.
import { describe, expect, it } from 'vitest'
import { compileAccess, compileRecords, effectiveAccess, viewDefinition } from '../../src/index.ts'
import type { AccessPerson } from '../../src/index.ts'
import { change, person, role } from '../support.ts'
import { JOINTS } from './support.ts'

const RECORDS = { joint: ['read', 'update'] }
const ADMIN = { records: RECORDS, definition: 'edit', manage_users: true }
const base = change(
  JOINTS,
  { at: ['roles', 'admin'], set: role(ADMIN) },
  { at: ['roles', 'edits_only'], set: role({ ...ADMIN, manage_users: false }) },
  { at: ['roles', 'people_only'], set: role({ ...ADMIN, definition: 'view' }) },
  { at: ['roles', 'narrow_admin'], set: role({ ...ADMIN, party_scope: 'own' }) },
  { at: ['roles', 'admin_who_looks'], set: role({ ...ADMIN, records: { joint: ['read'] } }) },
)
const models = compileRecords(base)

/** `isKept`: in a project nothing is written in any more. */
function designOf(
  roles: readonly string[],
  {
    isKept = false,
    edit = 'inline',
    ...more
  }: Partial<AccessPerson> & {
    readonly isKept?: boolean
    readonly edit?: string
  } = {},
): unknown {
  const definition = change(base, { at: ['views', 'joints', 'edit'], set: edit })
  const access = effectiveAccess(compileAccess(definition), person(roles, more))
  const shown = viewDefinition(access, 'joints', isKept ? {} : { models })
  expect(shown).not.toBeNull()
  return shown?.view.design
}

describe('a table that can be changed', () => {
  it('says so to whoever may change the roles, whatever they do with its records', () => {
    expect(designOf(['admin'])).toBe(true)
    expect(designOf(['admin_who_looks'])).toBe(true)
    expect(designOf(['writer', 'admin'])).toBe(true)
    expect(designOf([], { accountOwner: true, isMember: false, people: 'owner' })).toBe(true)
  })

  it.each(['writer', 'edits_only', 'people_only', 'narrow_admin'])('and not to a %s', (id) => {
    expect(designOf([id])).toBeUndefined()
  })

  it('nor in an archived project, nor where a form is filled in or nothing is written', () => {
    expect(designOf(['admin'], { isKept: true })).toBeUndefined()
    expect(designOf(['admin'], { edit: 'form' })).toBeUndefined()
    expect(designOf(['admin'], { edit: 'none' })).toBeUndefined()
  })
})

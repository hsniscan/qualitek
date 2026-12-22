// The summary of rights on the project page (decision 0014 §15).
import { compileAccess, effectiveAccess, type AccessPerson } from '@qualitek/engine'
import { describe, expect, it } from 'vitest'
import {
  ROLES_WITH_EDITOR,
  SAMPLE_AREA,
  SAMPLE_PARTS,
  SAMPLE_TYPE,
  sampleDefinition,
  sampleRole,
} from '../../test-support/sample-definition.ts'
import { permissionsOf, type Permissions } from './permissions.ts'

const compiled = compileAccess(
  sampleDefinition({ ...ROLES_WITH_EDITOR, sample_linker: sampleRole({ modules: [] }) }),
)

const of = (roleKeys: readonly string[], over: Partial<AccessPerson> = {}): Permissions =>
  permissionsOf(
    effectiveAccess(compiled, {
      accountOwner: false,
      isMember: true,
      roleKeys,
      partyId: '0190a000-0000-7000-8000-0000000000c1',
      people: null,
      ...over,
    }),
  )

const NOTHING: Permissions = { definition: 'none', manageRoles: false, modules: [], actions: {} }

describe('permissionsOf', () => {
  it.each<[string, Permissions, Permissions]>([
    ['nobody in particular', of([]), NOTHING],
    [
      'a role that reads',
      of(['sample_client']),
      { ...NOTHING, modules: [SAMPLE_AREA], actions: { [SAMPLE_TYPE]: ['read'] } },
    ],
    [
      'a role that changes the definition, but no roles',
      of(['sample_editor']),
      {
        definition: 'edit',
        manageRoles: false,
        modules: [SAMPLE_AREA],
        actions: { [SAMPLE_TYPE]: ['read', 'create'] },
      },
    ],
    [
      'the role that manages',
      of(['sample_admin']),
      {
        definition: 'edit',
        manageRoles: true,
        modules: [SAMPLE_AREA],
        actions: { [SAMPLE_TYPE]: ['read', 'create'] },
      },
    ],
    [
      'an owner without a role',
      of([], { accountOwner: true, isMember: false }),
      {
        definition: 'edit',
        manageRoles: true,
        modules: [SAMPLE_AREA],
        actions: { [SAMPLE_TYPE]: ['read', 'export'] },
      },
    ],
    // Seen only as the target of a link: the page has no list of it to show.
    ['a role without the module', of(['sample_linker']), NOTHING],
  ])('%s', (_name, permissions, expected) => {
    expect(permissions).toEqual(expected)
  })

  it('names nothing that is closed, although the definition has it', () => {
    expect(Object.keys(SAMPLE_PARTS['record_types'] as object)).toEqual([SAMPLE_TYPE])
    expect(JSON.stringify(of([]))).not.toContain('sample')
  })
})

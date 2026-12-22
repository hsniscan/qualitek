import { describe, expect, it } from 'vitest'
import {
  CHECKER_ROLE,
  CREW_ROLE,
  DOC,
  ITEM,
  LEAD_ROLE,
  managerRoles,
  NOTE,
  projectRoles,
} from '../test/roles-fixtures.ts'
import {
  copiedRights,
  filledNames,
  grantsChange,
  newRoleChange,
  onTopOf,
  openedFields,
  sameRights,
  type NewRole,
} from './draft.ts'
import { giveableOf } from './giveable.ts'
import {
  emptyRights,
  rightsOf,
  withAction,
  withModule,
  withSeen,
  type Field,
  type Rights,
} from './grants.ts'

const roles = projectRoles()
const checker = rightsOf(CHECKER_ROLE)
const secret = DOC.fields.find(({ path }) => path === 'secret') as Field
const everything = giveableOf(roles)

describe('sameRights', () => {
  it('heeds what is said, not how it is written', () => {
    const { grants } = checker
    const other: Rights = {
      editable: { doc: ['signed_on'], item: [] },
      grants: {
        ...grants,
        modules: [...grants.modules].reverse(),
        records: { ...grants.records, item: ['export', 'read'] },
        hidden_fields: {},
        manage_users: false,
      },
    }
    expect(sameRights(checker, other)).toBe(true)
    const namesNothing = { ...grants, visible_fields: { doc: [] } }
    expect(sameRights(checker, { ...checker, grants: namesNothing })).toBe(false)
  })
})

describe('a change on top of newer roles', () => {
  const mine = withAction(checker, DOC, 'export', false)

  it('is what was entered when nobody else changed the role', () => {
    expect(onTopOf(checker, { was: checker, now: mine })).toBe(mine)
  })

  it('keeps what the other person did, in both directions', () => {
    const theirs = withAction(
      withAction(withModule(checker, 'screens', true), ITEM, 'export', false),
      NOTE,
      'create',
      true,
    )
    const both = onTopOf(theirs, { was: checker, now: mine })
    expect(both.grants.modules).toEqual(['area', 'store', 'screens'])
    expect(both.grants.records).toEqual({
      doc: ['read', 'create', 'update'],
      item: ['read'],
      note: ['read', 'create'],
    })
  })

  it('does not bring back a field the other person has hidden, nor one they have opened', () => {
    const hid = withSeen(checker, 'doc', secret, { path: 'secret', on: false })
    expect(onTopOf(hid, { was: checker, now: mine }).grants.hidden_fields).toEqual({
      doc: ['secret'],
    })
    expect(onTopOf(checker, { was: hid, now: hid }).grants.hidden_fields).toEqual({})
  })

  it('leaves no action on records that one of the two stopped seeing', () => {
    const unseen = withAction(checker, DOC, 'read', false)
    const added = withAction(checker, DOC, 'delete', true)
    expect(onTopOf(unseen, { was: checker, now: added }).grants.records).not.toHaveProperty('doc')
    expect(onTopOf(added, { was: checker, now: unseen }).grants.records).not.toHaveProperty('doc')
  })

  it('changes a single value only when it was changed here', () => {
    const narrow: Rights = { ...checker, grants: { ...checker.grants, party_scope: 'own' } }
    expect(onTopOf(narrow, { was: checker, now: mine }).grants.party_scope).toBe('own')
    expect(onTopOf(mine, { was: checker, now: narrow }).grants.party_scope).toBe('own')
  })

  it('keeps the names of what a role sees only where it still names them', () => {
    const named = (doc: string[]): Rights => ({
      ...checker,
      grants: { ...checker.grants, visible_fields: { doc } },
    })
    const edit = { was: named(['title']), now: named(['title', 'sides']) }
    expect(onTopOf(named(['secret', 'title']), edit).grants.visible_fields).toEqual({
      doc: ['secret', 'title', 'sides'],
    })
    expect(onTopOf(checker, edit).grants).not.toHaveProperty('visible_fields')
  })
})

describe('what is sent', () => {
  it('leaves the lists of writers with the last way to change a record', () => {
    expect(grantsChange('checker_role', checker, roles)).toMatchObject({
      kind: 'grants',
      role: 'checker_role',
      editable_fields: { doc: ['signed_on'] },
    })
    for (const narrower of [
      withAction(checker, DOC, 'update', false),
      withAction(checker, DOC, 'read', false),
      withModule(checker, 'area', false),
    ]) {
      expect(grantsChange('checker_role', narrower, roles)).toHaveProperty('editable_fields', {})
      // The box comes back as it was when the action does.
      expect(narrower.editable).toEqual({ doc: ['signed_on'] })
    }
  })

  const copyOf = (over: Partial<NewRole> = {}): NewRole & { partyKind: 'main_contractor' } => {
    const start = copiedRights(roles, 'checker_role', everything)
    return {
      from: 'checker_role',
      label: { tr: ' Gece denetçisi ' },
      description: {},
      start,
      rights: start,
      ...over,
      partyKind: 'main_contractor',
    }
  }

  it('is a copy when only the name is new', () => {
    expect(newRoleChange(copyOf(), roles, 'tr')).toEqual({
      kind: 'copy',
      from: 'checker_role',
      label: { tr: 'Gece denetçisi', en: 'Gece denetçisi' },
      description: { tr: '', en: '' },
    })
  })

  it('is a role of its own, with all it has, when a box was changed', () => {
    const { start } = copyOf()
    const rights = withAction(start, DOC, 'export', false)
    expect(newRoleChange(copyOf({ rights }), roles, 'tr')).toMatchObject({
      kind: 'create',
      party_kind: 'main_contractor',
      grants: rights.grants,
      editable_fields: { doc: ['signed_on'] },
      // The role it is a copy of sees it: without this it would start hidden.
      open_fields: { doc: ['secret'] },
    })
  })
})

describe('fields that start hidden', () => {
  it('are asked for only where the boxes show them', () => {
    const fresh = emptyRights(roles)
    expect(openedFields(fresh, roles)).toEqual({})
    const opened = withSeen(fresh, 'doc', secret, { path: 'secret', on: true })
    expect(openedFields(opened, roles)).toEqual({ doc: ['secret'] })
  })

  it('of a group are named by the parts that are shown', () => {
    const hiding = projectRoles({ startsHidden: { doc: ['sides'] } })
    const sides = DOC.fields.find(({ path }) => path === 'sides') as Field
    const fresh = emptyRights(hiding)
    const some = withSeen(fresh, 'doc', sides, { path: 'sides.heat', on: true })
    expect(openedFields(some, hiding)).toEqual({ doc: ['sides.heat'] })
    const all = withSeen(fresh, 'doc', sides, { path: 'sides', on: true })
    expect(openedFields(all, hiding)).toEqual({ doc: ['sides'] })
  })
})

describe('a copy by somebody who cannot give everything', () => {
  it('starts without what they do not have', () => {
    const limited = managerRoles()
    const start = copiedRights(limited, 'lead_role', giveableOf(limited))
    expect(start.grants).toMatchObject({ definition: 'view', manage_users: false, ai_spend: false })
    const rest = copiedRights(limited, 'checker_role', giveableOf(limited))
    expect(rest.grants.records['item']).toEqual(['read'])
    expect(rest.editable).toEqual({})
    expect(rest.grants.readonly_fields).toBeUndefined()
  })

  it('hides and closes the fields they do not see or write', () => {
    const limited = managerRoles({
      cannotGive: [
        { kind: 'field', type: 'doc', action: 'read', path: 'secret' },
        { kind: 'field', type: 'doc', action: 'update', path: 'title' },
        { kind: 'module', module: 'store' },
      ],
    })
    const { grants } = copiedRights(limited, 'checker_role', giveableOf(limited))
    expect(grants.hidden_fields).toEqual({ doc: ['secret'] })
    expect(grants.readonly_fields).toEqual({ doc: ['title'] })
    expect(grants.modules).toEqual(['area'])
  })

  it('is the whole role for the account owner', () => {
    expect(copiedRights(roles, 'lead_role', everything)).toEqual(rightsOf(LEAD_ROLE))
    expect(copiedRights(roles, 'crew_role', everything)).toEqual(rightsOf(CREW_ROLE))
  })
})

describe('filledNames', () => {
  it('gives every language a name', () => {
    expect(filledNames({ tr: ' Okur ', en: '' }, ['tr', 'en'], 'tr')).toEqual({
      tr: 'Okur',
      en: 'Okur',
    })
    expect(filledNames({ tr: 'Okur', en: 'Reader' }, ['tr', 'en'], 'tr').en).toBe('Reader')
    // A description written in the other language alone.
    expect(filledNames({ en: 'Reads.' }, ['tr', 'en'], 'tr').tr).toBe('Reads.')
    expect(filledNames({}, ['tr', 'en'], 'tr')).toEqual({ tr: '', en: '' })
  })
})

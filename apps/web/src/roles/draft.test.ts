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
  sees,
  withAction,
  withModule,
  withSeen,
  withWritten,
  type FieldPart,
  type Field,
  type Rights,
} from './grants.ts'

const roles = projectRoles()
const checker = rightsOf(CHECKER_ROLE)
const secret = DOC.fields.find(({ path }) => path === 'secret') as Field
const everything = giveableOf(roles)
const DOCS = roles.types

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
    expect(onTopOf(checker, { was: checker, now: mine }, roles.types)).toBe(mine)
  })

  it('keeps what the other person did, in both directions', () => {
    const theirs = withAction(
      withAction(withModule(checker, 'screens', true), ITEM, 'export', false),
      NOTE,
      'create',
      true,
    )
    const both = onTopOf(theirs, { was: checker, now: mine }, roles.types)
    expect(both.grants.modules).toEqual(['area', 'store', 'screens'])
    expect(both.grants.records).toEqual({
      doc: ['read', 'create', 'update'],
      item: ['read'],
      note: ['read', 'create'],
    })
  })

  it('does not bring back a field the other person has hidden, nor one they have opened', () => {
    const hid = withSeen(checker, 'doc', secret, { path: 'secret', on: false })
    expect(onTopOf(hid, { was: checker, now: mine }, roles.types).grants.hidden_fields).toEqual({
      doc: ['secret'],
    })
    expect(onTopOf(checker, { was: hid, now: hid }, roles.types).grants.hidden_fields).toEqual({})
  })

  it('leaves no action on records that one of the two stopped seeing', () => {
    const unseen = withAction(checker, DOC, 'read', false)
    const added = withAction(checker, DOC, 'delete', true)
    expect(
      onTopOf(unseen, { was: checker, now: added }, roles.types).grants.records,
    ).not.toHaveProperty('doc')
    expect(
      onTopOf(added, { was: checker, now: unseen }, roles.types).grants.records,
    ).not.toHaveProperty('doc')
  })

  it('changes a single value only when it was changed here', () => {
    const narrow: Rights = { ...checker, grants: { ...checker.grants, party_scope: 'own' } }
    expect(onTopOf(narrow, { was: checker, now: mine }, roles.types).grants.party_scope).toBe('own')
    expect(onTopOf(mine, { was: checker, now: narrow }, roles.types).grants.party_scope).toBe('own')
  })

  describe('of a group two people take apart', () => {
    const sides = DOC.fields.find(({ path }) => path === 'sides') as Field
    const grade = sides.parts[0] as FieldPart
    const hide = (rights: Rights, path: string): Rights =>
      withSeen(rights, 'doc', sides, { path, on: false })
    const seen = (rights: Rights): readonly boolean[] =>
      sides.parts.map((part) => sees(rights, 'doc', part))
    const naming: Rights = {
      ...checker,
      grants: { ...checker.grants, visible_fields: { doc: ['title', 'sides'] } },
    }

    it.each([
      ['named as seen', naming],
      ['hidden by name', checker],
    ])('%s: what each of them closed stays closed', (_name, was) => {
      const both = onTopOf(hide(was, 'sides.heat'), { was, now: hide(was, 'sides.grade') }, DOCS)
      expect(seen(both)).toEqual([false, false])
      expect(sees(both, 'doc', DOC.fields.find(({ path }) => path === 'title') as Field)).toBe(true)
    })

    it('what each of them opened is open', () => {
      const was = hide(checker, 'sides')
      const open = (path: string): Rights => withSeen(was, 'doc', sides, { path, on: true })
      const both = onTopOf(open('sides.heat'), { was, now: open('sides.grade') }, DOCS)
      expect(seen(both)).toEqual([true, true])
    })

    it('a link one of them closed as a whole stays closed, whatever the other did inside', () => {
      const link: Field = { ...sides, kind: 'link' }
      const linked = [{ ...DOC, fields: [link] }]
      const now = withWritten(checker, 'doc', link, { part: link, on: false })
      const part = withWritten(checker, 'doc', link, { part: grade, on: false })
      const both = onTopOf(now, { was: checker, now: part }, linked)
      expect(both.grants.readonly_fields?.['doc']).toContain('sides')
      const hid = onTopOf(hide(checker, 'sides'), { was: checker, now: part }, linked)
      expect(sees(hid, 'doc', link)).toBe(false)
    })

    it('stays one name when nobody took it apart', () => {
      const other = withAction(naming, NOTE, 'create', true)
      const both = onTopOf(
        other,
        { was: naming, now: withAction(naming, DOC, 'export', false) },
        DOCS,
      )
      expect(both.grants.visible_fields).toEqual({ doc: ['title', 'sides'] })
    })
  })

  it('keeps the names of what a role sees only where it still names them', () => {
    const named = (doc: string[]): Rights => ({
      ...checker,
      grants: { ...checker.grants, visible_fields: { doc } },
    })
    const edit = { was: named(['title']), now: named(['title', 'sides']) }
    expect(onTopOf(named(['secret', 'title']), edit, roles.types).grants.visible_fields).toEqual({
      doc: ['secret', 'title', 'sides'],
    })
    expect(onTopOf(checker, edit, roles.types).grants).not.toHaveProperty('visible_fields')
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
      isNarrower: false,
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

  it('is no copy once the role it comes from is not what the boxes say', () => {
    const { grants } = CHECKER_ROLE
    const wider = { ...CHECKER_ROLE, grants: { ...grants, manage_users: true } }
    const now = projectRoles({ roles: [wider] })
    const change = newRoleChange(copyOf(), now, 'tr')
    expect(change).toMatchObject({ kind: 'create', grants: { manage_users: false } })
    expect(newRoleChange(copyOf(), projectRoles({ roles: [] }), 'tr').kind).toBe('create')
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

  it('has no place in the writers of a field that is not seen', () => {
    const limited = managerRoles({
      cannotGive: [{ kind: 'field', type: 'doc', action: 'read', path: 'signed_on' }],
    })
    const start = copiedRights(limited, 'checker_role', giveableOf(limited))
    expect(start.grants.hidden_fields).toEqual({ doc: ['signed_on'] })
    expect(start.editable).toEqual({})
  })

  it('leaves out a value they cannot upload, which has no box to turn off', () => {
    const uploads = { ...CHECKER_ROLE, editableFields: { doc: ['doc_state', 'signed_on'] } }
    const at = '/record_types/doc/fields/doc_state/editable_by'
    const limited = managerRoles({
      roles: [uploads],
      cannotGive: [{ kind: 'list', list: 'edit', at, labels: [] }],
    })
    const start = copiedRights(limited, 'checker_role', giveableOf(limited))
    expect(start.editable).toEqual({ doc: ['signed_on'] })
  })

  it('closes of a group only the parts that cannot be given: the server gives the others', () => {
    const [grade, heat] = ['sides.grade', 'sides.heat']
    const limited = managerRoles({
      cannotGive: ['sides', 'sides.grade'].map((path) => ({
        ...{ kind: 'field' as const, type: 'doc', action: 'update' as const },
        path,
      })),
    })
    const start = copiedRights(limited, 'checker_role', giveableOf(limited))
    expect(start.grants.readonly_fields?.['doc']).toContain(grade)
    expect(start.grants.readonly_fields?.['doc']).not.toContain(heat)
    expect(start.grants.readonly_fields?.['doc']).not.toContain('sides')
  })

  it('keeps the name in linked records where only the open table cannot be given', () => {
    const right = { kind: 'record', type: 'note', action: 'read' } as const
    const closed = {
      ...CHECKER_ROLE,
      grants: { ...CHECKER_ROLE.grants, modules: ['area'] },
    }
    const start = (...modules: readonly boolean[]): Rights => {
      const limited = projectRoles({
        roles: [closed],
        cannotGive: modules.map((module) => ({ ...right, module })),
      })
      return copiedRights(limited, 'checker_role', giveableOf(limited))
    }
    expect(start(true).grants.records['note']).toEqual(['read'])
    expect(start(true, false).grants.records).not.toHaveProperty('note')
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
    // A description that was cleared does not come back in another language.
    for (const names of [{ tr: ' ', en: 'Reads.' }, {}]) {
      expect(filledNames(names, ['tr', 'en'], 'tr')).toEqual({ tr: '', en: '' })
    }
  })
})

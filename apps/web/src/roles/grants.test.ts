import { describe, expect, it } from 'vitest'
import {
  CHECKER_ROLE,
  CREW_ROLE,
  DOC,
  field,
  ITEM,
  NOTE,
  part,
  projectRoles,
} from '../test/roles-fixtures.ts'
import {
  actionsOf,
  countFields,
  emptyRights,
  listWith,
  pathsOf,
  rightsOf,
  sees,
  unseenTarget,
  waitsForUpdate,
  withAction,
  withModule,
  withSeen,
  withWritten,
  writes,
  type Field,
  type Rights,
} from './grants.ts'

const fieldOf = (path: string): Field => {
  const found = DOC.fields.find((one) => one.path === path)
  if (found === undefined) throw new Error(path)
  return found
}
const sides = fieldOf('sides')
const [grade, heat] = sides.parts
if (grade === undefined || heat === undefined) throw new Error('no parts')
const checker = rightsOf(CHECKER_ROLE)
const hidden = (rights: Rights): readonly string[] => pathsOf(rights.grants.hidden_fields, 'doc')
const closed = (rights: Rights): readonly string[] => pathsOf(rights.grants.readonly_fields, 'doc')

describe('listWith', () => {
  it('writes a group by itself, or by its parts when one of them stays out', () => {
    expect(listWith([], sides, 'sides', true)).toEqual(['sides'])
    expect(listWith(['title', 'sides'], sides, 'sides.grade', false)).toEqual([
      'title',
      'sides.heat',
    ])
    expect(listWith(['sides.heat'], sides, 'sides', true)).toEqual(['sides'])
    expect(listWith(['sides.heat', 'title'], sides, 'sides', false)).toEqual(['title'])
    // The group says it already.
    expect(listWith(['sides'], sides, 'sides.grade', true)).toEqual(['sides'])
  })
})

describe('seeing a field', () => {
  it('is on until it is hidden, by itself or with its group', () => {
    const without = withSeen(checker, 'doc', sides, { path: 'sides', on: false })
    expect(hidden(without)).toEqual(['sides'])
    expect(sees(without, 'doc', grade)).toBe(false)
    const back = withSeen(without, 'doc', sides, { path: 'sides.grade', on: true })
    expect(hidden(back)).toEqual(['sides.heat'])
    expect([sees(back, 'doc', grade), sees(back, 'doc', heat)]).toEqual([true, false])
    // The role as it was is not touched.
    expect(hidden(checker)).toEqual([])
  })

  it('cannot be taken from a field that says which record it is', () => {
    const odd = withSeen(checker, 'doc', fieldOf('doc_no'), { path: 'doc_no', on: false })
    expect(sees(odd, 'doc', fieldOf('doc_no'))).toBe(true)
  })

  it('is the list itself where the role names what it sees', () => {
    const named: Rights = {
      ...checker,
      grants: { ...checker.grants, visible_fields: { doc: ['sides.grade'] } },
    }
    expect(sees(named, 'doc', fieldOf('title'))).toBe(false)
    expect([sees(named, 'doc', sides), sees(named, 'doc', heat)]).toEqual([true, false])
    const more = withSeen(named, 'doc', fieldOf('title'), { path: 'title', on: true })
    expect(more.grants.visible_fields).toEqual({ doc: ['sides.grade', 'title'] })
    const none = withSeen(named, 'doc', sides, { path: 'sides', on: false })
    // Empty, it still says that nothing is seen; left out, everything would be.
    expect(none.grants.visible_fields).toEqual({ doc: [] })
    expect(hidden(none)).toEqual([])
  })
})

describe('writing a field', () => {
  it('is closed by the list of the role', () => {
    const title = fieldOf('title')
    expect(writes(checker, 'doc', title)).toBe(true)
    const off = withWritten(checker, 'doc', title, { part: title, on: false })
    expect(closed(off)).toEqual(['title'])
    expect(writes(off, 'doc', title)).toBe(false)
    expect(closed(withWritten(off, 'doc', title, { part: title, on: true }))).toEqual([])
  })

  it('of a field with writers of its own is a place in that list', () => {
    const signed = fieldOf('signed_on')
    expect(writes(checker, 'doc', signed)).toBe(true)
    const off = withWritten(checker, 'doc', signed, { part: signed, on: false })
    expect(off.editable).toEqual({})
    expect(closed(off)).toEqual([])
    const on = withWritten(off, 'doc', signed, { part: signed, on: true })
    expect(on.editable).toEqual({ doc: ['signed_on'] })
  })

  it('of a field with writers of its own waits for changing the records', () => {
    const signed = fieldOf('signed_on')
    const adding = withAction(checker, DOC, 'update', false)
    expect(actionsOf(adding, 'doc')).toContain('create')
    expect([writes(adding, 'doc', signed), waitsForUpdate(adding, 'doc', signed)]).toEqual([
      ...[false, true],
    ])
    // Any other field is written when a record is added.
    expect(writes(adding, 'doc', fieldOf('title'))).toBe(true)
    expect(writes(withAction(adding, DOC, 'update', true), 'doc', signed)).toBe(true)
  })

  it('means seeing it too, and is nothing for what the platform fills in', () => {
    const title = fieldOf('title')
    const unseen = withSeen(checker, 'doc', title, { path: 'title', on: false })
    expect(writes(unseen, 'doc', title)).toBe(false)
    const on = withWritten(unseen, 'doc', title, { part: title, on: true })
    expect([sees(on, 'doc', title), writes(on, 'doc', title)]).toEqual([true, true])
    expect(writes(checker, 'doc', fieldOf('created_at'))).toBe(false)
  })
})

describe('actions and modules', () => {
  it('nothing can be done with a record that is not seen', () => {
    const added = withAction(checker, NOTE, 'export', true)
    expect(actionsOf(added, 'note')).toEqual(['read', 'export'])
    const fresh = withAction(emptyRights(projectRoles()), ITEM, 'create', true)
    expect(actionsOf(fresh, 'item')).toEqual(['read', 'create'])
    expect(withAction(checker, DOC, 'read', false).grants.records).not.toHaveProperty('doc')
    expect(actionsOf(withAction(checker, DOC, 'export', false), 'doc')).toEqual([
      'read',
      'create',
      'update',
    ])
  })

  it('a module opened with nothing in it shows its tables; otherwise they stay as they are', () => {
    const fresh = withModule(emptyRights(projectRoles()), 'area', true, [DOC, ITEM])
    expect(fresh.grants.records).toEqual({ doc: ['read'], item: ['read'] })
    const crew = withModule(rightsOf(CREW_ROLE), 'store', true, [NOTE])
    expect(crew.grants.modules).toEqual(['area', 'store'])
    expect(crew.grants.records).toEqual(CREW_ROLE.grants.records)
    const off = withModule(checker, 'area', false, [DOC, ITEM])
    expect(off.grants.modules).toEqual(['store'])
    expect(off.grants.records).toEqual(checker.grants.records)
  })

  it('a role made from nothing hides what others do not see either', () => {
    const fresh = emptyRights(projectRoles())
    expect(sees(fresh, 'doc', fieldOf('secret'))).toBe(false)
    expect(sees(fresh, 'doc', fieldOf('title'))).toBe(true)
  })

  it('counts fields, not the groups they are in', () => {
    const narrow = withSeen(checker, 'doc', sides, { path: 'sides', on: false })
    const title = fieldOf('title')
    const both = withWritten(narrow, 'doc', title, { part: title, on: false })
    expect(countFields(both, DOC)).toEqual({ hidden: 2, readOnly: 1 })
  })
})

describe('a link to records the role does not see', () => {
  const inside = part('about.pages', 'Sayfa')
  const about = field('about', 'İlgili not', { kind: 'link', to: 'note', parts: [inside] })
  const blind = withAction(checker, NOTE, 'read', false)

  it('is known by its target, for what is kept with the link as well', () => {
    expect(unseenTarget(blind, about, about)).toBe('note')
    expect(unseenTarget(blind, about, inside)).toBe('note')
    expect(unseenTarget(checker, about, about)).toBeNull()
    expect(unseenTarget(blind, fieldOf('title'), fieldOf('title'))).toBeNull()
  })

  it('needs seeing them alone, not the module they are in', () => {
    const closed = withModule(checker, 'store', false)
    expect(unseenTarget(closed, about, about)).toBeNull()
  })

  it('keeps the right that is saved', () => {
    expect(writes(blind, 'doc', about)).toBe(true)
  })
})

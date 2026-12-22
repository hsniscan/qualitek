// The intent a request carries (decision 0014 §13) and the four that change one role; copying has its own file.
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { describe, expect, it } from 'vitest'
import { MAX_LABEL, MAX_ROLES, parseRoleChange, planRoleChange } from '../../src/index.ts'
import type { RoleChange } from '../../src/index.ts'
import { change as edit, person, readJson } from '../support.ts'
import {
  accepted,
  at,
  grants,
  grantsOf,
  lines,
  names,
  NEW,
  OWNER,
  refusal,
  roleOf,
  ROLES_DEFINITION,
} from './support.ts'

const paths = (of: { patch: { ops: readonly { op: string; path: string }[] } }): string[] =>
  of.patch.ops.map(({ op, path }) => `${op} ${path}`)
const create = (more: object = {}): RoleChange => ({
  kind: 'create',
  label: names('Reader'),
  party_kind: 'any',
  grants: grantsOf('helper'),
  ...more,
})

describe('the shape of a change', () => {
  const problems = (input: unknown): string[] => {
    const parsed = parseRoleChange(input as JsonValue)
    if (parsed.ok) return []
    expect(parsed.code).toBe('invalid_change')
    return parsed.code === 'invalid_change' ? parsed.problems.map((p) => `${p.at} ${p.rule}`) : []
  }

  it.each<[string, RoleChange]>([
    ['create', create({ description: names('d'), editable_fields: { job: ['fee'] } })],
    ['copy', { kind: 'copy', from: 'clerk', label: names('Copy') }],
    ['rename', { kind: 'rename', role: 'clerk', label: names('Name') }],
    ['grants', grants('clerk', {}, { job: ['crew.hours'] })],
    ['remove', { kind: 'remove', role: 'clerk', move_to: 'viewer' }],
    ['remove, to nobody', { kind: 'remove', role: 'clerk' }],
  ])('takes %s as it is', (_name, change) => {
    expect(parseRoleChange(change as unknown as JsonValue)).toEqual({ ok: true, change })
  })

  it.each<[string, unknown, string[]]>([
    ['nothing', null, ['$ type']],
    ['a list', [], ['$ type']],
    ['no kind', {}, ['kind enum']],
    ['a kind of the prototype', { kind: 'toString' }, ['kind enum']],
    ['the id of the new role', create({ role: 'mine' }), ['$ additionalProperties']],
    ['another party kind', create({ party_kind: 'venture' }), ['party_kind enum']],
    ['no party kind', { ...create(), party_kind: undefined }, ['party_kind enum']],
    ['a package', create({ package: 'base' }), ['$ additionalProperties']],
    [
      'the party kind of a role that is there',
      { ...grants('clerk', {}), party_kind: 'any' },
      ['$ additionalProperties'],
    ],
    [
      'the party kind among the grants',
      { kind: 'grants', role: 'clerk', grants: { ...grantsOf('clerk'), party_kind: 'any' } },
      ['grants additionalProperties'],
    ],
    [
      'an unknown action',
      grants('clerk', { records: { job: ['read', 'approve'] } }),
      ['grants/records/job/1 enum'],
    ],
    ['no scope', grants('clerk', { party_scope: undefined }), ['grants required']],
    [
      'an item of a group in depth',
      grants('clerk', {}, { job: ['a.b.c'] }),
      ['editable_fields/job/0 pattern'],
    ],
    ['an empty name', { kind: 'rename', role: 'clerk', label: { en: '  ' } }, ['label/en pattern']],
    [
      'a name with a character nobody sees',
      { kind: 'rename', role: 'clerk', label: { en: 'Cle\u200Brk' } },
      ['label/en pattern'],
    ],
    [
      'a name in two lines',
      { kind: 'rename', role: 'clerk', label: { en: 'Clerk\n' } },
      ['label/en pattern'],
    ],
    [
      'a long name',
      { kind: 'rename', role: 'clerk', label: { en: 'x'.repeat(MAX_LABEL + 1) } },
      ['label/en maxLength'],
    ],
    ['no name', { kind: 'copy', from: 'clerk', label: {} }, ['label minProperties']],
  ])('refuses %s', (_name, input, expected) => {
    expect(problems(input)).toEqual(expected)
  })

  it('knows everything a role of the schema can have', () => {
    const schema = readJson('schema', 'definition.schema.json') as JsonObject
    const known = Object.keys(at(schema, '$defs/role/properties') as JsonObject)
    const named = ['label', 'package', 'description', 'party_kind']
    const all = Object.fromEntries(known.map((key) => [key, 'x']))
    const told = problems({ kind: 'grants', role: 'clerk', grants: all })
    const refusedKeys = new Set(told.map((p) => p.split(' ')[0]?.split('/')[1]))
    // every other key is looked at by its own schema; these four are not taken
    expect(known.filter((key) => !refusedKeys.has(key)).sort()).toEqual(named.sort())
  })
})

describe('the languages of the project', () => {
  const extra = { ...names('Reader'), de: 'Leser' }
  it.each<[string, RoleChange, string[]]>([
    [
      'a new role',
      create({ label: extra, description: { fr: 'x', ...extra } }),
      ['label/de', 'description/fr', 'description/de'],
    ],
    ['a copy', { kind: 'copy', from: 'clerk', label: extra }, ['label/de']],
    ['another name', { kind: 'rename', role: 'clerk', label: extra }, ['label/de']],
    [
      'no description, in another one',
      { kind: 'rename', role: 'clerk', label: names('N'), description: { de: '' } },
      ['description/de'],
    ],
  ])('are the only ones: %s', (_name, change, at) => {
    const wrong = at.map((place) => ({ at: place, rule: 'unknown_language' }))
    expect(refusal('invalid_change', change).problems).toEqual(wrong)
  })
})

describe('making a role', () => {
  it('adds one that belongs to no package, under the id of the caller', () => {
    const made = accepted(create({ description: names('d') }))
    expect(paths(made)).toEqual([`add /roles/${NEW}`])
    expect(made.role).toBe(NEW)
    const role = roleOf(made.definition, NEW)
    expect(Object.hasOwn(role, 'package')).toBe(false)
    expect(role).toMatchObject({
      label: names('Reader'),
      description: names('d'),
      party_kind: 'any',
    })
    expect(made.effect.change).toBe('added')
    expect(made.effect.lost).toEqual([])
  })

  it('puts it in the list of a field only listed roles write', () => {
    const change = create({ editable_fields: { job: ['fee', 'crew.hours', 'checks.reason'] } })
    const made = accepted(change)
    expect(at(made.definition, 'record_types/job/fields/fee/editable_by')).toEqual([
      'boss',
      'clerk',
      NEW,
    ])
    expect(paths(made)).toHaveLength(4)
    expect(lines(made.effect.gained)).toContain(
      'list edit /record_types/job/fields/fee/editable_by',
    )
  })

  it('may be the first one in a list where nobody writes', () => {
    const made = accepted(create({ editable_fields: { job: ['frozen'] } }))
    expect(at(made.definition, 'record_types/job/fields/frozen/editable_by')).toEqual([NEW])
  })

  it('does not make a list where everybody writes', () => {
    const no = refusal('invalid_change', create({ editable_fields: { job: ['note'], doc: ['x'] } }))
    expect(no.problems).toEqual([
      { at: 'editable_fields/job/note', rule: 'no_list' },
      { at: 'editable_fields/doc/x', rule: 'no_list' },
    ])
  })

  it('needs an id nobody has', () => {
    const made = (newRole: string): unknown =>
      planRoleChange(ROLES_DEFINITION, create(), { person: OWNER, newRole })
    for (const id of ['clerk', '', 'Role_1', '__proto__', 'a/b', 'r'.repeat(65)])
      expect(() => made(id), id).toThrow(RangeError)
  })

  it('is not made beside fifty others', () => {
    const more = Array.from({ length: MAX_ROLES }, (_, i) => i)
      .slice(Object.keys(ROLES_DEFINITION['roles'] as object).length + 1)
      .map((i) => ({
        at: ['roles', `r${String(i)}`],
        set: { ...roleOf(ROLES_DEFINITION, 'viewer'), label: names(`r${String(i)}`) },
      }))
    const nearly = edit(ROLES_DEFINITION, ...more)
    const full = accepted(create(), OWNER, nearly).definition
    expect(Object.keys(full['roles'] as object)).toHaveLength(MAX_ROLES)
    const again = { ...create(), label: names('One more') } as RoleChange
    const from = edit(full, { at: ['roles', 'r_other'], set: full['roles'] && roleOf(full, NEW) })
    expect(
      refusal('role_limit_reached', again, OWNER, edit(from, { at: ['roles', NEW], remove: true })),
    ).toMatchObject({ limit: 50 })
    const copy = { kind: 'copy', from: 'viewer', label: names('One more') } as const
    refusal('role_limit_reached', copy, OWNER, edit(from, { at: ['roles', NEW], remove: true }))
  })
})

describe('what starts hidden in a new role', () => {
  // chief: cost, crew.hours; viewer: note. sub and lab, who see less, are narrow
  const HIDDEN = { job: ['cost', 'crew.hours', 'note'] }
  const reader = grantsOf('helper', { hidden_fields: undefined })

  it('is what a role that sees every record does not see, on every type', () => {
    const made = accepted(create({ grants: reader }))
    expect(roleOf(made.definition, NEW)['hidden_fields']).toEqual(HIDDEN)
    expect(made.effect.starts_hidden).toEqual(HIDDEN)
    expect(lines(made.effect.gained)).not.toContain('field job read cost')
    const elsewhere = accepted(create({ grants: { ...reader, records: { doc: ['read'] } } }))
    expect(roleOf(elsewhere.definition, NEW)['hidden_fields']).toEqual(HIDDEN)
  })

  it('goes with what is hidden by hand', () => {
    const more = { ...reader, hidden_fields: { job: ['done', 'note'], doc: ['title'] } }
    const made = accepted(create({ grants: more }))
    expect(roleOf(made.definition, NEW)['hidden_fields']).toEqual({
      job: ['done', 'note', 'cost', 'crew.hours'],
      doc: ['title'],
    })
  })

  it('is opened when asked for, a part of a container by itself', () => {
    const made = accepted(create({ grants: reader, open_fields: { job: ['note', 'crew'] } }))
    expect(made.effect.starts_hidden).toEqual({ job: ['cost'] })
    const closed = edit(ROLES_DEFINITION, {
      at: ['roles', 'viewer', 'hidden_fields', 'job'],
      set: ['readings'],
    })
    const part = accepted(
      create({ grants: reader, open_fields: { job: ['readings.point', 'cost', 'crew.hours'] } }),
      OWNER,
      closed,
    )
    expect(part.effect.starts_hidden).toEqual({ job: ['readings.value'] })
  })

  it('is not a field that is not there', () => {
    const no = refusal('invalid_change', create({ open_fields: { job: ['nothing'] } }))
    expect(no.problems).toEqual([{ at: 'open_fields/job/nothing', rule: 'unknown_field' }])
  })

  it('is left to a list of the only fields it sees, on that type', () => {
    const only = { ...reader, visible_fields: { job: ['note'] } }
    const made = accepted(create({ grants: only }))
    expect(made.effect.starts_hidden).toEqual({})
    expect(lines(made.effect.gained)).toContain('record job read true')
  })

  it('counts a role that names the only fields it sees', () => {
    const named = edit(ROLES_DEFINITION, {
      at: ['roles', 'viewer', 'visible_fields'],
      set: { doc: ['title'] },
    })
    const hidden = accepted(create({ grants: reader }), OWNER, named).effect.starts_hidden['doc']
    expect(hidden).toContain('created_at')
    expect(hidden).toContain('proofs')
    expect(hidden).not.toContain('title')
    // the key and the party field, and what is always returned
    expect(hidden?.filter((path) => ['doc_no', 'holder', 'id'].includes(path))).toEqual([])
  })
})

describe('naming a role', () => {
  const rename = (label: object, role = 'clerk'): RoleChange =>
    ({ kind: 'rename', role, label }) as RoleChange

  it('changes its label and nothing it gives', () => {
    const made = accepted(rename(names('Scribe')))
    expect(paths(made)).toEqual(['replace /roles/clerk/label/tr', 'replace /roles/clerk/label/en'])
    expect(roleOf(made.definition, 'clerk')).toMatchObject({
      package: 'base',
      description: { en: 'Opens' },
    })
    expect(made.effect).toMatchObject({ change: 'changed', gained: [], lost: [], wider: false })
    const both = accepted({ ...rename(names('Scribe')), description: names('d') } as RoleChange)
    expect(roleOf(both.definition, 'clerk')['description']).toEqual(names('d'))
  })

  it('takes a description out when it is empty in every language', () => {
    const described = (description: object, role = 'clerk'): RoleChange =>
      ({ kind: 'rename', role, label: names(role), description }) as RoleChange
    const none = { tr: '', en: '' }
    const parsed = parseRoleChange(described(none) as unknown as JsonValue)
    expect(parsed).toEqual({ ok: true, change: described(none) })
    const made = accepted(described(none))
    expect(paths(made)).toEqual(['remove /roles/clerk/description'])
    // of a role that has none it says nothing new
    expect(accepted(described(none, 'helper')).patch.ops).toEqual([])
    for (const half of [
      { tr: 'Açar', en: '' },
      { tr: ' ', en: ' ' },
    ])
      expect(parseRoleChange(described(half) as unknown as JsonValue).ok).toBe(false)
    const copied: RoleChange = {
      kind: 'copy',
      from: 'clerk',
      label: names('c'),
      description: { en: '' },
    }
    for (const change of [create({ description: none }), copied])
      expect(Object.keys(roleOf(accepted(change).definition, NEW))).not.toContain('description')
  })

  it('needs every language of the project', () => {
    const no = refusal('role_rejected', rename({ en: 'Scribe' }))
    expect(no.problems.length).toBeGreaterThan(0)
    expect(Object.keys(no.problems[0] ?? {}).sort()).toEqual(['code', 'where'])
  })

  it.each<[string, object]>([
    ['the name of another role', { tr: 'Yazıcı', en: 'viewer' }],
    ['in one language', { tr: 'viewer (tr)', en: 'Reader' }],
    ['in another case and with more spaces', { tr: 'Yazıcı', en: '  VIEWER ' }],
    ['in letters of another width', { tr: 'Yazıcı', en: 'ｖiewer' }],
  ])('refuses %s', (_name, label) => {
    expect(refusal('role_name_taken', rename(label)).role).toBe('viewer')
    refusal('role_name_taken', create({ label }))
    refusal('role_name_taken', { kind: 'copy', from: 'clerk', label } as RoleChange)
  })

  it('knows the letters of a language', () => {
    const turkish = accepted(rename({ tr: 'İnspektör I', en: 'a' })).definition
    refusal('role_name_taken', rename({ tr: 'inspektör ı', en: 'b' }, 'viewer'), OWNER, turkish)
    accepted(rename({ tr: 'inspektör i', en: 'b' }, 'viewer'), OWNER, turkish)
  })

  it('may keep its own', () => {
    const same = accepted(rename(names('clerk')))
    expect(same.patch.ops).toEqual([])
    expect(same.inverse.ops).toEqual([])
  })
})

describe('changing what a role gives', () => {
  it('writes only what is different', () => {
    const made = accepted(grants('clerk', { modules: ['jobs', 'papers'], ai_spend: true }))
    expect(paths(made)).toEqual(['replace /roles/clerk/modules', 'replace /roles/clerk/ai_spend'])
    expect(lines(made.effect.lost)).toEqual([
      'field job create site_code',
      'field job update site_code',
      'module site',
      'record spot create true',
      'record spot read true',
    ])
    expect(lines(made.effect.gained)).toEqual(['ai_spend'])
  })

  it('takes out what is left out, but not whose the role is', () => {
    const from = edit(ROLES_DEFINITION, {
      at: ['roles', 'clerk', 'hidden_fields'],
      set: { job: ['cost'] },
    })
    const made = accepted(grants('clerk', {}), OWNER, from)
    const role = roleOf(made.definition, 'clerk')
    expect(Object.keys(role)).not.toContain('hidden_fields')
    expect(role).toMatchObject({ package: 'base', label: names('clerk'), party_kind: 'any' })
    expect(lines(made.effect.gained)).toContain('field job read cost')
  })

  it('moves the role in and out of the lists of who writes a field', () => {
    const made = accepted(grants('clerk', {}, { job: ['fee'], doc: ['title'] }))
    expect(at(made.definition, 'record_types/job/fields/crew/through/hours/editable_by')).toEqual([
      'helper',
    ])
    expect(at(made.definition, 'record_types/job/fields/fee/editable_by')).toEqual([
      'boss',
      'clerk',
    ])
    expect(lines(made.effect.lost)).toContain('field job update checks.reason')
  })

  it('leaves the lists alone when they are not named', () => {
    const made = accepted(grants('clerk', { ai_spend: true }))
    expect(paths(made)).toEqual(['replace /roles/clerk/ai_spend'])
  })

  it('does not empty a list', () => {
    const alone = accepted({ kind: 'remove', role: 'helper' })
    const no = refusal('role_has_duty', grants('clerk', {}, {}), OWNER, alone.definition)
    expect(no.places).toEqual([
      {
        kind: 'edit',
        at: '/record_types/job/fields/crew/through/hours/editable_by',
        reason: 'last_role',
      },
      {
        kind: 'edit',
        at: '/record_types/job/field_groups/checks/fields/reason/editable_by',
        reason: 'last_role',
      },
    ])
  })

  it('is refused by the validator with the place alone', () => {
    const no = refusal('role_rejected', grants('clerk', { records: { doc: ['read'] } }))
    expect(no.problems).toContainEqual({
      code: 'role_without_permission',
      where: 'workflows.job_flow.steps.close.submit_roles',
    })
    expect(JSON.stringify(no)).not.toContain('message')
  })
})

describe('removing a role', () => {
  const remove = (role: string, move_to?: string): RoleChange => ({
    kind: 'remove',
    role,
    ...(move_to === undefined ? {} : { move_to }),
  })

  it('takes it out of every list; who is told may be nobody', () => {
    const made = accepted(remove('helper', 'viewer'))
    expect(JSON.stringify(made.definition)).not.toContain('"helper"')
    expect(at(made.definition, 'rules/late_job/do/0/notify/to')).toEqual([])
    expect(made.effect.emptied).toEqual([{ kind: 'notify', at: '/rules/late_job/do/0/notify/to' }])
    expect(paths(made).sort()).toEqual(
      [
        'remove /roles/helper',
        'replace /project/lists/told/roles',
        'replace /record_types/job/field_groups/checks/fields/reason/editable_by',
        'replace /record_types/job/fields/crew/through/hours/editable_by',
        'replace /rules/late_job/do',
        'replace /workflows/job_flow/revoke_roles',
        'replace /workflows/job_flow/steps/close/approve_roles',
        'replace /workflows/job_flow/steps/close/submit_roles',
      ].sort(),
    )
    // nobody takes over what it did
    expect(made.comparison.diffs.map(({ role }) => role)).toEqual(['helper'])
    expect(made.effect.gained).toEqual([])
  })

  it.each<[string, string[]]>([
    ['boss', ['/workflows/job_flow/steps/open/approve_roles', '/workflows/call_flow/submit_roles']],
    ['clerk', ['/record_types/job/fields/signed_by/roles']],
    ['lab', ['/workflows/inspection_plans/0/steps/open/points']],
    [
      'checker',
      ['/workflows/job_flow/steps/close/points', '/workflows/inspection_plans/0/steps/open/points'],
    ],
  ])('is refused while %s has a duty', (role, places) => {
    const told = refusal('role_has_duty', remove(role)).places.map((place) => place.at)
    expect(told).toEqual(expect.arrayContaining(places))
    if (role !== 'boss') expect(told).toHaveLength(places.length)
  })

  it('leaves one role that manages the others', () => {
    const one = accepted(remove('root')).definition
    refusal('no_admin_role', remove('chief'), OWNER, one)
    refusal('no_admin_role', grants('chief', { manage_users: false }), OWNER, one)
    refusal('no_admin_role', grants('chief', { definition: 'view' }), OWNER, one)
    accepted(grants('chief', { ai_spend: false }), OWNER, one)
  })

  it('names a role to move to that is there and stays', () => {
    expect(refusal('role_unknown', remove('helper', 'nobody')).role).toBe('nobody')
    expect(refusal('invalid_change', remove('helper', 'helper')).problems).toEqual([
      { at: 'move_to', rule: 'same_role' },
    ])
    accepted(remove('helper', 'chief'))
  })
})

describe('a role that is not there', () => {
  it.each<[string, RoleChange]>([
    ['copy', { kind: 'copy', from: 'nobody', label: names('c') }],
    ['rename', { kind: 'rename', role: 'nobody', label: names('c') }],
    ['grants', { ...grants('clerk', {}), role: 'nobody' } as RoleChange],
    ['remove', { kind: 'remove', role: 'constructor' }],
  ])('%s', (_name, change) => {
    refusal('role_unknown', change)
  })

  it('is not told to who may not ask', () => {
    refusal('forbidden', { kind: 'remove', role: 'nobody' }, person(['viewer']))
  })
})

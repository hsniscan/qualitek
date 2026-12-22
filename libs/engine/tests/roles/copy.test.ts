// Copying a role (decision 0014 §13): what goes with it, what stays, and what is left out for a manager.
import type { JsonObject } from '@qualitek/definition'
import { describe, expect, it } from 'vitest'
import { accessDiff, compileAccess, isRestrictedRole } from '../../src/index.ts'
import type { RoleChange, RolePlan } from '../../src/index.ts'
import { change as edit } from '../support.ts'
import {
  accepted,
  grantsOf,
  at,
  lines,
  manager,
  names,
  NEW,
  roleOf,
  ROLES_DEFINITION,
} from './support.ts'

const copy = (from: string, more: object = {}): RoleChange => ({
  kind: 'copy',
  from,
  label: names('Copy'),
  ...more,
})
const CHIEF = manager('chief')
const role = (made: RolePlan): JsonObject => roleOf(made.definition, NEW)
const fields = (type: string, name: string): string => `record_types/${type}/fields/${name}`

describe('a copy made by the owner', () => {
  const made = accepted(copy('clerk'))

  it('gives what the role gives, but no duty in a workflow', () => {
    const rest = { ...grantsOf('clerk'), party_kind: 'any' }
    expect(role(made)).toEqual({ ...rest, label: names('Copy') })
    expect(made.effect.dropped).toEqual([])
    expect(made.effect.duties_left).toEqual([
      { kind: 'submit', at: '/workflows/job_flow/steps/close/submit_roles' },
      { kind: 'submit', at: '/workflows/call_flow/states/closed/submit_roles' },
      { kind: 'move', at: '/workflows/call_flow/transitions/0/roles' },
      { kind: 'notify', at: '/project/lists/told/roles' },
    ])
  })

  it('writes the same fields and can be chosen in the same places', () => {
    const lists = [
      `${fields('job', 'fee')}/editable_by`,
      `${fields('job', 'crew')}/through/hours/editable_by`,
      `${fields('job', 'readings')}/columns/point/editable_by`,
      'record_types/job/field_groups/checks/fields/reason/editable_by',
      `${fields('job', 'looked_by')}/roles`,
      `${fields('job', 'signed_by')}/roles`,
      `${fields('doc', 'title')}/editable_by`,
    ]
    for (const list of lists)
      expect(at(made.definition, list), list).toEqual([
        ...(at(ROLES_DEFINITION, list) as string[]),
        NEW,
      ])
    expect(made.patch.ops).toHaveLength(lists.length + 1)
    // the same rights as the source but for its duties
    const asSource = edit(made.definition, { at: ['roles', 'clerk'], remove: true })
    const [diff] = accessDiff(asSource, made.definition).filter((d) => d.role === 'clerk')
    const duties = (right: string): boolean => /^list (submit|move|notify)/u.test(right)
    const own = lines(made.comparison.diffs.find((d) => d.role === NEW)?.gained ?? [])
    expect(own).toEqual(lines(diff?.gained ?? []).filter((right) => !duties(right)))
  })

  it('has a description only when one is given', () => {
    expect(role(accepted(copy('clerk', { description: names('d') })))['description']).toEqual(
      names('d'),
    )
  })

  it('keeps the party the role is for, and its power', () => {
    expect(role(accepted(copy('sub')))).toMatchObject({ party_kind: 'subcontractor' })
    expect(isRestrictedRole(role(accepted(copy('chief'))))).toBe(true)
  })
})

describe('a copy made by a manager', () => {
  it('leaves out what he cannot give, and counts it', () => {
    const made = accepted(copy('clerk'), CHIEF)
    expect(role(made)).toMatchObject({
      modules: ['jobs', 'papers'],
      records: {
        // no file of jobs, nothing of the module he has not but the key he sees
        job: ['read', 'create', 'update'],
        call: ['read'],
        person: ['read'],
        doc: ['read', 'update'],
        spot: ['read'],
      },
      hidden_fields: { job: ['cost', 'crew.hours'] },
      readonly_fields: { job: ['note', 'readings.value'] },
    })
    const lists = (d: JsonObject): (string | undefined)[] =>
      [
        `${fields('job', 'fee')}/editable_by`,
        `${fields('job', 'looked_by')}/roles`,
        `${fields('job', 'signed_by')}/roles`,
        `${fields('doc', 'title')}/editable_by`,
      ].map((list) =>
        (at(d, list) as string[]).includes(NEW) ? list.split('/').at(-2) : undefined,
      )
    expect(lists(made.definition)).toEqual([undefined, 'looked_by', undefined, 'title'])
    expect(lines(made.effect.dropped)).toEqual([
      'field job create checks.reason',
      'field job create cost',
      'field job create cost_note',
      'field job create crew.hours',
      'field job create fee',
      'field job create note',
      'field job create readings',
      'field job create readings.value',
      'field job create site_code',
      'field job read cost',
      'field job read cost_note',
      'field job read crew.hours',
      'field job read double_cost',
      'field job update checks.reason',
      'field job update cost',
      'field job update cost_note',
      'field job update crew.hours',
      'field job update fee',
      'field job update note',
      'field job update readings',
      'field job update readings.value',
      'field job update site_code',
      // worked out from the cost of the jobs
      'field person read cost_sum',
      'field person read done_rate',
      'field person read level',
      'list edit /record_types/job/field_groups/checks/fields/reason/editable_by',
      'list edit /record_types/job/fields/crew/through/hours/editable_by',
      'list edit /record_types/job/fields/fee/editable_by',
      'list person /record_types/job/fields/signed_by/roles',
      'module site',
      'record job export true',
      'record spot create true',
      'record spot read true',
    ])
  })

  it.each(['root', 'chief', 'boss'])('of a role with power has none: %s', (from) => {
    const made = accepted(copy(from), CHIEF)
    expect(isRestrictedRole(role(made))).toBe(false)
    expect(role(made)).toMatchObject({ definition: 'view', ai_spend: false })
    expect(lines(made.effect.dropped)).toContain('definition edit')
    expect(lines(made.effect.dropped)).not.toContain('definition view')
  })

  it('of a role without power loses nothing he has', () => {
    const [own] = accessDiff(ROLES_DEFINITION, accepted(copy('chief'), CHIEF).definition)
    // everything he can do with records
    expect(own?.gained.filter(({ kind }) => kind === 'record')).toHaveLength(
      ['job', 'job', 'job'].length * 2 + 3 * 6 * 2 + 4 * 2 + 1,
    )
  })

  it('sees no field added later on a type where he would not', () => {
    const from = edit(ROLES_DEFINITION, {
      at: ['roles', 'chief', 'visible_fields'],
      set: { person: ['created_at'], job: ['note', 'crew.remark', 'checks'] },
    })
    // the chief still opens jobs: the validator asks for nothing he cannot see but the required part of a link
    const made = accepted(copy('clerk'), CHIEF, from)
    const visible = role(made)['visible_fields'] as Record<string, string[]>
    expect([...(visible['person'] ?? [])].sort()).toEqual(['created_at', 'employer', 'name'])
    // part of the crew, the group as it is
    expect(visible['job']).toContain('crew.remark')
    expect(visible['job']).not.toContain('crew')
    expect(visible['job']).toContain('checks')
    expect(Object.keys(visible).sort()).toEqual(['job', 'person'])
    expect(lines(made.effect.dropped)).toContain('later_fields person read null')
  })

  it('exports nothing of a type where he sees a field but not in a file', () => {
    // the viewer reads the note and exports nothing; the chief exports jobs without it
    const from = edit(
      ROLES_DEFINITION,
      { at: ['roles', 'viewer', 'records', 'job'], set: ['read'] },
      { at: ['roles', 'viewer', 'hidden_fields'], remove: true },
      { at: ['roles', 'chief', 'records', 'job'], set: ['read', 'create', 'update', 'export'] },
      { at: ['roles', 'chief', 'hidden_fields', 'job'], set: ['note'] },
      { at: ['roles', 'chief', 'readonly_fields'], remove: true },
    )
    const made = accepted(copy('clerk'), manager('chief', 'viewer'), from)
    expect(role(made)['records']).toMatchObject({ job: ['read', 'create', 'update'] })
    expect(role(made)['hidden_fields']).toBeUndefined()
    expect(lines(made.effect.dropped)).toContain('record job export true')
    expect(lines(made.effect.dropped)).not.toContain('field job read note')
  })

  it('exports nothing of a type where he would see a later field but not in a file', () => {
    // the viewer reads everything and exports nothing; the chief exports the fields of today
    const job = compileAccess(ROLES_DEFINITION).types.get('job')
    const today = [...(job?.fields.keys() ?? [])].filter((p) => !['id', 'version'].includes(p))
    const from = edit(
      ROLES_DEFINITION,
      { at: ['roles', 'linker', 'modules'], set: ['jobs'] },
      { at: ['roles', 'linker', 'records'], set: { job: ['read', 'export'] } },
      { at: ['roles', 'viewer', 'records', 'job'], set: ['read'] },
      { at: ['roles', 'viewer', 'hidden_fields'], remove: true },
      { at: ['roles', 'chief', 'records', 'job'], set: ['read', 'export'] },
      { at: ['roles', 'chief', 'hidden_fields'], remove: true },
      { at: ['roles', 'chief', 'readonly_fields'], remove: true },
      { at: ['roles', 'chief', 'visible_fields'], set: { job: today } },
    )
    const made = accepted(copy('linker'), manager('chief', 'viewer'), from)
    expect(role(made)['records']).toEqual({ job: ['read'] })
    expect(role(made)['visible_fields']).toBeUndefined()
    expect(lines(made.effect.dropped)).toEqual(['record job export true'])
  })

  it('closes a container he does not see or write for the parts it gets later', () => {
    const parts = ['checks.result', 'checks.reason', 'checks.sheet_no', 'checks.by']
    const columns = ['readings.point', 'readings.value']
    const from = edit(
      ROLES_DEFINITION,
      { at: ['roles', 'chief', 'hidden_fields', 'job'], set: ['checks'] },
      { at: ['roles', 'chief', 'readonly_fields', 'job'], set: ['readings'] },
      { at: ['roles', 'helper', 'hidden_fields'], set: { job: parts } },
      { at: ['roles', 'helper', 'readonly_fields'], set: { job: columns } },
    )
    const made = role(accepted(copy('helper'), CHIEF, from))
    expect(made['hidden_fields']).toEqual({ job: [...parts, 'checks'] })
    expect(made['readonly_fields']).toEqual({ job: [...columns, 'readings'] })
  })

  it('keeps the parts of a container he sees when he would not see a later one', () => {
    // one of his roles sees everything but the group, the other one part of it
    const from = edit(
      ROLES_DEFINITION,
      { at: ['roles', 'chief', 'hidden_fields', 'job'], set: ['checks'] },
      { at: ['roles', 'viewer', 'hidden_fields'], remove: true },
      { at: ['roles', 'viewer', 'visible_fields'], set: { job: ['checks.result'] } },
    )
    const made = accepted(copy('clerk'), manager('chief', 'viewer'), from)
    const gained = lines(made.comparison.diffs[0]?.gained ?? [])
    expect(gained).toContain('field job read checks.result')
    expect(gained).not.toContain('field job read checks.reason')
    expect(gained).not.toContain('later_fields job read checks')
  })

  it('is as narrow as the role it is made from', () => {
    const made = accepted(copy('lab'), CHIEF)
    expect(role(made)).toMatchObject({ party_scope: 'own', party_kind: 'third_party' })
    const [diff] = made.comparison.diffs
    expect(lines(diff?.gained ?? [])).not.toContain('field job read done')
  })
})

// What a role gains and loses, by the result (decision 0014 §12): every kind of right by itself, and what follows from it.
import type { JsonObject } from '@qualitek/definition'
import { describe, expect, it } from 'vitest'
import { accessDiff } from '../../src/index.ts'
import type { RoleDiff } from '../../src/index.ts'
import { change as edit } from '../support.ts'
import { lines, ROLES_DEFINITION, roleOf } from './support.ts'

type At = readonly (string | number)[]

function changed(key: string, set: unknown, from = ROLES_DEFINITION): RoleDiff {
  const after = edit(from, { at: ['roles', 'clerk', ...key.split('/')], set })
  const [diff, ...others] = accessDiff(from, after)
  expect(others).toEqual([])
  if (diff === undefined) throw new Error('no difference')
  expect(diff).toMatchObject({ role: 'clerk', change: 'changed' })
  // the other way round the same rights change sides
  const [back] = accessDiff(after, from)
  expect(lines(back?.lost ?? [])).toEqual(lines(diff.gained))
  expect(lines(back?.gained ?? [])).toEqual(lines(diff.lost))
  return diff
}
const gained = (key: string, set: unknown): string[] => {
  const diff = changed(key, set)
  expect(diff.lost).toEqual([])
  return lines(diff.gained)
}
const lost = (key: string, set: unknown): string[] => {
  const diff = changed(key, set)
  expect(diff.gained).toEqual([])
  return lines(diff.lost)
}
const recordOf = (type: string): string[] =>
  (roleOf(ROLES_DEFINITION, 'clerk')['records'] as Record<string, string[]>)[type] ?? []

describe('accessDiff', () => {
  it('is empty between equal definitions, and for a label', () => {
    expect(accessDiff(ROLES_DEFINITION, structuredClone(ROLES_DEFINITION))).toEqual([])
    const label: { at: At; set: unknown } = { at: ['roles', 'clerk', 'label', 'en'], set: 'Other' }
    expect(accessDiff(ROLES_DEFINITION, edit(ROLES_DEFINITION, label))).toEqual([])
  })

  it('tells the power over the project', () => {
    expect(gained('ai_spend', true)).toEqual(['ai_spend'])
    expect(gained('manage_users', true)).toEqual(['manage_users'])
    expect(gained('definition', 'view')).toEqual(['definition view'])
    expect(gained('definition', 'edit')).toEqual(['definition edit', 'definition view'])
  })

  it('tells an action with the fields it reaches', () => {
    expect(gained('records/job', [...recordOf('job'), 'assign'])).toEqual([
      'record job assign false',
      'record job assign true',
    ])
    expect(gained('records/job', [...recordOf('job'), 'delete'])).toContain(
      'record job delete true',
    )
    const imports = gained('records/job', [...recordOf('job'), 'import'])
    expect(imports).toContain('field job import fee')
    // written by the engine, or by nobody
    expect(imports).not.toContain('field job import double_cost')
    expect(imports).not.toContain('field job import frozen')
    const exports = gained('records/person', ['read', 'export'])
    expect(exports).toContain('field person export job_count')
  })

  it('tells a new record type', () => {
    const rights = gained('records/sheet', ['read'])
    expect(rights).toContain('record sheet read true')
    expect(rights).toContain('field sheet read scan')
    expect(rights).toContain('later_fields sheet read null')
    expect(rights).toContain('later_fields sheet read jobs')
    expect(rights.filter((right) => right.includes(' update '))).toEqual([])
  })

  it('tells a module with what it opens, its fields on other types too', () => {
    const rights = lost('modules', ['jobs', 'papers'])
    expect(rights).toContain('module site')
    expect(rights).toContain('record spot read true')
    // it is still written down: the key of a linked record
    expect(rights).not.toContain('record spot read false')
    expect(rights).toContain('field job update site_code')
    expect(rights).not.toContain('field job read site_code')
  })

  it('tells the action of a type whose module the role does not have', () => {
    const from = edit(ROLES_DEFINITION, {
      at: ['roles', 'clerk', 'modules'],
      set: ['jobs', 'papers'],
    })
    const diff = changed('records/spot', ['read', 'create', 'update'], from)
    expect(lines(diff.gained)).toEqual(['record spot update false'])
  })

  it('tells what is hidden with a field: parts, and what is worked out from it', () => {
    const rights = lost('hidden_fields', { job: ['cost', 'crew'] })
    const paths = rights.filter((right) => right.startsWith('field job read '))
    expect(paths).toEqual(
      ['cost', 'cost_note', 'crew', 'crew.hours', 'crew.remark', 'double_cost'].map(
        (path) => `field job read ${path}`,
      ),
    )
    // on another type
    expect(rights).toContain('field person read cost_sum')
    expect(rights).toContain('field job export cost')
    expect(rights).toContain('field job create cost')
    expect(rights).toContain('later_fields job read crew')
    expect(rights).toContain('later_fields job update crew')
    expect(rights).not.toContain('later_fields job read null')
  })

  it('tells what is read only', () => {
    expect(lost('readonly_fields', { job: ['fee', 'readings.point'] })).toEqual([
      'field job create fee',
      'field job create readings',
      'field job create readings.point',
      'field job update fee',
      'field job update readings',
      'field job update readings.point',
    ])
  })

  it('tells that fields added later will be hidden', () => {
    const all = Object.keys(
      (ROLES_DEFINITION['record_types'] as Record<string, JsonObject>)['person']?.['fields'] ?? {},
    )
    const engine = ['created_at', 'created_by', 'updated_at', 'updated_by']
    const rights = lost('visible_fields', { person: [...all, ...engine] })
    expect(rights).toEqual(['later_fields person read null'])
  })

  // what is there today is the same both times; the difference is a part nobody has added yet
  const PARTS = {
    checks: ['checks.result', 'checks.reason', 'checks.sheet_no', 'checks.by'],
    readings: ['readings.point', 'readings.value'],
  }
  it.each<[string, keyof typeof PARTS, string[]]>([
    ['hidden_fields', 'checks', ['create', 'export', 'read', 'update']],
    ['readonly_fields', 'checks', ['create', 'update']],
    ['readonly_fields', 'readings', ['create', 'update']],
  ])('tells a container apart from all its parts: %s %s', (list, container, actions) => {
    const from = edit(ROLES_DEFINITION, {
      at: ['roles', 'clerk', list],
      set: { job: [container] },
    })
    const diff = changed(`${list}/job`, PARTS[container], from)
    expect(diff.lost).toEqual([])
    expect(lines(diff.gained)).toEqual(actions.map((a) => `later_fields job ${a} ${container}`))
  })

  it('tells nothing of a container whose list of writers the role is not in', () => {
    const from = edit(
      ROLES_DEFINITION,
      { at: ['record_types', 'job', 'fields', 'readings', 'editable_by'], set: ['boss'] },
      { at: ['roles', 'clerk', 'readonly_fields'], set: { job: ['readings'] } },
    )
    const after = edit(from, { at: ['roles', 'clerk', 'readonly_fields'], remove: true })
    expect(accessDiff(from, after)).toEqual([])
  })

  it.each<[string, string, boolean]>([
    ['all', 'own', false],
    ['all', 'assigned', false],
    ['own', 'all', true],
    ['assigned', 'all', true],
    ['own', 'assigned', true],
    ['assigned', 'own', true],
  ])('tells the scope: from %s to %s', (before, after, wider) => {
    const from = edit(ROLES_DEFINITION, { at: ['roles', 'clerk', 'party_scope'], set: before })
    const diff = changed('party_scope', after, from)
    expect(diff).toMatchObject({ scope: { before, after }, wider, gained: [], lost: [] })
  })

  it('tells a role that is new or gone', () => {
    const without = edit(ROLES_DEFINITION, { at: ['roles', 'viewer'], remove: true })
    const [gone] = accessDiff(ROLES_DEFINITION, without)
    expect(gone).toMatchObject({ change: 'removed', wider: false, gained: [] })
    expect(gone?.scope).toEqual({ before: 'all', after: null })
    const [made] = accessDiff(without, ROLES_DEFINITION)
    expect(made).toMatchObject({ change: 'added', wider: true, lost: [] })
    expect(lines(made?.gained ?? [])).toEqual(lines(gone?.lost ?? []))
  })

  it('tells every role that changed, not only one', () => {
    const after = edit(
      ROLES_DEFINITION,
      { at: ['roles', 'clerk', 'ai_spend'], set: true },
      { at: ['roles', 'boss', 'ai_spend'], set: true },
    )
    expect(accessDiff(ROLES_DEFINITION, after).map(({ role }) => role)).toEqual(['boss', 'clerk'])
  })
})

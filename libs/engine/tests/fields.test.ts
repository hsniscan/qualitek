// What a role sees and writes of a record type (decision 0014 §5): the three lists, engine fields, editable_by, the
// field's own module, and hiding that spreads to what is worked out from a hidden field.
import { describe, expect, it } from 'vitest'
import type { FixtureOp } from '@qualitek/definition/testing'
import { compileAccess, effectiveAccess } from '../src/index.ts'
import { as, change, DEFINITION, person, role } from './support.ts'

const JOB = [
  ...['job_no', 'owner', 'note', 'cost', 'done', 'doc', 'origin', 'crew', 'crew.hours'],
  ...['crew.remark', 'readings', 'readings.point', 'readings.value', 'double_cost', 'cost_note'],
  ...['call_count', 'last_outcome', 'origin_owner', 'fee', 'frozen', 'job_seq', 'site_code'],
  ...['checks', 'checks.result', 'checks.reason', 'checks.sheet_no', 'checks.by'],
  ...['id', 'created_at', 'created_by', 'updated_at', 'updated_by', 'job_state'],
  ...['open_submitted_by', 'open_submitted_at', 'open_approved_by', 'open_approved_at'],
]
const CHECKS = JOB.filter((p) => p.startsWith('checks'))
const less = (...gone: string[]): string[] => JOB.filter((p) => !gone.includes(p)).sort()

const sees = (key: string, type = 'job'): string[] =>
  [...(as(key).record(type, 'read')?.permits[0]?.visible ?? [])].sort()

/** What a role made of `more` sees and writes of job. */
function made(more: object, ...ops: FixtureOp[]): { visible: string[]; writable: string[] } {
  const records = { job: ['read', 'update'], sheet: ['read'] }
  const d = change(DEFINITION, ...ops, { at: ['roles', 'made'], set: role({ records, ...more }) })
  const grant = effectiveAccess(compileAccess(d), person(['made'])).record('job', 'update')
  const permit = grant?.permits[0]
  return {
    visible: [...(permit?.visible ?? [])].sort(),
    writable: [...(permit?.writable ?? [])].sort(),
  }
}
function gone(more: object, ...ops: FixtureOp[]): string[] {
  const { visible } = made(more, ...ops)
  return JOB.filter((p) => !visible.includes(p))
}

describe('hidden_fields', () => {
  it('everything nobody hides is seen', () => {
    expect(sees('boss')).toEqual([...JOB].sort())
  })

  it('hides a field, an extra field and what is worked out from them', () => {
    // hidden: cost, crew.hours. double_cost = cost * 2; cost_note is shown when double_cost > 0
    expect(sees('sub')).toEqual(less('cost', 'crew.hours', 'double_cost', 'cost_note'))
  })

  it('takes a group, group.field, link.extra_field and table.column', () => {
    expect(gone({ hidden_fields: { job: ['checks'] } })).toEqual(CHECKS)
    expect(gone({ hidden_fields: { job: ['checks.result'] } })).toEqual([
      'checks.result',
      'checks.reason', // shown when result is bad
    ])
    expect(gone({ hidden_fields: { job: ['crew'] } })).toEqual([
      'crew',
      'crew.hours',
      'crew.remark',
    ])
    expect(gone({ hidden_fields: { job: ['readings.value'] } })).toEqual(['readings.value'])
  })

  it('drops a group with nothing left to show', () => {
    const paths = ['checks.result', 'checks.sheet_no', 'checks.by']
    expect(gone({ hidden_fields: { job: paths } })).toEqual(CHECKS)
  })
})

describe('visible_fields', () => {
  it('shows the key, the party field and the list; engine fields only when listed', () => {
    expect(sees('lab')).toEqual(
      [
        ...['id', 'job_no', 'owner', 'note', 'checks', 'checks.result', 'crew', 'crew.remark'],
        ...['readings', 'readings.value'],
      ].sort(),
    )
    expect(sees('lab', 'spot')).toEqual(
      ['id', 'spot_no', 'owner', 'person', 'created_at', 'spot_state', 'spot_holder'].sort(),
    )
  })

  it('hides a field added later', () => {
    const add = { at: ['record_types', 'job', 'fields', 'new_one'], set: { type: 'text' } }
    const compiled = compileAccess(change(DEFINITION, add))
    const at = (key: string): boolean | undefined => {
      const grant = effectiveAccess(compiled, person([key])).record('job', 'read')
      return grant?.permits[0]?.visible.has('new_one')
    }
    expect([at('sub'), at('lab')]).toEqual([true, false])
  })

  it('an empty list shows only the fixed fields; a field also in hidden_fields stays hidden', () => {
    expect(made({ visible_fields: { job: [] } }).visible).toEqual(['id', 'job_no', 'owner'])
    const both = { visible_fields: { job: ['note', 'done'] }, hidden_fields: { job: ['note'] } }
    expect(made(both).visible).toEqual(['done', 'id', 'job_no', 'owner'])
  })

  it('a listed field worked out from an unlisted one stays hidden', () => {
    const { visible } = made({ visible_fields: { job: ['double_cost', 'done'] } })
    expect(visible).toEqual(['done', 'id', 'job_no', 'owner'])
  })
})

describe('hiding spreads', () => {
  it('through a metric and a count of another type', () => {
    const lost = (hidden: string): string[] => {
      const set = role({ records: { person: ['read'] }, hidden_fields: { job: [hidden] } })
      const compiled = compileAccess(change(DEFINITION, { at: ['roles', 'made'], set }))
      const grant = effectiveAccess(compiled, person(['made'])).record('person', 'read')
      return ['job_count', 'cost_sum', 'done_rate', 'level', 'last_doc'].filter(
        (f) => grant?.permits[0]?.visible.has(f) !== true,
      )
    }
    expect(lost('done')).toEqual(['done_rate', 'level'])
    expect(lost('note')).toEqual(['done_rate', 'level'])
    expect(lost('cost')).toEqual(['cost_sum', 'done_rate', 'level'])
    expect(lost('doc')).toEqual(['last_doc'])
    // a count reads only the link it counts
    expect(lost('crew')).toEqual(['job_count', 'cost_sum', 'done_rate', 'level', 'last_doc'])
    expect(lost('frozen')).toEqual([])
  })

  it('from the extra field of a link in another type', () => {
    expect(gone({ hidden_fields: { sheet: ['jobs.outcome'] } })).toEqual(['last_outcome'])
    expect(gone({ hidden_fields: { sheet: ['kind'] } })).toEqual(['checks.sheet_no'])
  })

  it('from a hidden condition to the extra fields of the link it hides', () => {
    const when = {
      at: ['record_types', 'job', 'fields', 'crew', 'visible_when'],
      set: { field: 'done', is: true },
    }
    expect(gone({ hidden_fields: { job: ['done'] } }, when)).toEqual([
      'done',
      'crew',
      'crew.hours',
      'crew.remark',
    ])
  })

  it('from the state of a workflow to who submitted and approved its steps, and when', () => {
    const steps = ['open_submitted_by', 'open_submitted_at', 'open_approved_by', 'open_approved_at']
    expect(gone({ hidden_fields: { job: ['job_state'] } })).toEqual(['job_state', ...steps])
    // one of them hidden says nothing about the others
    expect(gone({ hidden_fields: { job: ['open_approved_by'] } })).toEqual(['open_approved_by'])
    // a list of what is seen follows the same rule
    const listed = (...job: string[]): string[] => made({ visible_fields: { job } }).visible
    expect(listed('open_approved_at')).toEqual(['id', 'job_no', 'owner'])
    expect(listed('open_approved_at', 'job_state')).toEqual(
      ['id', 'job_no', 'owner', 'job_state', 'open_approved_at'].sort(),
    )
    // and what is worked out from a step goes with it, here and in another type
    const when = { at: ['record_types', 'job', 'fields', 'done', 'visible_when'] }
    const read = { ...when, set: { field: 'open_approved_by', is_not: null } }
    expect(gone({ hidden_fields: { job: ['job_state'] } }, read)).toContain('done')
    const last = { type: 'rollup', from: 'jobs', aggregate: 'latest', field: 'open_approved_at' }
    const set = role({ records: { sheet: ['read'] }, hidden_fields: { job: ['job_state'] } })
    const compiled = compileAccess(
      change(
        DEFINITION,
        { at: ['record_types', 'sheet', 'fields', 'last_open'], set: last },
        { at: ['roles', 'made'], set },
      ),
    )
    const sheet = effectiveAccess(compiled, person(['made'])).record('sheet', 'read')
    expect(sheet?.permits[0]?.visible.has('last_open')).toBe(false)
  })

  it('from the state of a record to who holds it now', () => {
    const shown = { at: ['record_types', 'call', 'fields', 'reply'] }
    const reply = { type: 'text', visible_when: { field: 'call_holder', is: 'k1' } }
    const seen = (lists: object): string[] => {
      const set = role({ records: { call: ['read'] }, ...lists })
      const d = change(DEFINITION, { ...shown, set: reply }, { at: ['roles', 'made'], set })
      const read = effectiveAccess(compileAccess(d), person(['made'])).record('call', 'read')
      const asked = ['call_state', 'call_holder', 'reply']
      return asked.filter((path) => read?.permits[0]?.visible.has(path))
    }
    expect(seen({})).toEqual(['call_state', 'call_holder', 'reply'])
    expect(seen({ hidden_fields: { call: ['call_state'] } })).toEqual([])
    expect(seen({ hidden_fields: { call: ['call_holder'] } })).toEqual(['call_state'])
    expect(seen({ visible_fields: { call: ['call_holder', 'reply'] } })).toEqual([])
    expect(seen({ visible_fields: { call: ['call_state', 'call_holder'] } })).toEqual([
      'call_state',
      'call_holder',
    ])
  })

  it('a dependency that cannot be followed hides, once the role hides anything', () => {
    const lost = { at: ['record_types', 'job', 'fields', 'call_count', 'from'], set: 'call.ghost' }
    expect(gone({}, lost)).toEqual([])
    expect(gone({ hidden_fields: { job: [] } }, lost)).toEqual([])
    expect(gone({ hidden_fields: { sheet: ['scan'] } }, lost)).toEqual(['call_count'])
    expect(gone({ visible_fields: { sheet: ['scan'] } }, lost)).toContain('call_count')
    expect(compileAccess(change(DEFINITION, lost)).problems).toEqual([
      { kind: 'dependency_unresolved', type: 'job', path: 'call_count' },
    ])
    expect(compileAccess(DEFINITION).problems).toEqual([])
  })
})

describe('what a role writes', () => {
  const PLAIN = [
    ...['job_no', 'owner', 'note', 'cost', 'done', 'doc', 'origin', 'crew', 'crew.hours'],
    ...['crew.remark', 'readings', 'readings.point', 'readings.value', 'cost_note', 'site_code'],
    ...['checks.result', 'checks.reason', 'checks.by'],
  ].sort()

  it('never writes derived, numbered or engine fields, nor a field of other roles or of nobody', () => {
    expect(made({}).writable).toEqual(PLAIN)
  })

  it('writes a field with editable_by only as one of its roles', () => {
    const boss = as('boss').record('job', 'update')?.permits[0]?.writable
    expect([boss?.has('fee'), boss?.has('frozen')]).toEqual([true, false])
    for (const set of ['made', null, { made: true }]) {
      const odd = { at: ['record_types', 'job', 'fields', 'note', 'editable_by'], set }
      expect(made({}, odd).writable).not.toContain('note')
    }
  })

  it('leaves out what is read-only or not seen', () => {
    // read-only: note, checks.result, readings; hidden: cost, crew.hours and what follows from cost
    const gone = ['note', 'checks.result', 'readings', 'readings.point', 'readings.value']
      .concat('cost', 'crew.hours')
      .concat('cost_note')
    const sub = as('sub').record('job', 'update')?.permits[0]?.writable ?? []
    expect([...sub].sort()).toEqual(PLAIN.filter((p) => !gone.includes(p)))
  })

  it('a table or group is written whole only when every part of it is', () => {
    const { writable } = made({ readonly_fields: { job: ['readings.value', 'crew.remark'] } })
    expect(writable).toContain('readings.point')
    expect(writable).not.toContain('readings')
    expect(writable).toContain('crew') // a link can be added without its extra field
    expect(writable).not.toContain('crew.remark')
    expect(writable).not.toContain('checks') // one part is a rollup
    const plain = { at: ['record_types', 'job', 'field_groups', 'checks', 'fields', 'sheet_no'] }
    expect(made({}, { ...plain, remove: true }).writable).toContain('checks')
  })

  it('a read-only or restricted container keeps its parts', () => {
    const { writable } = made({ readonly_fields: { job: ['crew', 'checks'] } })
    expect(writable.filter((p) => /^(crew|checks)/u.test(p))).toEqual([])
    const only = { at: ['record_types', 'job', 'fields', 'crew', 'editable_by'], set: ['boss'] }
    expect(made({}, only).writable.filter((p) => p.startsWith('crew'))).toEqual([])
  })

  it("needs the field's own module, not only the module of the record type", () => {
    const { visible, writable } = made({ modules: ['jobs', 'papers'] })
    expect(visible).toContain('site_code')
    expect(writable).toEqual(PLAIN.filter((p) => p !== 'site_code'))
  })
})

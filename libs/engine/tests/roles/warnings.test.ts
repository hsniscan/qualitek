// What a person is told and not refused (decision 0014 §5, §13): fields that open, records that cannot be opened, lists
// that cannot be left; and the field in the place of a refusal of the validator.
import type { JsonObject } from '@qualitek/definition'
import type { FixtureOp } from '@qualitek/definition/testing'
import { describe, expect, it } from 'vitest'
import { planRoleRevert, roleWarnings } from '../../src/index.ts'
import type { FieldsByType, RoleChange } from '../../src/index.ts'
import { change as edit, readRealDefinition } from '../support.ts'
import {
  accepted,
  grants,
  grantsOf,
  names,
  NEW,
  OWNER,
  plan,
  refusal,
  roleOf,
  ROLES_DEFINITION,
} from './support.ts'

const REAL = readRealDefinition()
/** The packages hide no field from a role that sees every record: here the nationality of a welder is. */
const CLOSED = ['client_qc', 'read_only', 'subcon_quality'].reduce(
  (from: JsonObject, id) =>
    edit(from, { at: ['roles', id, 'hidden_fields'], set: { welder: ['nationality'] } }),
  REAL,
)
const change = (role: string, more: object, from: JsonObject): RoleChange => ({
  kind: 'grants',
  role,
  grants: grantsOf(role, more, from),
})

describe('fields that open', () => {
  // hidden from a role that sees every record: cost and crew.hours (chief), note (viewer)
  const opens = (asked: RoleChange, from = ROLES_DEFINITION): FieldsByType =>
    accepted(asked, OWNER, from).effect.opens_hidden
  const withRole = (id: string, more: object): JsonObject =>
    edit(ROLES_DEFINITION, {
      at: ['roles', id],
      set: { ...roleOf(ROLES_DEFINITION, id), ...more },
    })

  it('with a record type the role did not read', () => {
    const { modules, records } = roleOf(CLOSED, 'client_commissioning')
    const more = {
      modules: [...(modules as string[]), 'welding_resources'],
      records: { ...(records as object), welder: ['read'] },
    }
    expect(opens(change('client_commissioning', more, CLOSED), CLOSED)).toEqual({
      welder: ['nationality'],
    })
    const hidden = { ...more, hidden_fields: { welder: ['nationality'] } }
    expect(opens(change('client_commissioning', hidden, CLOSED), CLOSED)).toEqual({})
  })

  it('with the module alone', () => {
    expect(opens(grants('linker', { modules: ['papers', 'jobs'] }))).toEqual({
      job: ['cost', 'crew.hours', 'note'],
    })
  })

  it('when a list of the role is shortened, whether it reads the type or not', () => {
    const hidden = { hidden_fields: { job: ['note', 'done'] } }
    const reads = withRole('helper', {
      hidden_fields: { job: ['note', 'done', 'cost', 'crew.hours'] },
    })
    expect(opens(change('helper', hidden, reads), reads)).toEqual({ job: ['cost', 'crew.hours'] })
    const shut = withRole('linker', { hidden_fields: { job: ['note', 'done', 'cost'] } })
    expect(accepted(change('linker', hidden, shut), OWNER, shut).effect).toMatchObject({
      gained: [],
      opens_hidden: { job: ['cost'] },
    })
    // and nothing when it only stops saying what is hidden another way
    const named = withRole('linker', {
      hidden_fields: { job: ['cost'] },
      visible_fields: { job: ['note'] },
    })
    expect(opens(change('linker', { hidden_fields: undefined }, named), named)).toEqual({})
  })

  it('not when the role saw them before, nor when it goes', () => {
    expect(opens(grants('clerk', { ai_spend: true }))).toEqual({})
    const more = { records: { job: ['read', 'update', 'create'] } }
    expect(opens(grants('helper', more))).toEqual({})
    expect(opens({ kind: 'remove', role: 'helper' })).toEqual({})
  })

  it('in a new role, when they are asked for or come with the copy', () => {
    expect(
      opens({
        kind: 'create',
        label: names('n'),
        party_kind: 'any',
        grants: grantsOf('helper'),
        open_fields: { job: ['cost'] },
      }),
    ).toEqual({ job: ['cost'] })
    expect(opens({ kind: 'copy', from: 'viewer', label: names('n') })).toEqual({
      job: ['cost', 'crew.hours'],
    })
  })

  it('to the only role that hid them, by its own change', () => {
    expect(opens(grants('viewer', { hidden_fields: undefined }))).toEqual({ job: ['note'] })
  })

  it('on more records, when the scope grows: everything of them the role sees', () => {
    const narrow = (party_scope: string): JsonObject =>
      withRole('helper', { party_scope, hidden_fields: { job: ['cost'] } })
    const scope = (before: string, after: string): FieldsByType =>
      opens(change('helper', { party_scope: after }, narrow(before)), narrow(before))
    const seen = { job: ['crew.hours', 'note'] }
    expect(scope('own', 'all')).toEqual(seen)
    expect(scope('assigned', 'all')).toEqual(seen)
    // each of the two reaches records the other does not
    expect(scope('own', 'assigned')).toEqual(seen)
    expect(scope('all', 'own')).toEqual({})
    // the nationality of a welder: of every company, where it was of its own; hidden it stays hidden
    const all = (from: JsonObject): FieldsByType =>
      opens(change('subcon_quality', { party_scope: 'all' }, from), from)
    const shown = edit(CLOSED, { at: ['roles', 'subcon_quality', 'hidden_fields'], remove: true })
    expect(all(shown)).toEqual({ welder: ['nationality'] })
    expect(all(CLOSED)).toEqual({})
  })

  it('by part when the role saw the rest of the container', () => {
    const from = edit(
      ROLES_DEFINITION,
      { at: ['roles', 'viewer', 'hidden_fields'], set: { job: ['checks'] } },
      { at: ['roles', 'helper', 'hidden_fields'], set: { job: ['checks.result', 'checks.by'] } },
    )
    const asked = change('helper', { hidden_fields: { job: ['checks.result'] } }, from)
    expect(opens(asked, from)).toEqual({ job: ['checks.by'] })
  })

  it('by container, or by part when not all of it opens', () => {
    const containers = { job: ['checks', 'crew', 'readings'] }
    const from = edit(
      ROLES_DEFINITION,
      { at: ['roles', 'viewer', 'hidden_fields'], set: containers },
      { at: ['roles', 'chief', 'hidden_fields'], set: {} },
      { at: ['roles', 'helper', 'hidden_fields'], set: containers },
    )
    const to = (job: string[]): FieldsByType =>
      opens(change('helper', { hidden_fields: { job } }, from), from)
    expect(to([])).toEqual({ job: ['checks', 'crew', 'readings'] })
    expect(to(['checks.by', 'crew.hours', 'readings'])).toEqual({
      job: ['checks.result', 'checks.reason', 'checks.sheet_no', 'crew', 'crew.remark'],
    })
    expect(to(['checks', 'crew.hours', 'crew.remark', 'readings'])).toEqual({ job: ['crew'] })
  })
})

describe('a role that cannot open records', () => {
  // the welds of an NDT report must be there, each with its result: every role that opens reports writes both
  it('is none of the packages', () => {
    const some = Object.entries(roleWarnings(REAL)).filter(
      ([, { cannot_open }]) => Object.keys(cannot_open).length > 0,
    )
    expect(some.map(([role, { cannot_open }]) => [role, cannot_open])).toEqual([])
  })

  const of = (...ops: FixtureOp[]): FieldsByType =>
    roleWarnings(edit(ROLES_DEFINITION, ...ops))['clerk']?.cannot_open ?? {}
  const job = (...at: string[]): string[] => ['record_types', 'job', ...at]
  const required = (...at: string[]): FixtureOp => ({ at: job(...at, 'required'), set: true })
  const writers = (...at: string[]): FixtureOp => ({
    at: job(...at, 'editable_by'),
    set: ['boss'],
  })

  it('for want of a field somebody else writes, a part of a group too', () => {
    expect(of()).toEqual({})
    expect(of(required('fields', 'fee'))).toEqual({})
    expect(of(writers('fields', 'fee'))).toEqual({})
    expect(of(required('fields', 'fee'), writers('fields', 'fee'))).toEqual({ job: ['fee'] })
    const inGroup = ['field_groups', 'checks', 'fields', 'reason']
    expect(of(required(...inGroup), writers(...inGroup))).toEqual({ job: ['checks.reason'] })
  })

  it('for want of a part of a link that must be there', () => {
    const part = writers('fields', 'crew', 'through', 'remark')
    expect(of(part)).toEqual({})
    expect(of(part, required('fields', 'crew'))).toEqual({ job: ['crew.remark'] })
    // a part that may stay empty keeps nobody
    const hours = writers('fields', 'crew', 'through', 'hours')
    expect(of(hours, required('fields', 'crew'))).toEqual({})
    // the container by itself when the role does not write that either
    const crew = writers('fields', 'crew')
    expect(of(part, crew, required('fields', 'crew'))).toEqual({ job: ['crew'] })
    const point = writers('fields', 'readings', 'columns', 'point')
    expect(of(point, required('fields', 'readings'))).toEqual({ job: ['readings'] })
  })

  it('not for want of a part of a row, or of a type it may not open', () => {
    expect(of(writers('fields', 'readings', 'columns', 'point'))).toEqual({})
    const may = { at: ['roles', 'clerk', 'records', 'job'], set: ['read', 'update'] }
    expect(of(required('fields', 'fee'), writers('fields', 'fee'), may)).toEqual({})
  })

  it('and the owner of a record is filled in for a role that opens only its own', () => {
    const own = { at: ['roles', 'clerk', 'party_scope'], set: 'own' }
    expect(of(writers('fields', 'owner'))).toEqual({ job: ['owner'] })
    expect(of(writers('fields', 'owner'), own)).toEqual({})
    // one that opens records for others too names the owner itself
    const assigned = { at: ['roles', 'clerk', 'party_scope'], set: 'assigned' }
    expect(of(writers('fields', 'owner'), assigned)).toEqual({ job: ['owner'] })
  })

  it('is told with the change', () => {
    const from = edit(ROLES_DEFINITION, required('fields', 'fee'))
    const asked = change('helper', { records: { job: ['read', 'create', 'update'] } }, from)
    expect(accepted(asked, OWNER, from).effect.cannot_open).toEqual({ job: ['fee'] })
    const gone = accepted({ kind: 'remove', role: 'helper' }, OWNER, from)
    expect(gone.effect.cannot_open).toEqual({})
  })
})

describe('a list a role cannot leave', () => {
  it.each([
    ['of the packages', REAL],
    ['made up', ROLES_DEFINITION],
  ])('is known beforehand, with the reason, and is what the refusal says: %s', (_name, from) => {
    const held = Object.entries(roleWarnings(from)).filter(([, w]) => w.held.length > 0)
    expect(held.length).toBeGreaterThan(3)
    for (const [role, warning] of held)
      expect(refusal('role_has_duty', { kind: 'remove', role }, OWNER, from).places).toEqual(
        warning.held,
      )
  })

  it('is an inspection point, or one where the role is alone', () => {
    const { checker, helper, boss } = roleWarnings(ROLES_DEFINITION)
    expect(checker?.held).toEqual(
      [
        '/workflows/job_flow/steps/close/points',
        '/workflows/inspection_plans/0/steps/open/points',
      ].map((at) => ({ kind: 'point', at, reason: 'inspection_point' })),
    )
    expect(helper?.held).toEqual([])
    expect(new Set(boss?.held.map(({ reason }) => reason))).toEqual(new Set(['last_role']))
  })

  it('is told when the role goes where nobody was', () => {
    const at = '/record_types/job/fields/frozen/editable_by'
    const lists = {
      job: ['fee', 'crew.hours', 'readings.point', 'checks.reason', 'frozen'],
      doc: ['title'],
    }
    const made = accepted(grants('clerk', {}, lists))
    expect(made.effect.filled).toEqual([{ kind: 'edit', at }])
    expect(roleWarnings(made.definition)['clerk']?.held).toContainEqual({
      kind: 'edit',
      at,
      reason: 'last_role',
    })
    expect(accepted(grants('clerk', { ai_spend: true })).effect.filled).toEqual([])
  })

  it('is not one of who is told: a role goes in and out of it', () => {
    const at = '/rules/late_job/do/0/notify/to'
    const gone = accepted({ kind: 'remove', role: 'helper' })
    expect(gone.effect.emptied).toEqual([{ kind: 'notify', at }])
    const back = planRoleRevert(gone.definition, ROLES_DEFINITION, OWNER)
    expect(back).toMatchObject({ ok: true, role: 'helper', effect: { filled: [] } })
  })
})

describe('the last role that manages the others', () => {
  const ONE = edit(ROLES_DEFINITION, { at: ['roles', 'root'], remove: true })
  const last = (from: JsonObject): string[] =>
    Object.entries(roleWarnings(from)).flatMap(([role, w]) => (w.no_admin_role ? [role] : []))

  it('is known beforehand', () => {
    expect(last(ROLES_DEFINITION)).toEqual([])
    expect(last(ONE)).toEqual(['chief'])
    expect(last(REAL)).toEqual(['project_manager'])
  })

  it.each([
    ['of the packages', REAL],
    ['made up', ONE],
  ])('so that nothing else keeps a role from being removed: %s', (_name, from) => {
    for (const [role, { held, no_admin_role }] of Object.entries(roleWarnings(from))) {
      const made = plan({ kind: 'remove', role }, OWNER, from)
      const told = held.length > 0 ? 'role_has_duty' : no_admin_role ? 'no_admin_role' : 'accepted'
      expect(made.ok ? 'accepted' : made.code, role).toBe(told)
    }
  })
})

describe('the place of a refusal of the validator', () => {
  const create = (more: object): RoleChange => ({
    kind: 'create',
    label: names('n'),
    party_kind: 'any',
    grants: grantsOf('helper', { records: { job: ['read', 'create'] } }),
    ...more,
  })
  const from = edit(
    ROLES_DEFINITION,
    { at: ['record_types', 'job', 'fields', 'cost', 'required'], set: true },
    { at: ['roles', 'chief', 'records', 'job'], set: ['read', 'update'] },
  )

  it('names the field that has to be opened', () => {
    expect(refusal('role_rejected', create({}), OWNER, from).problems).toEqual([
      { code: 'required_field_not_writable', where: `roles.${NEW}.hidden_fields.job.cost` },
    ])
    accepted(create({ open_fields: { job: ['cost'] } }), OWNER, from)
  })

  it.each<[string, object, string, string]>([
    ['the key', { hidden_fields: { job: ['job_no'] } }, 'key_or_party_field_hidden', 'job_no'],
    ['no field', { hidden_fields: { job: ['nothing'] } }, 'unknown_field', 'nothing'],
    [
      'what is worked out from a hidden one',
      { hidden_fields: { job: ['cost'] }, visible_fields: { job: ['double_cost'] } },
      'visible_field_depends_on_hidden',
      'double_cost',
    ],
  ])('names %s', (_name, more, code, field) => {
    const { problems } = refusal('role_rejected', grants('helper', more))
    const found = problems.find((problem) => problem.code === code)
    expect(found?.where.endsWith(`.job.${field}`)).toBe(true)
  })
})

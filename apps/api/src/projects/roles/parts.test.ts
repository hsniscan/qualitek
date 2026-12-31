// The parts of the role routes that need no database (decision 0014 §13, §15): the names on the way to
// a place, the boxes of the page, the word for what was shown, and that every way to fail has an
// answer the page has a text for.
import { setIn, type JsonObject } from '@qualitek/definition'
import { describe, expect, it } from 'vitest'
import { isServerErrorCode } from '../../../../web/src/api/contract.ts'
import { messages } from '../../../../web/src/messages.ts'
import {
  BUILT_IN_FIELDS,
  CHANGE_ACTIONS,
  createRolesClient,
} from '../../../../web/src/api/roles-client.ts'
import { createApiClient } from '../../../../web/src/api/api-client.ts'
import {
  PARTY_SCOPES,
  RECORD_ACTIONS,
  ROLE_LIST_KINDS,
} from '../../../../web/src/api/role-parts.ts'
import {
  RECORD_ACTIONS as ENGINE_ACTIONS,
  ROLE_LISTS,
  type Right,
  type RoleRefusal,
} from '@qualitek/engine'
import { DatabaseContractError } from '../../people/rows.ts'
import { ROLES_DEFINITION } from '../../test-support/role-projects.ts'
import { catalogOf, BUILT_IN } from './catalog.ts'
import { NOBODY, type Holders } from './holders.ts'
import { validateChange, validateRoleRevert } from './input.ts'
import { fieldNode, labelOf, labelsAt } from './labels.ts'
import { FAILURE_ANSWERS, OUTCOMES, readOutcome } from './outcomes.ts'
import { failureReply, MAX_PROBLEMS, refusalReply } from './replies.ts'
import { isSeen, seenOf, type Asked } from './seen.ts'

const ID = '0190a000-0000-7000-8000-0000000000b1'
const OTHER = '0190a000-0000-7000-8000-0000000000b2'

describe('the labels on the way to a place', () => {
  const DEFINITION: JsonObject = {
    record_types: {
      job: {
        label: { en: 'Job' },
        fields: {
          // A field may be called `label`: it is not the label of the fields.
          label: { type: 'text', label: { en: 'Tag' } },
          crew: { label: { en: 'Crew' }, through: { hours: { label: { en: 'Hours' } } } },
          table: { label: { en: 'Table' }, columns: { point: { label: { en: 'Point' } } } },
        },
        field_groups: {
          checks: { label: { en: 'Checks' }, fields: { by: { label: { en: 'By' } } } },
        },
      },
    },
    workflows: {
      flow: {
        label: { en: 'Flow' },
        steps: [{ id: 'open', label: { en: 'Opening' }, submit_roles: [] }, { submit_roles: [] }],
      },
    },
    roles: { clerk: { label: { en: 'Clerk' } } },
  }
  it.each<[string, string[]]>([
    ['/record_types/job/fields/label/editable_by', ['Job', 'Tag']],
    ['/record_types/job/fields/crew/through/hours/editable_by', ['Job', 'Crew', 'Hours']],
    ['/workflows/flow/steps/open/submit_roles', ['Flow', 'Opening']],
    ['/workflows/flow/steps/1/submit_roles', ['Flow']],
    ['workflows.flow.steps.open.approve_roles', ['Flow', 'Opening']],
    ['roles.clerk.records.job', ['Clerk', 'Job']],
    ['roles.clerk.hidden_fields.job.crew.hours', ['Clerk', 'Job', 'Hours']],
    ['roles.clerk.visible_fields.job.checks.by', ['Clerk', 'Job', 'By']],
    ['$.roles.clerk.label', ['Clerk']],
    ['roles.gone.modules', []],
    ['/workflows/gone/steps/open', []],
    ['', []],
  ])('%s', (at, expected) => {
    expect(labelsAt(DEFINITION, at).map((label) => label['en'])).toEqual(expected)
  })

  it('takes nothing for a label that is not text', () => {
    expect(labelOf({ label: { type: 'text' } })).toEqual({ type: 'text' })
    for (const label of [undefined, null, 'text', [], {}, { en: 1 }, { type: 'text', label: {} }]) {
      expect(labelOf({ label } as never)).toBeNull()
    }
    expect(fieldNode(DEFINITION, 'constructor', 'toString')).toBeUndefined()
  })
})

describe('the boxes of the page', () => {
  const actions = { job: ['read'] } as const
  const { modules, types, editableFields } = catalogOf(ROLES_DEFINITION, actions)

  it('are in the order of the modules, with what each field is', () => {
    expect(modules.map(({ id }) => id)).toEqual(['jobs', 'site', 'papers'])
    const order = types.map(({ module }) => modules.findIndex(({ id }) => id === module))
    expect(order).toEqual(order.toSorted((a, b) => a - b))
    const job = types.find(({ id }) => id === 'job')
    expect(job?.actions).toEqual(['read'])
    const of = (path: string): unknown =>
      job?.fields.flatMap((f) => [f, ...f.parts]).find((f) => f.path === path)
    expect(of('id')).toBeUndefined()
    expect(of('job_no')).toMatchObject({ alwaysSeen: true, writers: 'role', builtIn: null })
    expect(of('owner')).toMatchObject({ alwaysSeen: true })
    expect(of('note')).toMatchObject({ alwaysSeen: false, kind: 'value' })
    expect(of('double_cost')).toMatchObject({ writers: 'platform', builtIn: null })
    expect(of('frozen')).toMatchObject({ writers: 'listed' })
    expect(of('crew.hours')).toMatchObject({ writers: 'listed', parts: [] })
    expect(of('checks')).toMatchObject({ kind: 'group', writers: 'role' })
    expect(of('created_by')).toEqual({
      ...{ path: 'created_by', label: null, builtIn: 'created_by', kind: 'value' },
      ...{ to: null, writers: 'platform', alwaysSeen: false, parts: [] },
    })
    expect(of('doc')).toMatchObject({ kind: 'link', to: 'doc' })
    expect(of('crew')).toMatchObject({ kind: 'link', to: 'person' })
    for (const path of ['crew.hours', 'checks', 'readings', 'note']) {
      expect(of(path), path).toMatchObject({ to: null })
    }
    expect(of('job_state')).toMatchObject({ builtIn: 'state', label: { en: 'Job flow' } })
    expect(of('open_approved_at')).toMatchObject({ builtIn: 'approved_at', label: { en: 'Open' } })
    const call = types.find(({ id }) => id === 'call')?.fields
    expect(call?.find(({ path }) => path === 'call_holder')).toMatchObject({
      ...{ builtIn: 'holder', writers: 'platform', label: { en: 'call flow' } },
    })
    // Both party fields are seen by everybody who sees the record.
    expect(call?.filter((f) => f.alwaysSeen).map((f) => f.path)).toEqual([
      ...['call_no', 'sender', 'receiver'],
    ])
  })

  it('knows in which lists of writers a role is', () => {
    expect(editableFields.get('clerk')).toEqual({
      job: ['checks.reason', 'crew.hours', 'readings.point', 'fee'],
      doc: ['title'],
    })
    expect(editableFields.get('viewer')).toEqual({})
  })

  it('names the list of a field the platform writes too: left out, saving would empty it', () => {
    const list = ['record_types', 'job', 'fields', 'double_cost', 'editable_by']
    const { types, editableFields } = catalogOf(setIn(ROLES_DEFINITION, list, ['clerk']), actions)
    expect(editableFields.get('clerk')?.['job']).toContain('double_cost')
    // it is filled from a file, never by hand: it has no box
    const field = types.find(({ id }) => id === 'job')?.fields.find((f) => f.path === 'double_cost')
    expect(field).toMatchObject({ writers: 'platform' })
  })
})

describe('the word for what was shown', () => {
  const holders = (over: Partial<Holders>): Holders => ({ ...NOBODY, ...over })
  const one = { id: ID, active: true }
  const two = { id: OTHER, active: true }
  const ASKED: Asked = {
    baseId: ID,
    revertsId: null,
    intent: { change: { kind: 'remove', role: 'x', move_to: 'y' } },
  }
  const seen = (of: Holders, dropped: readonly Right[], asked: Asked = ASKED): string =>
    seenOf(of, dropped, asked)

  it('is the same for the same people in any order, and another one for any other', () => {
    const base = seen(holders({ members: [one, two], invitations: [ID, OTHER] }), [])
    expect(isSeen(base)).toBe(true)
    expect(seen(holders({ members: [two, one], invitations: [OTHER, ID] }), [])).toBe(base)
    // What only follows from them, or is told otherwise, is not in it.
    expect(
      seen(holders({ members: [one, two], invitations: [ID, OTHER], moved: 2, revoked: 2 }), []),
    ).toBe(base)
    const dropped: Right = { kind: 'module', module: 'x' }
    const others = [
      seen(holders({ members: [one, two], invitations: [ID] }), []),
      seen(holders({ members: [one], invitations: [ID, OTHER] }), []),
      seen(holders({ members: [one, { ...two, active: false }], invitations: [ID, OTHER] }), []),
      seen(holders({ members: [one, two], invitations: [ID, OTHER] }), [dropped]),
      seen(NOBODY, []),
      seen(holders({ invitations: [ID] }), []),
      seen(holders({ members: [one] }), []),
    ]
    expect(new Set([base, ...others]).size).toBe(others.length + 1)
  })

  it('is of what was asked for: the same people with another change are not the same', () => {
    const to = (change: object): Asked => ({ ...ASKED, intent: { change } as Asked['intent'] })
    const all = [
      seen(NOBODY, []),
      seen(NOBODY, [], to({ kind: 'remove', role: 'x', move_to: 'z' })),
      seen(NOBODY, [], to({ kind: 'remove', role: 'x' })),
      seen(NOBODY, [], to({ kind: 'rename', role: 'x', move_to: 'y' })),
      seen(NOBODY, [], { ...ASKED, baseId: OTHER }),
      seen(NOBODY, [], { ...ASKED, intent: {} }),
      seen(NOBODY, [], { ...ASKED, intent: {}, revertsId: ID }),
      seen(NOBODY, [], { ...ASKED, intent: {}, revertsId: OTHER }),
    ]
    expect(new Set(all).size).toBe(all.length)
    // The same change, its parts in another order.
    expect(seen(NOBODY, [], to({ move_to: 'y', role: 'x', kind: 'remove' }))).toBe(all[0])
  })
})

describe('a refusal', () => {
  const NEW = 'role_0123456789ab'
  const many = Array.from({ length: 3 * MAX_PROBLEMS }, (_, i) => i)
  const problemsOf = (refusal: RoleRefusal): readonly Record<string, unknown>[] =>
    refusalReply(refusal, ROLES_DEFINITION, NEW).details?.['problems'] as []

  it('names some of the problems, not one for every word of the request', () => {
    const wrong = many.map((i) => ({ at: `grants/modules/${String(i)}`, rule: 'type' }))
    expect(problemsOf({ code: 'invalid_change', problems: wrong })).toEqual(
      wrong.slice(0, MAX_PROBLEMS),
    )
    const rejected = many.map((i) => ({
      code: 'unknown_module',
      where: `roles.clerk.m${String(i)}`,
    }))
    const told = problemsOf({ code: 'role_rejected', problems: rejected })
    expect(told.map(({ where }) => where)).toEqual(
      rejected.slice(0, MAX_PROBLEMS).map(({ where }) => where),
    )
  })

  it('has a word for the new role instead of the id that was tried', () => {
    const where = [`roles.${NEW}.hidden_fields.job`, `$.roles.${NEW}.label`, 'roles.clerk.label']
    const problems = where.map((place) => ({ code: 'x', where: place }))
    const told = problemsOf({ code: 'role_rejected', problems })
    expect(told.map((one) => one['where'])).toEqual([
      ...['roles.<new>.hidden_fields.job', '$.roles.<new>.label', 'roles.clerk.label'],
    ])
    expect(told[0]?.['labels']).toEqual([{ tr: 'jobs record', en: 'jobs record' }])
    // Without a new role nothing is taken for one.
    const reply = refusalReply({ code: 'role_rejected', problems }, ROLES_DEFINITION)
    expect((reply.details?.['problems'] as typeof problems).map((one) => one.where)).toEqual(where)
  })
})

describe('the bodies', () => {
  const good = {
    id: ID.toUpperCase(),
    baseVersionId: OTHER,
    change: { kind: 'x' },
    confirmed: null,
  }
  it('are read by their ids; `confirmed` may be left out; the change is looked at later', () => {
    const value = { id: ID, baseVersionId: OTHER, change: { kind: 'x' }, confirmed: null }
    expect(validateChange(good)).toEqual({ ok: true, value })
    const { confirmed, change, ...bare } = good
    expect([confirmed, change]).toHaveLength(2)
    expect(validateChange(bare)).toEqual({ ok: true, value: { ...value, change: null } })
    expect(validateRoleRevert({ id: ID, patchId: OTHER })).toEqual({
      ok: true,
      value: { id: ID, patchId: OTHER, confirmed: null },
    })
  })
  it.each<[string, object]>([
    ['no id', { id: undefined }],
    ['no base', { baseVersionId: 'latest' }],
    ['true for what was shown', { confirmed: true }],
    ['a number for it', { confirmed: 3 }],
    ['too short', { confirmed: 'ab' }],
  ])('%s', (_name, over) => {
    const wrong = { ok: false, fields: [{ field: 'id', rule: 'invalid' }] }
    expect(validateChange({ ...good, ...over })).toEqual(wrong)
  })
})

describe('every way to fail', () => {
  const failures = Object.keys(FAILURE_ANSWERS) as (keyof typeof FAILURE_ANSWERS)[]

  it.each(failures)('%s has an answer the page reads and has a text for', async (failure) => {
    const { status, code } = FAILURE_ANSWERS[failure]
    expect(isServerErrorCode(code)).toBe(true)
    const [tr, en] = [messages.tr, messages.en].map((m) => m[`error_${code}` as keyof typeof m])
    expect(tr).toBeTruthy()
    expect(en).not.toBe(tr)
    const reply = failureReply(failure, { details: { role: null } })
    const fetchFn: typeof fetch = () =>
      Promise.resolve(
        Response.json(
          { success: false, data: null, error: { code, details: reply.details } },
          { status },
        ),
      )
    const page = createRolesClient(createApiClient({ fetchFn }))
    expect(await page.projectRoles(ID)).toMatchObject({ ok: false, error: { code } })
  })

  it('has the status of the design', () => {
    const byStatus = Map.groupBy(failures, (failure) => FAILURE_ANSWERS[failure].status)
    const sorted = [...byStatus].map(([status, all]) => [status, all.toSorted()] as const)
    expect(Object.fromEntries(sorted)).toEqual({
      400: ['invalid_change', 'party_mismatch', 'party_required', 'role_unknown'],
      401: ['not_authenticated'],
      403: ['forbidden', 'person_removed', 'role_escalation', 'role_not_allowed'],
      404: ['not_found'],
      409: [
        ...['conflict', 'definition_changed', 'definition_outdated', 'no_admin_role'],
        ...[
          'no_definition_editor',
          'not_latest',
          'project_archived',
          'role_has_duty',
          'role_in_use',
        ],
        ...['role_limit_reached', 'role_name_taken', 'state_changed'],
      ],
      422: ['role_rejected'],
      429: ['role_change_limit_reached'],
      500: ['invalid_patch', 'party_unknown', 'plan_mismatch', 'roles_orphaned'],
    })
    // Every other code is the name of the failure itself.
    for (const failure of failures) {
      const { status, code } = FAILURE_ANSWERS[failure]
      expect(code).toBe(status === 500 ? 'internal_error' : failure)
    }
  })

  it('a word a function is not known to say is a broken contract', () => {
    for (const fn of Object.keys(OUTCOMES) as (keyof typeof OUTCOMES)[]) {
      expect(() => readOutcome(fn, { outcome: 'something_new' })).toThrow(DatabaseContractError)
      expect(readOutcome(fn, { outcome: OUTCOMES[fn].success[0] })).toEqual({ ok: true })
      for (const outcome of OUTCOMES[fn].failure) {
        expect(readOutcome(fn, { outcome })).toEqual({ ok: false, outcome })
      }
    }
  })
})

describe('the lists both sides keep', () => {
  it('are the same', () => {
    expect(BUILT_IN).toEqual(BUILT_IN_FIELDS)
    expect(ENGINE_ACTIONS).toEqual(RECORD_ACTIONS)
    expect(PARTY_SCOPES).toEqual(['own', 'assigned', 'all'])
    expect([...new Set(ROLE_LISTS.map(({ kind }) => kind))].toSorted()).toEqual(
      ROLE_LIST_KINDS.toSorted(),
    )
    expect(CHANGE_ACTIONS).toEqual(['create', 'copy', 'rename', 'grants', 'remove', 'revert'])
  })
})

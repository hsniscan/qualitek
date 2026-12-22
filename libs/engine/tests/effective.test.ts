// compileAccess and effectiveAccess (decision 0014 §1, §2, §4, §6): which roles count, what each scope reaches, the
// account owner, and that no role takes away what another gives.
import { describe, expect, it } from 'vitest'
import { renderError, validateDefinition } from '@qualitek/definition'
import type { JsonObject } from '@qualitek/definition'
import type { FixtureOp } from '@qualitek/definition/testing'
import {
  askRecord,
  compileAccess,
  effectiveAccess,
  queryPath,
  RECORD_ACTIONS,
} from '../src/index.ts'
import type { Access, Grant, Permit, RecordAction, Way } from '../src/index.ts'
import { isSubset } from '../src/access/sets.ts'
import { as, change, DEFINITION, owner, person, role, THEM, US } from './support.ts'

const TYPES = Object.keys(DEFINITION['record_types'] as object)

function wayText(w: Way): string {
  if (w.kind === 'shared') return `shared by ${w.ownerKinds.join('/')}`
  if (w.kind !== 'via') return w.kind
  const link = w.link.map((s) => `${s.from}.${s.field}${s.reverse ? '<' : '>'}${s.to}`).join(' ')
  const whole = w.whole === undefined ? '' : ` whole ${w.whole.fields.join('/')}`
  return `via ${link} ${w.holder}${whole}`
}

/** One line per permit: the role and what it reaches. */
function reach(grant: Grant | null): string[] | null {
  if (grant === null) return null
  return grant.permits.map((p) => {
    const ways = p.reach === 'all' ? 'all' : p.reach.map(wayText).join(', ')
    return `${p.role ?? 'account owner'}: ${ways}`
  })
}

const actions = (access: Access, type: string): RecordAction[] =>
  RECORD_ACTIONS.filter((a) => access.record(type, a) !== null)

it('the test definition is valid, default deny included', () => {
  expect(validateDefinition(DEFINITION, { roleScopes: true }).map(renderError)).toEqual([])
})

describe('what a scope reaches', () => {
  it('all: every record, in every action the role has', () => {
    expect(reach(as('boss').record('job', 'read'))).toEqual(['boss: all'])
    expect(reach(as('boss').record('job', 'delete'))).toEqual(['boss: all'])
    expect(actions(as('boss'), 'call')).toEqual(['read', 'create', 'update'])
  })

  it('own: the two party fields, the paths open to it and shared owners', () => {
    expect(reach(as('sub').record('call', 'read'))).toEqual(['sub: owner, second'])
    expect(reach(as('lab').record('job', 'read'))).toEqual(['lab: owner, via job.jobs<call second'])
    expect(reach(as('sub').record('sheet', 'read'))).toEqual([
      'sub: owner, via sheet.jobs>job owner whole scan',
    ])
    expect(reach(as('sub').record('doc', 'read'))).toEqual([
      'sub: owner, shared by main_contractor',
    ])
  })

  it('paths and shared owners never write, but may be exported', () => {
    expect(reach(as('maker').record('job', 'update'))).toEqual(['maker: owner'])
    expect(reach(as('maker').record('call', 'update'))).toEqual(['maker: owner, second'])
    expect(reach(as('maker').record('doc', 'update'))).toEqual(['maker: owner'])
    expect(reach(as('maker').record('doc', 'export'))).toEqual([
      'maker: owner, shared by main_contractor',
    ])
    expect(reach(as('maker').record('card', 'read'))).toEqual([
      'maker: via card.person>person owner',
    ])
    expect(as('maker').record('card', 'update')).toBeNull()
  })

  it('assigned: owner, creator, assignment and its own paths; never the second party', () => {
    expect(reach(as('auditor').record('job', 'read'))).toEqual([
      'auditor: owner, creator, assigned',
    ])
    expect(reach(as('auditor').record('job', 'update'))).toEqual([
      'auditor: owner, creator, assigned',
    ])
    expect(reach(as('auditor').record('call', 'read'))).toEqual(['auditor: owner, creator'])
    expect(reach(as('auditor').record('call', 'update'))).toEqual(['auditor: owner, creator'])
    expect(reach(as('auditor').record('sheet', 'read'))).toEqual([
      'auditor: owner, creator, via sheet.jobs>job assigned whole scan',
    ])
    expect(reach(as('checker').record('doc', 'read'))).toEqual([
      'checker: owner, creator, via doc.doc<job assigned',
    ])
  })

  it('a path has the steps written and no more', () => {
    expect(reach(as('checker').record('proof', 'read'))).toEqual([
      'checker: creator, via proof.proofs<doc doc.doc<job assigned',
    ])
    expect(reach(as('checker').record('card', 'read'))).toBeNull()
    const d = change(DEFINITION, {
      at: ['roles', 'checker', 'records', 'card'],
      set: ['read'],
    })
    const access = effectiveAccess(compileAccess(d), person(['checker']))
    expect(reach(access.record('card', 'read'))).toEqual([
      'checker: creator, via card.person>person person.person<spot assigned',
    ])
  })

  it('assign: not through an assignment, so nobody passes assigned work on', () => {
    expect(reach(as('auditor').record('job', 'assign'))).toEqual(['auditor: owner, creator'])
    expect(reach(as('maker').record('job', 'assign'))).toEqual(['maker: owner'])
    expect(reach(as('boss').record('spot', 'assign'))).toEqual(['boss: all'])
  })

  it('shared and via follow the scopes written in them', () => {
    const party = ['record_types', 'doc', 'party_access']
    const d = change(DEFINITION, { at: [...party, 'shared', 'scopes'], set: ['assigned'] })
    const compiled = compileAccess(d)
    const doc = (key: string): string[] | null =>
      reach(effectiveAccess(compiled, person([key])).record('doc', 'read'))
    expect(doc('sub')).toEqual(['sub: owner'])
    expect(doc('checker')).toEqual([
      'checker: owner, creator, shared by main_contractor, via doc.doc<job assigned',
    ])
  })

  it('a path that names nothing opens nothing, also when only its whole is wrong', () => {
    const via = ['record_types', 'sheet', 'party_access', 'via', 0]
    const broken = [
      { at: [...via, 'link'], set: ['ghost'] },
      { at: [...via, 'link'], set: ['scan'] },
      { at: [...via, 'link'], set: ['call.jobs'] },
      { at: [...via, 'link'], set: [] },
      { at: [...via, 'party'], set: 'note' },
      { at: [...via, 'whole', 'link'], set: ['ghost'] },
      { at: [...via, 'whole', 'party'], set: 'note' },
      { at: [...via, 'whole', 'fields'], set: ['ghost'] },
    ]
    for (const op of broken) {
      const compiled = compileAccess(change(DEFINITION, op))
      const sheet = effectiveAccess(compiled, person(['sub'])).record('sheet', 'read')
      expect(reach(sheet), JSON.stringify(op)).toEqual(['sub: owner'])
      expect(compiled.problems, JSON.stringify(op)).toEqual([
        { kind: 'path_unresolved', type: 'sheet', path: 'party_access.via[0]' },
      ])
    }
  })
})

describe('a path is followed only as it is stored', () => {
  const party = ['record_types', 'sheet', 'party_access', 'via', 0]
  const opened = (type: string, ...ops: FixtureOp[]): unknown => {
    const compiled = compileAccess(change(DEFINITION, ...ops))
    const read = effectiveAccess(compiled, person(['sub'])).record(type, 'read')
    return [reach(read), compiled.problems]
  }

  it('not through a link that points to another type, also when the party field fits', () => {
    // a call has a sender, but its jobs are no sheets
    const via = { link: ['call.jobs'], party: 'sender', scopes: ['own'] }
    expect(opened('sheet', { at: party, set: via })).toEqual([
      ['sub: owner'],
      [{ kind: 'path_unresolved', type: 'sheet', path: 'party_access.via[0]' }],
    ])
  })

  it('not through a rollup whose value is a link', () => {
    const at = ['record_types', 'person', 'party_access']
    const via = [{ link: ['last_doc'], party: 'holder', scopes: ['own'] }]
    expect(opened('person', { at, set: { via } })).toEqual([
      ['sub: owner'],
      [{ kind: 'path_unresolved', type: 'person', path: 'party_access.via[0]' }],
    ])
  })
})

describe('the second party opens nothing to the assigned scope (§6)', () => {
  const via = ['record_types', 'job', 'party_access', 'via', 0]
  const problem = { kind: 'path_unresolved', type: 'job', path: 'party_access.via[0]' }

  it('a path through it is left out and reported; the own scope keeps it', () => {
    const compiled = compileAccess(
      change(DEFINITION, { at: [...via, 'scopes'], set: ['own', 'assigned'] }),
    )
    const of = (key: string): string[] | null =>
      reach(effectiveAccess(compiled, person([key])).record('job', 'read'))
    expect(of('checker')).toEqual(['checker: owner, creator, assigned'])
    expect(of('sub')).toEqual(['sub: owner, via job.jobs<call second'])
    expect(compiled.problems).toEqual([problem])
  })

  it('a path through the first party stays', () => {
    const set = { link: ['call.jobs'], party: 'sender', scopes: ['assigned'] }
    const compiled = compileAccess(change(DEFINITION, { at: via, set }))
    const read = effectiveAccess(compiled, person(['checker'])).record('job', 'read')
    expect(reach(read)).toEqual(['checker: owner, creator, assigned, via job.jobs<call owner'])
    expect(compiled.problems).toEqual([])
  })

  it('nor does it open what must be whole', () => {
    const whole = { fields: ['note'], link: ['call.jobs'], party: 'receiver' }
    const set = { link: ['call.jobs'], party: 'sender', scopes: ['assigned'], whole }
    const compiled = compileAccess(change(DEFINITION, { at: via, set }))
    const read = effectiveAccess(compiled, person(['checker'])).record('job', 'read')
    expect(reach(read)).toEqual(['checker: owner, creator, assigned'])
    expect(compiled.problems).toEqual([problem])
  })
})

describe('modules and actions', () => {
  it('needs the module, the action and read in the same role', () => {
    const roles = {
      door: role({ modules: ['jobs'] }),
      reader: role({ modules: ['papers'], records: { job: ['read', 'update'] } }),
      blind: role({ records: { job: ['update', 'export'] } }),
    }
    const ops = Object.entries(roles).map(([k, set]) => ({ at: ['roles', k], set }))
    const compiled = compileAccess(change(DEFINITION, ...ops))
    const access = effectiveAccess(compiled, person(['door', 'reader', 'blind']))
    expect(actions(access, 'job')).toEqual([])
    expect([...access.modules].sort()).toEqual(['jobs', 'papers', 'site'])
  })

  it('without the module a readable type is only the target of a link, by its key', () => {
    const access = as('linker')
    expect(access.record('job', 'read')).toBeNull()
    expect(access.reference('job')?.permits.map((p) => [...p.visible])).toEqual([['job_no']])
    expect(access.reference('person')).toBeNull()
  })

  it('in an export too, also with the export of the type; a hidden key is not given at all', () => {
    const lists = { modules: ['papers'], records: { job: ['read', 'export'] } }
    const compiled = compileAccess(
      change(
        DEFINITION,
        { at: ['roles', 'outside'], set: role(lists) },
        // no valid definition hides a key
        { at: ['roles', 'odd'], set: role({ ...lists, hidden_fields: { job: ['job_no'] } }) },
      ),
    )
    const key = (id: string): unknown =>
      effectiveAccess(compiled, person([id]))
        .reference('job', 'export')
        ?.permits.map((p) => [...p.visible])
    expect(key('outside')).toEqual([['job_no']])
    expect(key('odd')).toEqual([[]])
  })

  it('with the module the target of a link shows what the role sees of it', () => {
    const [linked, read] = [as('sub').reference('job'), as('sub').record('job', 'read')]
    expect(linked?.permits).toEqual(read?.permits)
  })

  it('a type nobody declared is null, also for names every object has', () => {
    for (const access of [as('boss'), owner])
      for (const type of ['ghost', 'constructor', '__proto__', 'step_event']) {
        expect(access.record(type, 'read')).toBeNull()
        expect(access.reference(type)).toBeNull()
      }
  })

  it('a type or module that does not exist gives nothing and is reported; the role works', () => {
    const compiled = compileAccess(
      change(
        DEFINITION,
        { at: ['roles', 'sub', 'records', 'ghost'], set: ['read'] },
        { at: ['roles', 'sub', 'modules'], set: ['jobs', 'attic'] },
      ),
    )
    expect(compiled.problems).toEqual([
      { kind: 'role_unknown_name', role: 'sub', path: 'modules.attic' },
      { kind: 'role_unknown_name', role: 'sub', path: 'records.ghost' },
    ])
    const access = effectiveAccess(compiled, person(['sub']))
    expect([...access.modules]).toEqual(['jobs'])
    expect(access.record('ghost', 'read')).toBeNull()
    expect(access.record('job', 'read')).not.toBeNull()
  })

  it('an import writes fields; an action that changes none does not', () => {
    const writes = (action: RecordAction): number | undefined =>
      as('boss').record('job', action)?.permits[0]?.writable.size
    expect(writes('import')).toBe(writes('update'))
    expect(writes('import')).toBeGreaterThan(5)
    for (const action of ['read', 'delete', 'export', 'assign'] as const)
      expect(writes(action), action).toBe(0)
  })

  it('answers "no such type" and "not allowed" apart', () => {
    expect(askRecord(as('sub'), 'ghost', 'update')).toEqual({ code: 'not_found' })
    expect(askRecord(as('sub'), 'proof', 'update')).toEqual({ code: 'not_found' })
    expect(askRecord(as('linker'), 'job', 'read')).toEqual({ code: 'not_found' })
    expect(askRecord(as('sub'), 'job', 'delete')).toEqual({ code: 'forbidden' })
    const access = as('sub')
    expect(askRecord(access, 'job', 'update')).toBe(access.record('job', 'update'))
  })
})

describe('roles that do not count', () => {
  const SUB = ['sub: owner, via job.jobs<call second']

  it('an unknown role gives nothing and is reported; the others work', () => {
    const access = as('ghost', 'constructor', 'sub')
    expect(access.ignoredRoles).toEqual([
      { role: 'constructor', reason: 'unknown' },
      { role: 'ghost', reason: 'unknown' },
    ])
    expect(reach(access.record('job', 'read'))).toEqual(SUB)
    const alone = as('ghost')
    expect(TYPES.flatMap((t) => actions(alone, t))).toEqual([])
    expect([alone.modules.size, alone.definition, alone.manageRoles]).toEqual([0, 'none', false])
  })

  it('a broken role gives nothing at all, not even its sound parts', () => {
    const broken = [
      { at: ['roles', 'boss', 'party_scope'], set: 'every' },
      { at: ['roles', 'boss', 'modules'], set: 'jobs' },
      { at: ['roles', 'boss', 'hidden_fields'], set: { job: ['ghost'] } },
      { at: ['roles', 'boss', 'readonly_fields'], set: { job: ['checks.ghost'] } },
      { at: ['roles', 'boss', 'visible_fields'], set: { ghost: ['note'] } },
    ]
    for (const op of broken) {
      const compiled = compileAccess(change(DEFINITION, op))
      const access = effectiveAccess(compiled, person(['boss', 'sub']))
      expect(access.ignoredRoles, JSON.stringify(op)).toEqual([{ role: 'boss', reason: 'broken' }])
      expect(access.definition).toBe('none')
      expect(reach(access.record('job', 'read'))).toEqual(SUB)
      expect(compiled.problems).toMatchObject([{ kind: 'role_broken', role: 'boss' }])
    }
  })

  it('without a party: a role of another side or with a narrow scope gives nothing', () => {
    const d = change(DEFINITION, {
      at: ['roles', 'guest'],
      set: role({ party_kind: 'client', records: { job: ['read'] }, definition: 'view' }),
    })
    const compiled = compileAccess(d)
    const none = { partyId: null }
    const access = effectiveAccess(compiled, person(['guest', 'sub', 'auditor', 'boss'], none))
    expect(access.ignoredRoles).toEqual([
      { role: 'auditor', reason: 'party_missing' },
      { role: 'guest', reason: 'party_missing' },
      { role: 'sub', reason: 'party_missing' },
    ])
    expect(reach(access.record('job', 'read'))).toEqual(['boss: all'])
    const guest = effectiveAccess(compiled, person(['guest'], none))
    expect([guest.definition, guest.modules.size, guest.record('job', 'read')]).toEqual([
      'none',
      0,
      null,
    ])
    expect(effectiveAccess(compiled, person(['guest'])).definition).toBe('view')
  })

  it('a membership that ended gives nothing', () => {
    const access = effectiveAccess(compileAccess(DEFINITION), person(['boss'], { isMember: false }))
    expect(TYPES.flatMap((t) => actions(access, t))).toEqual([])
    expect([access.definition, access.manageRoles, access.modules.size]).toEqual(['none', false, 0])
    expect(access.ignoredRoles).toEqual([])
  })
})

function contains(q: Permit, p: Permit): boolean {
  const wider = q.reach === 'all' || JSON.stringify(q.reach) === JSON.stringify(p.reach)
  return wider && isSubset(p.visible, q.visible) && isSubset(p.writable, q.writable)
}

describe('several roles', () => {
  it('keeps a permit per role: reads all, changes only its own', () => {
    const access = as('viewer', 'maker')
    expect(reach(access.record('job', 'read'))).toEqual([
      'maker: owner, via job.jobs<call second',
      'viewer: all',
    ])
    expect(reach(access.record('job', 'update'))).toEqual(['maker: owner'])
  })

  it('leaves out a permit another one contains', () => {
    expect(reach(as('boss', 'maker', 'sub').record('job', 'read'))).toEqual(['boss: all'])
    expect(reach(as('boss', 'maker').record('job', 'update'))).toEqual(['boss: all'])
    expect(reach(as('boss', 'boss').record('job', 'read'))).toEqual(['boss: all'])
  })

  it('keeps every permit that opens new records: a narrow one says whose they become', () => {
    const set = role({ party_scope: 'own', records: { job: ['read', 'create', 'import'] } })
    const compiled = compileAccess(change(DEFINITION, { at: ['roles', 'narrow'], set }))
    const access = effectiveAccess(compiled, person(['boss', 'narrow']))
    for (const action of ['create', 'import'] as const)
      expect(reach(access.record('job', action)), action).toEqual(['boss: all', 'narrow: owner'])
  })

  it('adding a role never takes anything away', () => {
    const roles = Object.keys(DEFINITION['roles'] as object)
    for (const first of roles)
      for (const second of roles) {
        const [one, both] = [as(first), as(second, first)]
        for (const type of TYPES)
          for (const action of RECORD_ACTIONS) {
            const before = one.record(type, action)?.permits ?? []
            const after = both.record(type, action)?.permits ?? []
            const kept = before.every((p) => after.some((q) => contains(q, p)))
            expect(kept, `${first} + ${second}: ${action} ${type}`).toBe(true)
          }
      }
  })
})

describe('project-wide rights', () => {
  const admin = { manage_users: true, definition: 'edit' }
  const compiled = compileAccess(
    change(
      DEFINITION,
      { at: ['roles', 'editor'], set: role({ definition: 'edit' }) },
      { at: ['roles', 'people'], set: role({ manage_users: true, definition: 'view' }) },
      { at: ['roles', 'admin'], set: role(admin) },
      { at: ['roles', 'side_admin'], set: role({ ...admin, party_scope: 'own' }) },
      { at: ['roles', 'client_admin'], set: role({ ...admin, party_kind: 'client' }) },
    ),
  )
  const rights = (keys: string[], more = {}): unknown[] => {
    const a = effectiveAccess(compiled, person(keys, more))
    return [a.definition, a.manageRoles]
  }

  it('manages roles only when one role has all three conditions', () => {
    expect(rights(['editor', 'people'])).toEqual(['edit', false])
    expect(rights(['people', 'editor'])).toEqual(['edit', false])
    expect(rights(['people'])).toEqual(['view', false])
    expect(rights(['side_admin', 'editor'])).toEqual(['edit', false])
    expect(rights(['admin'])).toEqual(['edit', true])
    expect(rights(['client_admin'])).toEqual(['edit', true])
    expect(rights(['client_admin'], { partyId: null })).toEqual(['none', false])
    expect(rights([])).toEqual(['none', false])
  })

  it('passes the level of the database on and works out none itself', () => {
    const at = (people: 'owner' | 'manager' | null): unknown =>
      effectiveAccess(compiled, person(['admin'], { people })).people
    expect([at(null), at('manager'), at('owner')]).toEqual([null, 'manager', 'owner'])
  })
})

describe('the account owner', () => {
  it('reads and exports everything without a membership, and does nothing else', () => {
    for (const type of TYPES) expect(actions(owner, type)).toEqual(['read', 'export'])
    expect(reach(owner.record('job', 'read'))).toEqual(['account owner: all'])
    expect([...owner.modules].sort()).toEqual(['jobs', 'papers', 'site'])
    expect([owner.definition, owner.manageRoles, owner.people]).toEqual(['edit', true, 'owner'])
  })

  it('sees every field and may write none', () => {
    const permit = owner.record('job', 'read')?.permits[0]
    for (const path of ['cost', 'checks.result', 'crew.hours', 'created_by', 'job_state'])
      expect(permit?.visible.has(path), path).toBe(true)
    expect(permit?.writable.size).toBe(0)
  })

  it('writes with a role of the project, and not with one of an ended membership', () => {
    const compiled = compileAccess(DEFINITION)
    const at = (isMember: boolean): Access =>
      effectiveAccess(compiled, person(['maker'], { accountOwner: true, isMember }))
    expect(reach(at(true).record('job', 'update'))).toEqual(['maker: owner'])
    expect(reach(at(true).record('job', 'read'))).toEqual(['account owner: all'])
    expect(at(false).record('job', 'update')).toBeNull()
    expect(reach(at(false).record('job', 'read'))).toEqual(['account owner: all'])
  })
})

describe('compiled once, shared by every request', () => {
  it('carries the party of the person, not of the last one asked', () => {
    const compiled = compileAccess(DEFINITION)
    const [us, them] = [US, THEM].map((partyId) =>
      effectiveAccess(compiled, person(['sub'], { partyId })).record('job', 'read'),
    )
    expect([us?.permits[0]?.partyId, them?.permits[0]?.partyId]).toEqual([US, THEM])
  })

  it('does not follow later changes of the definition object or of a handed-out set', () => {
    const d = structuredClone(DEFINITION) as { roles: Record<string, { party_scope: string }> }
    const compiled = compileAccess(d)
    ;(d.roles['sub'] as { party_scope: string }).party_scope = 'all'
    const access = effectiveAccess(compiled, person(['sub']))
    expect(reach(access.record('call', 'read'))).toEqual(['sub: owner, second'])
    ;(access.modules as Set<string>).add('secret')
    expect(effectiveAccess(compiled, person(['sub'])).modules.has('secret')).toBe(false)
  })

  it('does not follow a later change of a field either', () => {
    const d = structuredClone(DEFINITION) as {
      record_types: Record<string, { fields: Record<string, object> }>
    }
    const compiled = compileAccess(d as unknown as JsonObject)
    const fields = d.record_types['job']?.fields ?? {}
    // a path is resolved when it is asked, so this would be seen
    Object.assign(fields['doc'] ?? {}, { type: 'text' })
    fields['later'] = { type: 'text' }
    const access = effectiveAccess(compiled, person(['boss']))
    const read = access.record('job', 'read')
    const asked = ['doc.title', 'later'].map((p) => read && queryPath(access, read, p)?.length)
    expect(asked).toEqual([2, undefined])
  })
})

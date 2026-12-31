// The write check (decision 0014 §3, §5, §6 "Firma alanını yazma", §10): the order of the refusals, one role for the
// action and the field, both states of the record in scope, and who may move a record to another party.
import { describe, expect, it } from 'vitest'
import { rowParties } from '../src/access/row-parties.ts'
import {
  checkAssign,
  checkCreate,
  checkEndAssignment,
  checkRecordAction,
  checkUpdate,
  compileAccess,
  effectiveAccess,
  writablePaths,
} from '../src/index.ts'
import type { Access, Changes, RecordGrant, RecordParties } from '../src/index.ts'
import {
  as,
  change,
  DEFINITION,
  EXTRA_IN_GROUP,
  owner,
  person,
  role,
  THEM,
  US,
  writeTarget,
} from './support.ts'
import type { Marks } from './support.ts'

const nobody: RecordParties = { owner: null, second: null, creator: null, assigned: false }
interface At {
  readonly marks: Marks
  readonly parties: RecordParties
}
const target = (parties: Partial<RecordParties>, marks: Marks = [true]): At => ({
  marks,
  parties: { ...nobody, ...parties },
})
const OURS = target({ owner: US })
const THEIRS = target({ owner: THEM })

const update = (access: Access, changes: Changes, at = OURS, type = 'job'): unknown => {
  const r = checkUpdate(access, type, writeTarget(access, [type, 'update'], at), changes)
  return r.ok ? 'ok' : [r.code, ...r.fields.map((f) => f.path)]
}

describe('update: the refusals and their order', () => {
  it('a type or record that is not seen is not found, whatever else is wrong', () => {
    const unseen = target({ owner: US }, [false])
    expect(update(as('maker'), { note: 'x' }, unseen)).toEqual(['not_found'])
    expect(update(as('maker'), { ghost: 'x' }, unseen)).toEqual(['not_found'])
    expect(update(as('maker'), { note: 'x' }, OURS, 'ghost')).toEqual(['not_found'])
    expect(update(as('sub'), { proof_no: 'x' }, OURS, 'proof')).toEqual(['not_found'])
  })

  it('a record that is seen but not changed by the role is forbidden', () => {
    expect(update(as('viewer'), { done: true })).toEqual(['forbidden'])
    expect(update(owner, { done: true })).toEqual(['forbidden'])
    // seen through a call, not its own
    expect(update(as('maker'), { note: 'x' }, THEIRS)).toEqual(['forbidden'])
    expect(update(as('maker'), { ghost: 'x' }, THEIRS)).toEqual(['forbidden'])
  })

  it('a hidden field answers like one that does not exist, whatever the value', () => {
    for (const path of ['cost', 'double_cost', 'crew.hours', 'ghost', 'constructor', 'version'])
      expect(update(as('sub'), { [path]: null }), path).toEqual(['unknown_field', path])
  })

  it('a link is judged by its own field; whether there is a record to choose is asked of its type', () => {
    const by = (records: object): Access => {
      const made = change(DEFINITION, { at: ['roles', 'linking'], set: role({ records }) })
      return effectiveAccess(compileAccess(made), person(['linking']))
    }
    const job = ['read', 'update']
    const cases: readonly (readonly [object, boolean])[] = [
      [{ job }, false],
      [{ job, doc: ['read'] }, true],
    ]
    for (const [records, chooses] of cases) {
      const access = by(records)
      // The path is open either way: who links has to ask for the target as well (reference).
      expect(update(access, { doc: 'd-1' })).toBe('ok')
      expect(access.reference('doc') !== null).toBe(chooses)
    }
  })

  it('a field that is seen but not written is read-only', () => {
    const paths = ['note', 'checks.result', 'readings', 'readings.value', 'fee', 'frozen']
    for (const path of paths.concat('call_count', 'created_at', 'job_state', 'open_approved_by'))
      expect(update(as('sub'), { [path]: 1 }), path).toEqual(['field_read_only', path])
    expect(update(as('sub'), { done: true, 'crew.remark': 'x', doc: 'd-1' })).toBe('ok')
  })

  it('names every refused field, and answers unknown_field when one is unknown', () => {
    const changes = { note: 'x', cost: 1, done: true, ghost: 1 }
    const access = as('sub')
    const r = checkUpdate(access, 'job', writeTarget(access, ['job', 'update'], OURS), changes)
    expect(r).toEqual({
      ok: false,
      code: 'unknown_field',
      fields: [
        { path: 'note', code: 'field_read_only' },
        { path: 'cost', code: 'unknown_field' },
        { path: 'ghost', code: 'unknown_field' },
      ],
    })
  })

  it('a field closed on this row is not there', () => {
    const compiled = compileAccess(
      change(
        DEFINITION,
        { at: ['roles', 'sub', 'records', 'sheet'], set: ['read', 'update'] },
        // a second role that may write the file where it is the author
        { at: ['roles', 'filer'], set: role({ party_scope: 'own', records: { sheet: ['read'] } }) },
      ),
    )
    const access = effectiveAccess(compiled, person(['sub']))
    const closed = target({ owner: US }, [[{ way: 1, whole: false }]])
    expect(update(access, { scan: 'f' }, closed, 'sheet')).toEqual(['unknown_field', 'scan'])
    const open = target({ owner: US }, [[{ way: 0, whole: true }]])
    expect(update(access, { scan: 'f' }, open, 'sheet')).toBe('ok')
  })
})

describe('update: the extra fields that come with a link', () => {
  const crew = (through: object): unknown => [{ id: 'p-1' }, { id: 'p-2', through }]

  it('are asked like the field itself: hidden, unknown and read-only', () => {
    expect(update(as('sub'), { crew: crew({ hours: 5 }) })).toEqual(['unknown_field', 'crew.hours'])
    expect(update(as('sub'), { crew: crew({ ghost: 5 }) })).toEqual(['unknown_field', 'crew.ghost'])
    expect(update(as('sub'), { crew: crew({ remark: 'x' }) })).toBe('ok')
    expect(update(as('maker'), { crew: crew({ hours: 5, remark: 'x' }) })).toBe('ok')
    const at = ['roles', 'maker', 'readonly_fields']
    const d = compileAccess(change(DEFINITION, { at, set: { job: ['crew.hours'] } }))
    const access = effectiveAccess(d, person(['maker']))
    expect(update(access, { crew: crew({ hours: 5 }) })).toEqual(['field_read_only', 'crew.hours'])
    expect(update(access, { crew: crew({ remark: 'x' }) })).toBe('ok')
    expect(update(access, { crew: crew({}) })).toBe('ok')
  })

  it('are found wherever the value carries them, once each', () => {
    const added = { hours: 5 }
    for (const value of [
      { id: 'p-1', through: added },
      { add: [{ id: 'p-1', through: added }], remove: ['p-2'] },
      [
        { id: 'p-1', through: added },
        { id: 'p-2', through: added },
      ],
    ])
      expect(update(as('sub'), { crew: value }), JSON.stringify(value)).toEqual([
        'unknown_field',
        'crew.hours',
      ])
    for (const value of [null, 'p-1', ['p-1'], [{ id: 'p-1', through: null }]])
      expect(update(as('sub'), { crew: value }), JSON.stringify(value)).toBe('ok')
  })

  it('are all asked: of every target and every one of a target, in any order', () => {
    const [hidden, open] = [{ hours: 5 }, { remark: 'x' }]
    for (const extras of [
      [hidden, open],
      [open, hidden],
      [{ ...open, ...hidden }],
      [{ ...hidden, ...open }],
    ]) {
      const value = extras.map((through, i) => ({ id: `p-${String(i)}`, through }))
      expect(update(as('sub'), { crew: value }), JSON.stringify(value)).toEqual([
        'unknown_field',
        'crew.hours',
      ])
    }
    // a list where the names should be names nothing
    const list = [{ id: 'p-1', through: ['x'] }]
    expect(update(as('sub'), { crew: list })).toEqual(['unknown_field', 'crew.0'])
  })

  it('do not stand in for the link: it is asked and named too', () => {
    const at = ['roles', 'maker', 'readonly_fields']
    const d = compileAccess(change(DEFINITION, { at, set: { job: ['crew'] } }))
    const access = effectiveAccess(d, person(['maker']))
    expect(update(access, { crew: crew({ remark: 'x' }) })).toEqual([
      'field_read_only',
      'crew',
      'crew.remark',
    ])
  })

  it('of a link inside a group follow that link, in a definition older than the rule against it', () => {
    const old = effectiveAccess(compileAccess(change(DEFINITION, EXTRA_IN_GROUP)), person(['sub']))
    const by = [{ id: 'p-1', through: { mark: 'x' } }]
    expect(update(old, { 'checks.by': by })).toBe('ok')
    const odd = [{ id: 'p-1', through: { ghost: 'x' } }]
    expect(update(old, { 'checks.by': odd })).toEqual(['unknown_field', 'checks.by.ghost'])
  })

  it('are asked only of a link: another value may have such a key', () => {
    expect(update(as('sub'), { done: { through: { hours: 1 } } })).toBe('ok')
  })
})

describe('update: who reaches the record', () => {
  it('own: its owner and its second party', () => {
    expect(update(as('maker'), { call_no: 'x' }, target({ owner: US }), 'call')).toBe('ok')
    expect(update(as('maker'), { call_no: 'x' }, target({ second: US }), 'call')).toBe('ok')
    for (const parties of [{ creator: US }, { assigned: true }, nobody])
      expect(update(as('maker'), { call_no: 'x' }, target(parties), 'call')).toEqual(['forbidden'])
  })

  it('assigned: owner, creator, assignment; not the second party', () => {
    for (const parties of [{ owner: US }, { creator: US }, { assigned: true }])
      expect(update(as('auditor'), { note: 'x' }, target(parties))).toBe('ok')
    expect(update(as('auditor'), { note: 'x' }, target({ second: US }))).toEqual(['forbidden'])
    expect(update(as('auditor'), { call_no: 'x' }, target({ second: US }), 'call')).toEqual([
      'forbidden',
    ])
    // a call cannot be assigned: the mark of an assignment opens nothing
    expect(update(as('auditor'), { call_no: 'x' }, target({ assigned: true }), 'call')).toEqual([
      'forbidden',
    ])
  })

  it('a record without a party belongs to nobody', () => {
    expect(update(as('maker'), { note: 'x' }, target({}))).toEqual(['forbidden'])
    expect(update(as('auditor'), { note: 'x' }, target({}))).toEqual(['forbidden'])
  })

  it('does not put halves of two roles together', () => {
    const compiled = compileAccess(
      change(
        DEFINITION,
        // changes every job but may not write note; writes note but only on its own
        {
          at: ['roles', 'wide'],
          set: role({
            records: { job: ['read', 'update'] },
            readonly_fields: { job: ['note'] },
          }),
        },
        {
          at: ['roles', 'narrow'],
          set: role({ party_scope: 'own', records: { job: ['read', 'update'] } }),
        },
        // may write note in general, but may not update jobs
        { at: ['roles', 'reader'], set: role({ records: { job: ['read'] } }) },
      ),
    )
    const at = (...keys: string[]): Access => effectiveAccess(compiled, person(keys))
    const seen: Marks = [true, true]
    expect(
      update(at('wide', 'narrow'), { note: 'x', done: true }, target({ owner: US }, seen)),
    ).toBe('ok')
    expect(update(at('wide', 'narrow'), { note: 'x' }, target({ owner: THEM }, seen))).toEqual([
      'field_read_only',
      'note',
    ])
    expect(update(at('wide', 'reader'), { note: 'x' }, target({ owner: US }, seen))).toEqual([
      'field_read_only',
      'note',
    ])
  })
})

describe('update: moving a record to another party', () => {
  it('a narrow role never changes the owner, not even to itself or to the same value', () => {
    for (const to of [THEM, US, null]) {
      expect(update(as('maker'), { sender: to }, target({ owner: US }), 'call')).toEqual([
        'field_read_only',
        'sender',
      ])
      expect(update(as('auditor'), { sender: to }, target({ creator: US }), 'call')).toEqual([
        'field_read_only',
        'sender',
      ])
    }
    expect(update(as('boss'), { sender: THEM }, target({ owner: US }), 'call')).toBe('ok')
  })

  it('the second party is chosen only where the record is its own', () => {
    const second = (access: Access, parties: Partial<RecordParties>): unknown =>
      update(access, { receiver: THEM }, target(parties), 'call')
    expect(second(as('maker'), { owner: US })).toBe('ok')
    expect(second(as('maker'), { owner: US, second: US })).toBe('ok')
    expect(second(as('maker'), { owner: THEM, second: US })).toEqual([
      'field_read_only',
      'receiver',
    ])
    expect(second(as('auditor'), { owner: US })).toBe('ok')
    expect(second(as('auditor'), { creator: US })).toEqual(['field_read_only', 'receiver'])
    expect(second(as('boss'), { owner: THEM, second: US })).toBe('ok')
  })

  it('a wide role beside a narrow one moves the record', () => {
    const at = target({ owner: US }, [true, true])
    expect(update(as('boss', 'maker'), { sender: THEM }, at, 'call')).toBe('ok')
    expect(update(as('viewer', 'maker'), { sender: THEM }, at, 'call')).toEqual([
      'field_read_only',
      'sender',
    ])
  })
})

describe('update: the record as it will be', () => {
  it('a role that loses the record with this change writes nothing else in it', () => {
    const fields = ['call_no', 'receiver', 'jobs']
    const mover = role({
      records: { call: ['read', 'update'] },
      readonly_fields: { call: fields },
    })
    const compiled = compileAccess(change(DEFINITION, { at: ['roles', 'mover'], set: mover }))
    const access = effectiveAccess(compiled, person(['maker', 'mover']))
    const at = target({ owner: US }, [true, true])
    // maker writes the number of its own call, mover gives calls to others
    expect(update(access, { call_no: 'x' }, at, 'call')).toBe('ok')
    expect(update(access, { sender: THEM }, at, 'call')).toBe('ok')
    expect(update(access, { sender: THEM, call_no: 'x' }, at, 'call')).toEqual([
      'field_read_only',
      'call_no',
    ])
  })
})

describe('create', () => {
  const create = (access: Access, changes: Changes, type = 'job'): unknown => {
    const r = checkCreate(access, type, changes)
    return r.ok ? { owner: r.owner } : [r.code, ...r.fields.map((f) => f.path)]
  }

  it('an own role gets its own party, and no other', () => {
    expect(create(as('maker'), { job_no: 'J' })).toEqual({ owner: US })
    expect(create(as('maker'), { job_no: 'J', owner: null })).toEqual({ owner: US })
    expect(create(as('maker'), { job_no: 'J', owner: US })).toEqual({ owner: US })
    expect(create(as('maker'), { job_no: 'J', owner: THEM })).toEqual([
      'party_not_allowed',
      'owner',
    ])
    expect(create(as('maker'), { job_no: 'J', owner: [US] })).toEqual([
      'party_not_allowed',
      'owner',
    ])
    // being the second party does not let it open a record for somebody else
    expect(create(as('maker'), { sender: THEM, receiver: US }, 'call')).toEqual([
      'party_not_allowed',
      'sender',
    ])
    expect(create(as('maker'), { receiver: THEM }, 'call')).toEqual({ owner: US })
  })

  it('an own role gets its party also where it may not write the field itself', () => {
    const at = ['record_types', 'job', 'fields', 'owner', 'editable_by']
    const d = compileAccess(change(DEFINITION, { at, set: ['boss'] }))
    const access = effectiveAccess(d, person(['maker']))
    expect(create(access, { job_no: 'J' })).toEqual({ owner: US })
    expect(create(access, { job_no: 'J', owner: US })).toEqual({ owner: US })
  })

  it('an assigned role and a wide role choose; nothing is filled in for them', () => {
    for (const access of [as('auditor'), as('boss')]) {
      expect(create(access, { job_no: 'J', owner: THEM })).toEqual({ owner: THEM })
      expect(create(access, { job_no: 'J' })).toEqual({ owner: null })
    }
  })

  it('with only a second party field the record must be opened for itself', () => {
    const type = ['record_types', 'call', 'party_field']
    const compiled = compileAccess(change(DEFINITION, { at: type, remove: true }))
    const access = effectiveAccess(compiled, person(['maker']))
    expect(create(access, { call_no: 'C', receiver: US }, 'call')).toEqual({ owner: null })
    expect(create(access, { call_no: 'C', receiver: THEM }, 'call')).toEqual([
      'party_not_allowed',
      'receiver',
    ])
    expect(create(access, { call_no: 'C' }, 'call')).toEqual(['party_not_allowed', 'receiver'])
  })

  it('refuses as an update does', () => {
    expect(create(as('sub'), { proof_no: 'x' }, 'proof')).toEqual(['not_found'])
    expect(create(as('sub'), { job_no: 'x' })).toEqual(['forbidden'])
    expect(create(owner, { job_no: 'x' })).toEqual(['forbidden'])
    expect(create(as('maker'), { job_no: 'x', ghost: 1 })).toEqual(['unknown_field', 'ghost'])
    expect(create(as('maker'), { job_no: 'x', fee: 1 })).toEqual(['field_read_only', 'fee'])
    // of several refusals the unknown field gives the code
    expect(create(as('maker'), { job_no: 'x', owner: THEM, ghost: 1 })).toEqual([
      'unknown_field',
      'owner',
      'ghost',
    ])
  })

  it('a role that may not write the party field chooses no party', () => {
    const lists = { readonly_fields: { job: ['owner'] } }
    const set = role({ records: { job: ['read', 'create'] }, ...lists })
    const compiled = compileAccess(change(DEFINITION, { at: ['roles', 'opener'], set }))
    for (const keys of [['opener'], ['opener', 'maker']])
      expect(
        create(effectiveAccess(compiled, person(keys)), { job_no: 'J', owner: THEM }),
        keys.join('+'),
      ).toEqual(['field_read_only', 'owner'])
  })

  it('a field another role shows is read-only, not unknown', () => {
    const lists = { hidden_fields: { job: ['note'] } }
    const set = role({ records: { job: ['read', 'create'] }, ...lists })
    const compiled = compileAccess(change(DEFINITION, { at: ['roles', 'opener'], set }))
    const at = (...keys: string[]): Access => effectiveAccess(compiled, person(keys))
    expect(create(at('opener'), { job_no: 'J', note: 'n' })).toEqual(['unknown_field', 'note'])
    expect(create(at('opener', 'sub'), { job_no: 'J', note: 'n' })).toEqual([
      'field_read_only',
      'note',
    ])
  })

  it('asks the extra fields that come with a link', () => {
    const at = ['roles', 'maker', 'hidden_fields']
    const access = effectiveAccess(
      compileAccess(change(DEFINITION, { at, set: { job: ['crew.hours'] } })),
      person(['maker']),
    )
    const crew = (through: object): Changes => ({ job_no: 'J', crew: [{ id: 'p-1', through }] })
    expect(create(access, crew({ hours: 1 }))).toEqual(['unknown_field', 'crew.hours'])
    expect(create(access, crew({ remark: 'x' }))).toEqual({ owner: US })
    expect(create(as('maker'), crew({ hours: 1 }))).toEqual({ owner: US })
    const blocked = change(DEFINITION, {
      at: ['roles', 'maker', 'readonly_fields'],
      set: { job: ['crew.hours'] },
    })
    const other = effectiveAccess(compileAccess(blocked), person(['maker']))
    expect(create(other, crew({ hours: 1 }))).toEqual(['field_read_only', 'crew.hours'])
  })

  describe('with a role that opens only its own beside one that opens any', () => {
    // wide opens jobs and docs for anybody but does not write note or title
    const wide = role({
      records: { job: ['read', 'create'], doc: ['read', 'create'] },
      readonly_fields: { job: ['note'], doc: ['title'] },
    })
    const compiled = compileAccess(
      change(
        DEFINITION,
        { at: ['roles', 'wide'], set: wide },
        // the holder of a doc need not be given
        { at: ['roles', 'maker', 'records', 'doc'], set: ['read', 'create'] },
      ),
    )
    const both = effectiveAccess(compiled, person(['maker', 'wide']))
    const alone = effectiveAccess(compiled, person(['wide']))

    it('without a party in the request it is always the own one, required or not', () => {
      expect(create(both, { doc_no: 'D' }, 'doc')).toEqual({ owner: US })
      expect(create(both, { doc_no: 'D', holder: null }, 'doc')).toEqual({ owner: US })
      expect(create(alone, { doc_no: 'D' }, 'doc')).toEqual({ owner: null })
      expect(create(both, { doc_no: 'D', title: 'T' }, 'doc')).toEqual({ owner: US })
      expect(create(alone, { doc_no: 'D', title: 'T' }, 'doc')).toEqual([
        'field_read_only',
        'title',
      ])
      expect(create(both, { doc_no: 'D', ghost: 1 }, 'doc')).toEqual(['unknown_field', 'ghost'])
    })

    it('whatever the other role is and gives', () => {
      expect(create(both, { job_no: 'J' })).toEqual({ owner: US })
      expect(create(both, { job_no: 'J', note: 'n' })).toEqual({ owner: US })
      expect(create(both, { job_no: 'J', note: 'n', owner: null })).toEqual({ owner: US })
      expect(create(alone, { job_no: 'J' })).toEqual({ owner: null })
      // also beside a role that gives everything the narrow one does, and more
      expect(create(as('boss', 'maker'), { job_no: 'J' })).toEqual({ owner: US })
      expect(create(as('auditor', 'maker'), { job_no: 'J' })).toEqual({ owner: US })
      expect(create(as('auditor', 'maker'), { job_no: 'J', owner: THEM })).toEqual({ owner: THEM })
    })

    it('a role that does not open the record for this party gives it no field', () => {
      expect(create(both, { job_no: 'J', owner: THEM })).toEqual({ owner: THEM })
      expect(create(both, { job_no: 'J', owner: THEM, note: 'n' })).toEqual([
        'field_read_only',
        'note',
      ])
      expect(create(both, { job_no: 'J', owner: US, note: 'n' })).toEqual({ owner: US })
    })
  })

  it('takes the action and the field from one role', () => {
    const lists = { readonly_fields: { job: ['note'] } }
    const compiled = compileAccess(
      change(
        DEFINITION,
        { at: ['roles', 'opener'], set: role({ records: { job: ['read', 'create'] }, ...lists }) },
        { at: ['roles', 'fixer'], set: role({ records: { job: ['read', 'update'] } }) },
      ),
    )
    const access = effectiveAccess(compiled, person(['opener', 'fixer']))
    expect(create(access, { job_no: 'x', note: 'n' })).toEqual(['field_read_only', 'note'])
  })
})

describe('deleting one record', () => {
  const remove = (access: Access, at: At): unknown => {
    const r = checkRecordAction(access, 'job', 'delete', writeTarget(access, ['job', 'delete'], at))
    return r.ok ? 'ok' : r.code
  }

  it('is for what the role reaches without a path', () => {
    expect(remove(as('maker'), OURS)).toBe('ok')
    expect(remove(as('maker'), THEIRS)).toBe('forbidden')
    expect(remove(as('maker'), target({ owner: US }, [false]))).toBe('not_found')
    expect(remove(as('auditor'), OURS)).toBe('forbidden')
  })
})

describe('giving work to a party and ending it (§7)', () => {
  const grantFor = (access: Access, type = 'job'): RecordGrant<'assign'> => {
    const grant = access.record(type, 'assign')
    if (grant === null) throw new Error('no grant')
    return grant
  }
  const both = (access: Access, at: At, kind: string | null = 'third_party'): unknown => {
    const [grant, marked] = [grantFor(access), writeTarget(access, ['job', 'assign'], at)]
    return [
      checkAssign(access, grant, marked, kind),
      checkEndAssignment(access, grant, marked),
    ].map((r) => (r.ok ? 'ok' : [r.code, ...r.fields]))
  }
  const refused = (code: string): string[][] => [[code], [code]]

  it('is for the owner of the record and for who opened it, and for who sees all of them', () => {
    expect(both(as('maker'), OURS)).toEqual(['ok', 'ok'])
    expect(both(as('auditor'), OURS)).toEqual(['ok', 'ok'])
    expect(both(as('auditor'), target({ creator: US }))).toEqual(['ok', 'ok'])
    expect(both(as('boss'), THEIRS)).toEqual(['ok', 'ok'])
    // opening it means nothing in the own scope
    expect(both(as('maker'), target({ creator: US }))).toEqual(refused('forbidden'))
  })

  it('who was given the work, or sees it through another record, does not pass it on', () => {
    expect(both(as('auditor'), target({ assigned: true }))).toEqual(refused('forbidden'))
    // the mark of the call the job is on
    const through = target({ owner: THEM }, [[{ way: 1, whole: true }]])
    expect(both(as('maker'), through)).toEqual(refused('forbidden'))
    expect(both(as('auditor'), target({ owner: US, assigned: true }))).toEqual(['ok', 'ok'])
  })

  it('a record that is not seen is not found, whatever the party', () => {
    const unseen = target({ owner: US }, [false])
    expect(both(as('maker'), unseen)).toEqual(refused('not_found'))
    expect(both(as('maker'), unseen, null)).toEqual(refused('not_found'))
    expect(both(as('maker'), THEIRS, 'client')).toEqual(refused('forbidden'))
  })

  it('goes to a kind of party the type names, and is ended whatever the kind', () => {
    for (const kind of ['subcontractor', 'client', 'main_contractor', 'ghost', '', null])
      expect(both(as('boss'), OURS, kind), String(kind)).toEqual([['party_not_allowed'], 'ok'])
  })

  it('needs the action itself: no other one stands in for it', () => {
    const actions = ['read', 'create', 'update', 'delete', 'export', 'import']
    const compiled = compileAccess(
      change(DEFINITION, { at: ['roles', 'rest'], set: role({ records: { job: actions } }) }),
    )
    expect(effectiveAccess(compiled, person(['rest'])).record('job', 'assign')).toBeNull()
    expect(owner.record('job', 'assign')).toBeNull()
  })

  it('the action gives nothing on a type that cannot be assigned', () => {
    const records = { doc: ['read', 'assign'], job: ['read', 'assign'] }
    const roles = ['all', 'own', 'assigned'].map((scope) => ({
      at: ['roles', scope],
      set: role({ party_scope: scope, records }),
    }))
    const at = ['record_types', 'job', 'party_access', 'assignable']
    const [now, without] = [
      change(DEFINITION, ...roles),
      change(DEFINITION, ...roles, { at, set: [] }),
    ]
    for (const scope of ['all', 'own', 'assigned']) {
      const as = (d: typeof now): Access => effectiveAccess(compileAccess(d), person([scope]))
      expect(as(now).record('job', 'assign'), scope).not.toBeNull()
      expect(as(now).record('doc', 'assign'), scope).toBeNull()
      expect(as(without).record('job', 'assign'), scope).toBeNull()
    }
  })

  it('a grant of another person is an error, not an answer', () => {
    const [us, them] = [as('maker'), as('boss')]
    const marked = writeTarget(us, ['job', 'assign'], THEIRS)
    expect(() => checkAssign(us, grantFor(them), marked, 'third_party')).toThrow('another person')
    expect(() => checkEndAssignment(us, grantFor(them), marked)).toThrow('another person')
  })
})

describe('the marks and the parties of a write', () => {
  // given to us and nothing more, beside one of our own
  const given = target({ owner: THEM, assigned: true })
  const auditor = as('auditor')
  const assign = auditor.record('job', 'assign')
  const update = auditor.record('job', 'update')
  if (assign === null || update === null) throw new Error('no grant')

  it('must be of one record: mixed up they would let a company pass its work on', () => {
    const [one, other] = [
      writeTarget(auditor, ['job', 'assign'], given, 'given'),
      writeTarget(auditor, ['job', 'assign'], OURS, 'ours'),
    ]
    const code = (at: typeof one): unknown => {
      const r = checkAssign(auditor, assign, at, 'third_party')
      return r.ok ? 'ok' : r.code
    }
    expect([code(one), code(other)]).toEqual(['forbidden', 'ok'])
    for (const mixed of [
      { marks: one.marks, parties: other.parties },
      { marks: other.marks, parties: one.parties },
    ]) {
      expect(() => code(mixed)).toThrow('of two records')
      expect(() => checkEndAssignment(auditor, assign, mixed)).toThrow('of two records')
    }
    const [mine, theirs] = ['ours', 'given'].map((id) =>
      writeTarget(auditor, ['job', 'update'], OURS, id),
    )
    if (mine === undefined || theirs === undefined) throw new Error('two')
    const mixed = { marks: theirs.marks, parties: mine.parties }
    expect(() => checkUpdate(auditor, 'job', mixed, { note: 'x' })).toThrow('of two records')
  })

  it('the parties must be those asked for this action', () => {
    const { marks } = writeTarget(auditor, ['job', 'assign'], OURS)
    const asked = { marks, parties: rowParties(assign, OURS.parties, 'r-1') }
    // @ts-expect-error the parties for an assignment are not those of a change
    expect(() => checkUpdate(auditor, 'job', asked, { note: 'x' })).toThrow('another grant')
    const boss = as('boss').record('job', 'assign')
    if (boss === null) throw new Error('no grant')
    const ofBoss = { marks, parties: rowParties(boss, OURS.parties, 'r-1') }
    expect(() => checkAssign(auditor, assign, ofBoss, 'third_party')).toThrow('another grant')
  })
})

describe('what may be written on a row, as the screen is told', () => {
  const PARTIES = [null, US, THEM]
  const ROLES = [
    ['maker'],
    ['auditor'],
    ['maker', 'auditor'],
    ['boss'],
    ['viewer'],
    ['sub'],
    ['sub', 'viewer'],
  ]
  /** One is enough: whether a field may be written at all hangs on no value but that of a party field. */
  const VALUES = ['x', null, US, THEM]

  it('is every path the check of a write lets through with some value, and no other but for a whole group', () => {
    let [open, shut] = [0, 0]
    for (const roles of ROLES)
      for (const type of ['job', 'call', 'sheet', 'card', 'doc'])
        for (const holder of PARTIES)
          for (const second of PARTIES)
            for (const assigned of [false, true]) {
              const access = as(...roles)
              const permits = access.record(type, 'read')?.permits.length ?? 1
              const marks = Array.from({ length: permits }, () => true)
              const at = target({ owner: holder, second, creator: holder, assigned }, marks)
              const asked = writeTarget(access, [type, 'update'], at)
              const told = writablePaths(access, type, asked)
              const def = access.compiled.types.get(type)
              const paths = [...(def?.allPaths ?? [])].filter(
                (path) => def?.fields.get(path)?.kind !== 'group',
              )
              const may = paths.filter((path) =>
                VALUES.some((value) => checkUpdate(access, type, asked, { [path]: value }).ok),
              )
              expect(told, `${roles.join()} ${type} ${JSON.stringify(at.parties)}`).toEqual(
                may.sort(),
              )
              open += may.length
              shut += paths.length - may.length
            }
    expect(open).toBeGreaterThan(500)
    expect(shut).toBeGreaterThan(500)
  })

  it('and nothing of a record that is not seen or not there', () => {
    const access = as('maker')
    const unseen = writeTarget(access, ['job', 'update'], target({ owner: US }, [false]))
    expect(writablePaths(access, 'job', unseen)).toEqual([])
    expect(writablePaths(access, 'ghost', unseen)).toEqual([])
  })
})

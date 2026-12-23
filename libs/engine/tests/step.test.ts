// Who may send, approve, take back or close a step (decision 0020 §7; 0007, 2): a role that has the duty and has the
// record as its own work. A record that is only read through a link or as a shared one is nobody's work.
import { describe, expect, it } from 'vitest'
import { checkStep, compileAccess, effectiveAccess } from '../src/index.ts'
import type { Access, AccessPerson, RecordParties } from '../src/index.ts'
import { as, change, DEFINITION, owner, person, role, THEM, US, writeTarget } from './support.ts'
import type { Marks } from './support.ts'

const nobody: RecordParties = { owner: null, second: null, creator: null, assigned: false }

interface Asked {
  readonly type?: string
  /** What the row filter says of the row; as many as the person has permits to read the type. */
  readonly marks?: Marks
}

/** What becomes of a step whose list is `duty`, on a record of these parties. */
function step(
  access: Access,
  duty: readonly string[],
  parties: Partial<RecordParties>,
  { type = 'job', marks = [true] }: Asked = {},
): string {
  const grant = access.step(type)
  if (grant === null) return 'no grant'
  const at = { marks, parties: { ...nobody, ...parties } }
  const r = checkStep(access, grant, duty, writeTarget(access, [type, 'step'], at))
  return r.ok ? 'ok' : r.code
}

const compiled = compileAccess(
  change(
    DEFINITION,
    // the second half of a pair: reaches what 'sub' does not, has no duty
    {
      at: ['roles', 'given'],
      set: role({ party_scope: 'assigned', records: { job: ['read'] } }),
    },
    // reads everything and changes nothing
    { at: ['roles', 'reader'], set: role({ records: { job: ['read'] } }) },
    { at: ['roles', 'no_module'], set: role({ modules: ['papers'], records: { job: ['read'] } }) },
    { at: ['roles', 'other_types'], set: role({ records: { doc: ['read'] } }) },
  ),
)
const having = (roles: readonly string[], more: Partial<AccessPerson> = {}): Access =>
  effectiveAccess(compiled, person(roles, more))

describe('a step on a record that is the role’s own work', () => {
  it('goes with `read` alone: changing the record is another right (0007, 2)', () => {
    const lab = having(['lab'])
    expect(lab.record('job', 'update')).toBeNull()
    expect(step(lab, ['lab'], { owner: US })).toBe('ok')
    expect(step(having(['reader']), ['reader'], { owner: THEM })).toBe('ok')
  })

  it('own: its owner and its second party, and nothing else', () => {
    expect(step(as('maker'), ['maker'], { owner: US }, { type: 'call' })).toBe('ok')
    expect(step(as('maker'), ['maker'], { second: US }, { type: 'call' })).toBe('ok')
    for (const parties of [{ creator: US }, { assigned: true }, { owner: THEM }, {}])
      expect(step(as('maker'), ['maker'], parties, { type: 'call' })).toBe('forbidden')
  })

  it('assigned: owner, who opened it and the assignment; not the second party', () => {
    const auditor = as('auditor')
    for (const parties of [{ owner: US }, { creator: US }, { assigned: true }])
      expect(step(auditor, ['auditor'], parties)).toBe('ok')
    expect(step(auditor, ['auditor'], { second: US })).toBe('forbidden')
    // a call cannot be given to anybody
    expect(step(auditor, ['auditor'], { assigned: true }, { type: 'call' })).toBe('forbidden')
  })
})

describe('a step on a record that is only read', () => {
  it('is forbidden through a link', () => {
    // the job is on a call sent to us: the row is seen (the mark says so), its owner is somebody else
    expect(step(as('sub'), ['sub'], { owner: THEM })).toBe('forbidden')
    expect(step(as('sub'), ['sub'], { owner: US })).toBe('ok')
  })

  it('is forbidden on a shared record', () => {
    expect(step(as('sub'), ['sub'], { owner: THEM }, { type: 'doc' })).toBe('forbidden')
    expect(step(as('sub'), ['sub'], { owner: US }, { type: 'doc' })).toBe('ok')
  })

  it('is no grant at all where a role has nothing but such ways', () => {
    const card = as('sub')
    expect(card.record('card', 'read')).not.toBeNull()
    expect(card.step('card')).toBeNull()
  })
})

describe('a step on a record that is not seen', () => {
  it('is not found, whoever it is of', () => {
    expect(step(as('sub'), ['sub'], { owner: US }, { marks: [false] })).toBe('not_found')
    expect(step(as('sub'), [], { owner: US }, { marks: [false] })).toBe('not_found')
  })
})

describe('the list of the step', () => {
  it('names the role; without it the record being ours is not enough', () => {
    for (const duty of [[], ['boss'], ['maker', 'auditor']])
      expect(step(as('sub'), duty, { owner: US }), duty.join()).toBe('forbidden')
    expect(step(as('boss'), ['boss'], { owner: THEM })).toBe('ok')
    expect(step(as('boss'), ['sub'], { owner: US })).toBe('forbidden')
  })

  it('and the record are asked of the same role: halves of two are not put together (0014 §2)', () => {
    const both = having(['given', 'sub'])
    const seen = { marks: [true, true] }
    // sub has the duty, given has the work
    expect(step(both, ['sub'], { assigned: true }, seen)).toBe('forbidden')
    expect(step(both, ['given'], { assigned: true }, seen)).toBe('ok')
    expect(step(both, ['sub'], { owner: US }, seen)).toBe('ok')
    expect(step(both, ['given', 'sub'], { assigned: true }, seen)).toBe('ok')
  })

  it('and a role that sees everything does not stand in for one that has the duty', () => {
    const both = having(['reader', 'sub'])
    expect(step(both, ['sub'], { owner: US })).toBe('ok')
    expect(step(both, ['sub'], { owner: THEM })).toBe('forbidden')
    expect(step(both, ['reader'], { owner: THEM })).toBe('ok')
  })
})

describe('who has no step', () => {
  it('the owner of the account without a role, and with one only what the role gives', () => {
    expect(owner.step('job')).toBeNull()
    const withRole = having(['sub'], { accountOwner: true })
    expect(withRole.record('job', 'read')?.permits.map((p) => p.role)).toEqual([null])
    expect(step(withRole, ['sub'], { owner: US })).toBe('ok')
    expect(step(withRole, ['sub'], { owner: THEM })).toBe('forbidden')
  })

  it('a role that does not read the type, or only as the target of a link', () => {
    expect(having(['no_module']).step('job')).toBeNull()
    expect(having(['other_types']).step('job')).toBeNull()
    expect(as('sub').step('ghost')).toBeNull()
    expect(having([]).step('job')).toBeNull()
  })
})

describe('the grant', () => {
  it('is that of the person, asked again the same, and of nobody else', () => {
    const [one, two] = [having(['sub']), having(['sub'])]
    const grant = two.step('job')
    if (grant === null) throw new Error('sub has work')
    expect(two.step('job')).toBe(grant)
    const target = writeTarget(one, ['job', 'step'], {
      marks: [true],
      parties: { ...nobody, owner: US },
    })
    expect(() => checkStep(one, grant, ['sub'], target)).toThrow('a grant of another person')
  })

  it('gives no field to write', () => {
    for (const permit of as('boss').step('job')?.permits ?? []) expect(permit.writable.size).toBe(0)
  })
})

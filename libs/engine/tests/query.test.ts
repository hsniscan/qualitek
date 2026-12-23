// Which fields a list may be filtered, sorted and searched by (decision 0014 §9, §10): a field not seen on every row
// answers like one that does not exist, and a value read through a link carries the scope of its target.
import { describe, expect, it } from 'vitest'
import { compileAccess, effectiveAccess, LIMITS, queryPath } from '../src/index.ts'
import type { Access, QueryStep } from '../src/index.ts'
import { isShown } from '../src/access/query.ts'
import { as, change, DEFINITION, owner, person, role } from './support.ts'

const query = (
  access: Access,
  type: string,
  path: string,
  action: 'read' | 'export' = 'read',
): readonly QueryStep[] | null => {
  const grant = access.record(type, action)
  return grant && queryPath(access, grant, path)
}

/** type.path and the roles whose permits show it; the key of a linked record has no path. */
function steps(access: Access, type: string, path: string): string[] | null {
  const found = query(access, type, path)
  if (found === null) return null
  return found.map((s) => {
    const roles = s.grant?.permits.map((p) => p.role).join('+') ?? 'nobody'
    return `${s.type}.${s.path ?? '(key)'} ${roles}`
  })
}

const NUMBERED = { at: ['record_types', 'job', 'fields', 'crew', 'slots'], set: true }
const PLACES = compileAccess(change(DEFINITION, NUMBERED))
/** The same people where the places of the crew are numbered. */
const inPlaces = (roleKey: string): Access => effectiveAccess(PLACES, person([roleKey]))

describe('queryPath', () => {
  it('a field of the record itself', () => {
    expect(steps(as('sub'), 'job', 'note')).toEqual(['job.note sub'])
    expect(steps(as('sub'), 'job', 'job_state')).toEqual(['job.job_state sub'])
    expect(steps(as('sub'), 'job', 'job_state.label')).toEqual(['job.job_state sub'])
    expect(steps(as('sub'), 'job', 'k1.result')).toEqual(['job.checks.result sub'])
  })

  it('a hidden field, a field that spreads from one and an unknown name answer alike', () => {
    for (const path of ['cost', 'double_cost', 'ghost', 'k9.result', 'constructor', '', 'note.x'])
      expect(steps(as('sub'), 'job', path), path).toBeNull()
    expect(steps(as('lab'), 'job', 'created_at')).toBeNull()
    expect(steps(as('sub'), 'proof', 'proof_no')).toBeNull()
    expect(steps(as('linker'), 'job', 'job_no')).toBeNull()
  })

  it('needs the field in every permit, unless one that sees all records shows it', () => {
    // maker (own) shows note, viewer (all) does not: on other rows the order would give it away
    expect(steps(as('viewer', 'maker'), 'job', 'note')).toBeNull()
    expect(steps(as('viewer', 'maker'), 'job', 'cost')).toEqual(['job.cost maker+viewer'])
    // sub (own) hides cost, viewer (all) shows it on every row
    expect(steps(as('viewer', 'sub'), 'job', 'cost')).toEqual(['job.cost sub+viewer'])
  })

  it('a field some rows close is not offered to a narrow role', () => {
    expect(steps(as('sub'), 'sheet', 'scan')).toBeNull()
    expect(steps(as('sub'), 'sheet', 'sheet_no')).toEqual(['sheet.sheet_no sub'])
    expect(steps(as('boss'), 'sheet', 'scan')).toEqual(['sheet.scan boss'])
    // maker reads sheets through the same path; viewer sees them all
    expect(steps(as('sub', 'viewer'), 'sheet', 'scan')).toEqual(['sheet.scan viewer'])
  })

  it('a value through a link carries the grant of the target', () => {
    expect(steps(as('sub'), 'job', 'doc.title')).toEqual(['job.doc sub', 'doc.title sub'])
    expect(steps(inPlaces('sub'), 'job', 'crew[0].name')).toEqual([
      'job.crew sub',
      'person.name sub',
    ])
    expect(steps(as('sub'), 'sheet', 'jobs.doc.title')).toEqual([
      'sheet.jobs sub',
      'job.doc sub',
      'doc.title sub',
    ])
    expect(steps(as('sub'), 'sheet', 'jobs.cost')).toBeNull()
  })

  it('a path that ends on a link is asked by the key of the target', () => {
    expect(steps(as('sub'), 'job', 'doc')).toEqual(['job.doc sub', 'doc.(key) sub'])
    // lab reads no persons: every value is empty
    expect(steps(as('lab'), 'job', 'crew')).toEqual(['job.crew lab', 'person.(key) nobody'])
    expect(steps(as('lab'), 'job', 'crew.name')).toBeNull()
  })

  // İş 5 says where the value of such a rollup is kept; until then a filter by it would find no record at all, and one
  // for the empty ones every record
  it('a rollup whose value is a link is refused, alone and on the way to a field', () => {
    for (const access of [as('sub'), as('boss'), owner])
      for (const [type, path] of [
        ['person', 'last_doc'],
        ['person', 'last_doc.title'],
        ['person', 'last_doc[0]'],
        ['job', 'crew.last_doc'],
        ['job', 'crew[0].last_doc.title'],
      ] as const)
        expect(steps(access, type, path), path).toBeNull()
    // the links themselves are asked as before
    expect(steps(as('sub'), 'job', 'crew.name')).toEqual(['job.crew sub', 'person.name sub'])
  })

  it('narrows the target to the permits that show the field', () => {
    const compiled = compileAccess(
      change(
        DEFINITION,
        {
          at: ['roles', 'shows'],
          set: role({ party_scope: 'own', records: { job: ['read'], doc: ['read'] } }),
        },
        {
          at: ['roles', 'hides'],
          set: role({
            records: { job: ['read'], doc: ['read'] },
            hidden_fields: { doc: ['title'] },
          }),
        },
      ),
    )
    const access = effectiveAccess(compiled, person(['shows', 'hides']))
    expect(steps(access, 'job', 'doc.title')).toEqual(['job.doc hides+shows', 'doc.title shows'])
    expect(steps(access, 'job', 'doc')).toEqual(['job.doc hides+shows', 'doc.(key) hides+shows'])
    expect(steps(access, 'doc', 'title')).toBeNull()
  })

  it('keeps a step for every record of a link to its own type', () => {
    expect(steps(as('sub'), 'job', 'origin.origin.note')).toEqual([
      'job.origin sub',
      'job.origin sub',
      'job.note sub',
    ])
    expect(steps(as('sub'), 'job', 'origin.origin')).toEqual([
      'job.origin sub',
      'job.origin sub',
      'job.(key) sub',
    ])
    expect(steps(as('sub'), 'job', 'origin.origin.cost')).toBeNull()
  })

  // counted among all the links, the place of one that is seen would say how many are not (audit of 5-3b-1)
  it('a place of a link without numbers is asked by nobody, and is no column either', () => {
    for (const access of [as('sub'), as('boss'), owner]) {
      const grant = access.record('job', 'read')
      const sheets = access.record('sheet', 'read')
      if (grant === null || sheets === null) throw new Error('no grant')
      for (const path of ['crew[0]', 'crew[5]', 'crew[0].name', 'origin.crew[0].name']) {
        expect(steps(access, 'job', path), path).toBeNull()
        expect(isShown(access, grant, path), path).toBe(false)
        expect(access.compiled.typeAt('job', path), path).toBeUndefined()
      }
      expect(isShown(access, sheets, 'jobs[1]')).toBe(false)
      expect(isShown(access, grant, 'crew.name')).toBe(true)
    }
  })

  it('a place of a link without numbers is not asked past it either, whatever follows', () => {
    for (const path of ['jobs[1].origin.job_no', 'jobs[1].cost', 'jobs[1].origin.origin']) {
      expect(steps(owner, 'sheet', path.replace('[1]', '')), path).not.toBeNull()
      expect(steps(owner, 'sheet', path), path).toBeNull()
    }
  })

  it('a path goes through four links and no further', () => {
    const through = (links: number, rest = ''): string =>
      `${Array.from({ length: links }, () => 'origin').join('.')}${rest}`
    expect(LIMITS.pathLinks).toBe(4)
    for (const access of [as('sub'), owner]) {
      const grant = access.record('job', 'read')
      if (grant === null) throw new Error('no grant')
      for (const rest of ['', '.note']) {
        expect(steps(access, 'job', through(4, rest))).toHaveLength(5)
        expect(isShown(access, grant, through(4, rest))).toBe(true)
        expect(steps(access, 'job', through(5, rest))).toBeNull()
        expect(isShown(access, grant, through(5, rest))).toBe(false)
      }
    }
  })

  it('says which item and which place of a list is asked', () => {
    const places = (path: string): unknown =>
      query(inPlaces('boss'), 'job', path)?.map((s) => [s.path, s.item, s.index])
    expect(places('k1.result')).toEqual([['checks.result', 'k1', null]])
    expect(places('k2.result')).toEqual([['checks.result', 'k2', null]])
    expect(places('crew[1].name')).toEqual([
      ['crew', null, 1],
      ['name', null, null],
    ])
    expect(places('crew[0]')).toEqual([
      ['crew', null, 0],
      [null, null, null],
    ])
    expect(places('k1.by')).toEqual([
      ['checks.by', 'k1', null],
      [null, null, null],
    ])
    expect(places('{method}.result')).toBeUndefined()
  })

  // no list of a role names a place (the schema refuses it): the field is hidden with all of them
  it('a place is asked with the right to the whole field', () => {
    const records = { job: ['read'], person: ['read'] }
    const compiled = compileAccess(
      change(
        DEFINITION,
        NUMBERED,
        { at: ['roles', 'blind'], set: role({ records, hidden_fields: { job: ['crew'] } }) },
        { at: ['roles', 'nameless'], set: role({ records, hidden_fields: { person: ['name'] } }) },
      ),
    )
    const [blind, nameless] = ['blind', 'nameless'].map((key) =>
      effectiveAccess(compiled, person([key])),
    ) as [Access, Access]
    for (const path of ['crew', 'crew[0]', 'crew[1]', 'crew[0].name', 'crew.name'])
      expect(steps(blind, 'job', path), path).toBeNull()
    expect(steps(nameless, 'job', 'crew[0]')).toEqual(steps(nameless, 'job', 'crew'))
    expect(steps(nameless, 'job', 'crew[0]')).toHaveLength(2)
    expect(steps(nameless, 'job', 'crew[0].name')).toBeNull()
    // the lab sees the field and no person: neither a place nor what is in it says more than the whole field
    expect(steps(inPlaces('lab'), 'job', 'crew[1]')).toEqual([
      'job.crew lab',
      'person.(key) nobody',
    ])
    expect(steps(inPlaces('lab'), 'job', 'crew[1].name')).toBeNull()
  })

  it('an export is asked by the permits of the export, on the linked records too', () => {
    const records = { job: ['read', 'export'], doc: ['read'] }
    const compiled = compileAccess(
      change(
        DEFINITION,
        {
          at: ['roles', 'seer'],
          set: role({ records: { job: ['read'], doc: ['read', 'export'] } }),
        },
        { at: ['roles', 'taker'], set: role({ records, hidden_fields: { job: ['cost'] } }) },
      ),
    )
    const access = effectiveAccess(compiled, person(['seer', 'taker']))
    expect(query(access, 'job', 'cost')).toHaveLength(1)
    expect(query(access, 'job', 'cost', 'export')).toBeNull()
    expect(query(access, 'job', 'note', 'export')?.[0]?.grant?.permits.map((p) => p.role)).toEqual([
      'taker',
    ])
    // the cost of the origin is read by seer, who exports no jobs
    expect(query(access, 'job', 'origin.cost')).toHaveLength(2)
    expect(query(access, 'job', 'origin.cost', 'export')).toBeNull()
    expect(query(access, 'job', 'doc.title', 'export')).toHaveLength(2)
    const taker = effectiveAccess(compiled, person(['taker']))
    expect(query(taker, 'job', 'doc.title')).toHaveLength(2)
    expect(query(taker, 'job', 'doc.title', 'export')).toBeNull()
    expect(query(taker, 'job', 'doc', 'export')).toHaveLength(2)
    // the key at the end is asked with the marks of the export as well
    const key = query(access, 'job', 'doc', 'export')?.at(-1)
    expect(key?.grant).toBe(access.reference('doc', 'export'))
  })

  it('does not walk a link backwards', () => {
    expect(steps(as('boss'), 'job', 'call.jobs')).toBeNull()
    expect(steps(as('boss'), 'job', 'call.jobs.call_no')).toBeNull()
  })
})

/**
 * The made-up definition of the filter tests: that of ../support.ts with a way of every shape and roles that read every
 * type. The numbers in the comments are the places of the ways in the reach of a permit, which by-hand.ts relies on.
 */
import { compileAccess, effectiveAccess } from '../../src/index.ts'
import type { Access, AccessPerson, CompiledAccess } from '../../src/index.ts'
import { change, DEFINITION, person, role, US } from '../support.ts'

const label = { tr: 'x', en: 'x' }
const via = (type: string): string[] => ['record_types', type, 'party_access', 'via']
export const TYPES = ['job', 'call', 'sheet', 'person', 'card', 'doc', 'proof', 'spot'] as const
export type TypeName = (typeof TYPES)[number]

const reads = Object.fromEntries(TYPES.map((type) => [type, ['read', 'export']]))

const readsJobs = { job: reads['job'], call: reads['call'] }

export const FILTER_DEFINITION = change(
  DEFINITION,
  { at: ['record_types', 'card', 'fields', 'scan'], set: { type: 'file', label } },
  { at: ['record_types', 'person', 'fields', 'photo'], set: { type: 'file', label } },
  // sheet, own: owner 0, jobs 1 (whole), jobs.doc 2: two steps forwards, without a condition
  { at: via('sheet'), append: { link: ['jobs', 'doc'], party: 'holder', scopes: ['own'] } },
  // card, own: person 0, person and job 1; assigned: creator 0, an assignment 1, person and job 2
  {
    at: via('card'),
    append: {
      ...{ link: ['person', 'job.crew'], party: 'owner', scopes: ['own', 'assigned'] },
      whole: { fields: ['scan'], link: ['person', 'spot.person'], party: 'owner' },
    },
  },
  // person, own: owner 0, two steps backwards to a second party 1
  {
    at: via('person'),
    append: {
      ...{ link: ['job.crew', 'call.jobs'], party: 'receiver', scopes: ['own'] },
      whole: { fields: ['photo'], link: ['job.crew', 'call.jobs'], party: 'receiver' },
    },
  },
  // proof, own: 0
  {
    at: via('proof'),
    append: { link: ['doc.proofs', 'job.doc'], party: 'owner', scopes: ['own'] },
  },
  { at: ['roles', 'near'], set: role({ party_scope: 'own', records: reads }) },
  {
    at: ['roles', 'nearer'],
    set: role({ party_scope: 'own', records: reads, hidden_fields: { job: ['note'] } }),
  },
  {
    at: ['roles', 'far'],
    set: role({ party_scope: 'assigned', records: reads, hidden_fields: { job: ['fee'] } }),
  },
  {
    at: ['roles', 'all'],
    set: role({ records: reads, hidden_fields: { job: ['cost'], card: ['scan'] } }),
  },
  // read jobs and calls and nothing of the other types
  { at: ['roles', 'near_jobs'], set: role({ party_scope: 'own', records: readsJobs }) },
  { at: ['roles', 'all_jobs'], set: role({ records: readsJobs }) },
)

export const COMPILED: CompiledAccess = compileAccess(FILTER_DEFINITION)

export const access = (roleKeys: readonly string[], more: Partial<AccessPerson> = {}): Access =>
  effectiveAccess(COMPILED, person(roleKeys, { partyId: US, ...more }))

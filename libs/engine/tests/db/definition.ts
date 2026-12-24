/**
 * The made-up definition of the filter tests: that of ../support.ts with a way of every shape and roles that read every
 * type. The numbers in the comments are the places of the ways in the reach of a permit, which by-hand.ts relies on.
 */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { arr, entries, get, isObject, isString } from '@qualitek/definition/json'
import { compileAccess, effectiveAccess } from '../../src/index.ts'
import type { Access, AccessPerson, CompiledAccess } from '../../src/index.ts'
import { change, DEFINITION, person, role, US } from '../support.ts'

const via = (type: string): string[] => ['record_types', type, 'party_access', 'via']
export const TYPES = ['job', 'call', 'sheet', 'person', 'card', 'doc', 'proof', 'spot'] as const
export type TypeName = (typeof TYPES)[number]

const reads = Object.fromEntries(TYPES.map((type) => [type, ['read', 'export']]))

export const ASSIGNABLE = ['job', 'call', 'spot', 'person'] as const satisfies readonly TypeName[]
const gives = Object.fromEntries(
  TYPES.map((type) => [
    type,
    (ASSIGNABLE as readonly string[]).includes(type) ? ['read', 'assign'] : ['read'],
  ]),
)

const writes = Object.fromEntries(TYPES.map((type) => [type, ['read', 'update', 'delete']]))

const readsJobs = { job: reads['job'], call: reads['call'] }

/** 'job.crew.hours tr': what a name made of a path of the definition says, in each language. */
export const nameFor = (path: string): Readonly<Record<string, string>> => ({
  tr: `${path} tr`,
  en: `${path} en`,
})

/** With a name of its own for every field, part and option: one that is in an answer says what it is of. */
export function named(definition: JsonObject): JsonObject {
  const inside = (node: JsonValue | undefined, name: string, under: string): JsonObject => {
    const all = get(node, name)
    return all === undefined ? {} : { [name]: labelled(all, under) }
  }
  const labelled = (fields: JsonValue | undefined, under: string): JsonObject =>
    Object.fromEntries(
      entries(fields).map(([id, field]) => {
        const path = `${under}.${id}`
        const own = isObject(field) ? field : {}
        const parts = { ...inside(own, 'through', path), ...inside(own, 'columns', path) }
        return [id, { ...own, label: { ...nameFor(path) }, ...parts }]
      }),
    )
  const objectOf = (node: JsonValue): JsonObject => (isObject(node) ? node : {})
  const together = (all: readonly (readonly [string, JsonValue])[]): JsonObject =>
    Object.fromEntries(all)
  const types = entries(get(definition, 'record_types')).map(([type, def]) => {
    const groups = entries(get(def, 'field_groups')).map(
      ([id, group]) =>
        [id, { ...objectOf(group), ...inside(group, 'fields', `${type}.${id}`) }] as const,
    )
    const fields = labelled(get(def, 'fields'), type)
    const inGroups = groups.length === 0 ? {} : { field_groups: together(groups) }
    return [type, { ...objectOf(def), fields, ...inGroups }] as const
  })
  const lists = entries(get(definition, 'option_lists')).map(([id, list]) => {
    const items = arr(get(list, 'items')).map((item) => {
      const option = get(item, 'id')
      return { ...objectOf(item), label: { ...nameFor(isString(option) ? option : '') } }
    })
    return [id, { ...objectOf(list), items }] as const
  })
  const [record_types, option_lists] = [together(types), together(lists)]
  return { ...definition, record_types, option_lists }
}

export const FILTER_DEFINITION = change(
  named(DEFINITION),
  {
    at: ['record_types', 'card', 'fields', 'scan'],
    set: { type: 'file', label: nameFor('card.scan') },
  },
  {
    at: ['record_types', 'person', 'fields', 'photo'],
    set: { type: 'file', label: nameFor('person.photo') },
  },
  // call: a type with a second party that can be assigned too
  { at: ['record_types', 'call', 'party_access', 'assignable'], set: ['third_party'] },
  // person: one that is seen through given work and can be given itself
  { at: ['record_types', 'person', 'party_access', 'assignable'], set: ['third_party'] },
  // a second link between the same two types, and a link of a type to itself walked both ways: ways that differ in the
  // field alone, or in the direction alone, which must not be taken for one another where sets are shared
  {
    at: ['record_types', 'job', 'fields', 'draft'],
    set: { type: 'link', label: nameFor('job.draft'), to: 'doc' },
  },
  // doc, assigned: owner 0, creator 1, job.doc 2, job.draft 3
  { at: via('doc'), append: { link: ['job.draft'], assigned: true, scopes: ['assigned'] } },
  // job, assigned: owner 0, creator 1, assigned 2, origin 3, job.origin 4
  { at: via('job'), append: { link: ['origin'], assigned: true, scopes: ['assigned'] } },
  { at: via('job'), append: { link: ['job.origin'], assigned: true, scopes: ['assigned'] } },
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
  // give work, each within its scope
  { at: ['roles', 'near_gives'], set: role({ party_scope: 'own', records: gives }) },
  { at: ['roles', 'far_gives'], set: role({ party_scope: 'assigned', records: gives }) },
  { at: ['roles', 'all_gives'], set: role({ records: gives }) },
  // change and delete, each within its scope
  { at: ['roles', 'near_writes'], set: role({ party_scope: 'own', records: writes }) },
  { at: ['roles', 'far_writes'], set: role({ party_scope: 'assigned', records: writes }) },
  // told of less: lists of what is hidden and of what is shown, and a type seen only as the target of a link
  {
    at: ['roles', 'near_blind'],
    set: role({
      party_scope: 'own',
      records: reads,
      hidden_fields: {
        job: ['created_at', 'crew', 'readings.value', 'checks.reason'],
        sheet: ['jobs.outcome', 'created_at'],
        doc: ['title'],
      },
    }),
  },
  {
    at: ['roles', 'far_few'],
    set: role({
      party_scope: 'assigned',
      records: reads,
      visible_fields: {
        job: ['note', 'crew.remark', 'checks.result', 'readings.value'],
        sheet: ['jobs', 'scan'],
        person: ['photo', 'created_at'],
        card: ['person'],
      },
    }),
  },
  {
    at: ['roles', 'near_site'],
    set: role({ party_scope: 'own', modules: ['site'], records: reads }),
  },
  { at: ['roles', 'all_writes'], set: role({ records: writes }) },
  // read jobs and calls and nothing of the other types
  { at: ['roles', 'near_jobs'], set: role({ party_scope: 'own', records: readsJobs }) },
  { at: ['roles', 'all_jobs'], set: role({ records: readsJobs }) },
)

export const COMPILED: CompiledAccess = compileAccess(FILTER_DEFINITION)

export const access = (roleKeys: readonly string[], more: Partial<AccessPerson> = {}): Access =>
  effectiveAccess(COMPILED, person(roleKeys, { partyId: US, ...more }))

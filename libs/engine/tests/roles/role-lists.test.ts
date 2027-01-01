// The lists of roles are found in the schema, not in a table written by hand: a new one there fails these tests until the
// engine knows it (decision 0014 §12). Then every one of them is filled and has to show in accessDiff.
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { arr, entries, get, has, isObject, str } from '@qualitek/definition/json'
import { describe, expect, it } from 'vitest'
import { accessDiff, checkRoleRights, ROLE_LISTS, rolePlaces } from '../../src/index.ts'
import { compareVersions } from '../../src/roles/diff.ts'
import { roleVersion } from '../../src/roles/rights.ts'
import { readJson } from '../support.ts'
import { lines, manager, OWNER, ROLES_DEFINITION, VALID } from './support.ts'

const schema = readJson('schema', 'definition.schema.json') as JsonObject
const defs = schema['$defs'] as JsonObject
const defOf = (node: JsonValue): string | undefined =>
  /^#\/\$defs\/(\w+)$/u.exec(str(get(node, '$ref')) ?? '')?.[1]

interface Site {
  /** As in ROLE_LISTS: '*' for a key or an element. */
  readonly at: string
  readonly is: 'ids' | 'keys'
}

/** An id, or a choice of forms one of which is an id. */
function isId(node: JsonValue | undefined): boolean {
  if (node === undefined) return false
  const def = defOf(node)
  if (def === 'id') return true
  const forms = def === undefined ? node : defs[def]
  return ['oneOf', 'anyOf'].some((key) => arr(get(forms, key)).some((one) => defOf(one) === 'id'))
}

/** A field holds fields and a condition conditions, without end. Fields in a field are as deep as the validator goes. */
const tooDeep = (def: string, inside: readonly string[]): boolean =>
  def === 'field'
    ? inside.filter((name) => name === def).length > 1
    : inside.slice(inside.lastIndexOf('field') + 1).includes(def)

/**
 * Not looked into: a field that names a role is never archived (archived_field_kind), and who saw an archived field is a
 * record of that day. A removed role stays in it, or the removal could not be taken back (decision 0031, 6b-2 Adım 4).
 */
const ARCHIVE = 'archived_fields'

/** Every list of ids, and every object from ids to one of a few words, that a definition can hold. */
function sites(node: JsonValue, at: readonly string[], inside: readonly string[]): Site[] {
  if (!isObject(node)) return []
  const here = at.join('/')
  const def = defOf(node)
  if (def !== undefined && tooDeep(def, inside)) return []
  const deeper = def === undefined ? inside : [...inside, def]
  const own: Site[] =
    get(node, 'type') === 'array' && isId(get(node, 'items')) ? [{ at: here, is: 'ids' }] : []
  const values = get(node, 'additionalProperties')
  const keyed: Site[] =
    isId(get(node, 'propertyNames')) && has(values, 'enum') ? [{ at: here, is: 'keys' }] : []
  const parts = ['oneOf', 'anyOf', 'allOf'].flatMap((key) => arr(get(node, key)))
  const branches = ['if', 'then', 'else', 'not'].flatMap((key) => get(node, key) ?? [])
  return [
    ...own,
    ...keyed,
    ...(def === undefined ? [] : sites(defs[def] as JsonValue, at, deeper)),
    ...[...parts, ...branches].flatMap((part) => sites(part, at, deeper)),
    ...entries(get(node, 'properties')).flatMap(([k, v]) =>
      k === ARCHIVE ? [] : sites(v, [...at, k], deeper),
    ),
    ...[values, get(node, 'items')].flatMap((v) =>
      v === undefined ? [] : sites(v, [...at, '*'], deeper),
    ),
  ]
}

const found = [...new Map(sites(schema, [], []).map((site) => [site.at, site])).values()]

/** Lists of other things, each with what is in it. A place not named here has to be in ROLE_LISTS. */
const OTHER: Readonly<Record<string, string>> = {
  'modules/*/requires': 'modules',
  'modules/*/menu': 'views',
  'record_types/*/key': 'fields',
  'record_types/*/describe': 'fields',
  'record_types/*/decided_together/*': 'fields',
  'imports/*/open': 'fields',
  'workflows/*/steps/*/requires': 'steps',
  'workflows/*/states': 'states',
  'rules/*/lookup/match': 'fields',
  'views/*/imports': 'imports',
  'views/*/actions': 'actions',
  'views/*/layers': 'layers',
  'views/*/cards': 'metrics',
  'roles/*/modules': 'modules, in the role itself',
  'schedules/*/do/inputs': 'metrics',
  'data_sources/*/fields': 'fields',
  'views/*/columns/*/summary': 'fields',
  'views/*/extensions/*/fields': 'fields',
  'views/*/extensions/*/filters': 'fields',
}
/** Of every field, however deep: the options of a group it is for, and the columns a table adds up. */
const isOther = (at: string): boolean =>
  Object.hasOwn(OTHER, at) || (at.startsWith('record_types/') && /\/(only_for|summary)$/u.test(at))

const roleSites = found.filter(({ at }) => !isOther(at))

/** The definition with `value` at the site, in the first part that has it, or else in one made for it. */
function filled(
  node: JsonValue | undefined,
  parts: readonly string[],
  value: JsonValue,
): JsonValue {
  const [part, ...rest] = parts
  if (part === undefined) return value
  if (part !== '*') return { ...(node as JsonObject), [part]: filled(get(node, part), rest, value) }
  const has = (child: JsonValue): boolean =>
    rest[0] === undefined || get(child, rest[0]) !== undefined
  if (Array.isArray(node)) {
    const items = node as JsonValue[]
    const found = items.findIndex(has)
    const i = found < 0 ? items.findIndex(isObject) : found
    return items.map((item, k) => (k === i ? filled(item, rest, value) : item))
  }
  const key = entries(node).find(([, child]) => has(child))?.[0] ?? entries(node)[0]?.[0] ?? 'made'
  return { ...(node as JsonObject), [key]: filled(get(node, key), rest, value) }
}

describe('the lists of roles', () => {
  it('are the ones of the schema', () => {
    expect(VALID).toEqual([])
    expect(roleSites.map(({ at }) => at).sort()).toEqual(ROLE_LISTS.map(({ at }) => at).sort())
    expect(Object.keys(OTHER).filter((at) => !found.some((site) => site.at === at))).toEqual([])
    const keyed = roleSites.filter(({ is }) => is === 'keys').map(({ at }) => at)
    expect(keyed.sort()).toEqual(
      ROLE_LISTS.filter(({ kind }) => kind === 'point')
        .map(({ at }) => at)
        .sort(),
    )
  })

  it('have no neighbour that names one role by itself', () => {
    const text = JSON.stringify(schema)
    const keys = [...new Set([...text.matchAll(/"([a-z_]*role[a-z_]*)":/gu)].map(([, key]) => key))]
    const known = ROLE_LISTS.map(({ at }) => at.split('/').at(-1))
    // `role` is the part itself
    expect(keys.filter((key) => !known.includes(key))).toEqual(['role'])
  })

  // The list right is asked of every place the schema has, not of those the engine names.
  it.each(roleSites.map((site) => [site.at, site] as const))('%s', (at, { is }) => {
    const list = (...roles: string[]): JsonValue =>
      is === 'ids' ? roles : Object.fromEntries(roles.map((role) => [role, 'hold']))
    const [without, withIt] = [list('root'), list('root', 'helper')].map(
      (value) => filled(ROLES_DEFINITION, at.split('/'), value) as JsonObject,
    ) as [JsonObject, JsonObject]
    const listsIn = (d: JsonObject): number =>
      rolePlaces(d).filter(({ roles }) => roles.includes('helper')).length
    expect(listsIn(withIt)).toBe(listsIn(without) + 1)

    const [diff, ...others] = accessDiff(without, withIt)
    expect(others).toEqual([])
    expect(diff?.role).toBe('helper')
    expect(lines(diff?.gained ?? []).filter((right) => right.startsWith('list'))).toHaveLength(1)
    expect(lines(accessDiff(withIt, without)[0]?.lost ?? [])).toEqual(lines(diff?.gained ?? []))

    const comparison = compareVersions(roleVersion(without), roleVersion(withIt))
    expect(checkRoleRights(comparison, OWNER)).toBeNull()
    expect(checkRoleRights(comparison, manager('root'))).toBeNull()
    expect(checkRoleRights(comparison, manager('chief'))?.code).toBe('role_escalation')
    const back = compareVersions(roleVersion(withIt), roleVersion(without))
    expect(checkRoleRights(back, manager('chief'))).toBeNull()
  })
})

describe('the address of a list', () => {
  it('names elements by their id, or by their place when they have none', () => {
    const places = rolePlaces(ROLES_DEFINITION).filter(({ roles }) => roles.length > 0)
    expect(places.map(({ kind, at, roles }) => `${kind} ${at} ${roles.join(',')}`).sort()).toEqual(
      [
        'edit /record_types/doc/fields/title/editable_by chief,clerk',
        'edit /record_types/job/field_groups/checks/fields/reason/editable_by clerk,helper',
        'edit /record_types/job/fields/crew/through/hours/editable_by clerk,helper',
        'edit /record_types/job/fields/fee/editable_by boss,clerk',
        'edit /record_types/job/fields/readings/columns/point/editable_by clerk,chief',
        'person /record_types/job/fields/looked_by/roles clerk,chief',
        'person /record_types/job/fields/signed_by/roles clerk',
        'submit /workflows/job_flow/steps/open/submit_roles boss',
        'approve /workflows/job_flow/steps/open/approve_roles boss',
        'submit /workflows/job_flow/steps/close/submit_roles clerk,helper',
        'approve /workflows/job_flow/steps/close/approve_roles boss,helper',
        'point /workflows/job_flow/steps/close/points checker',
        'revoke /workflows/job_flow/revoke_roles boss,helper',
        'submit /workflows/call_flow/submit_roles boss',
        'submit /workflows/spot_flow/submit_roles boss',
        'submit /workflows/call_flow/states/closed/submit_roles clerk,boss',
        'approve /workflows/call_flow/states/closed/approve_roles boss',
        'move /workflows/call_flow/transitions/0/roles clerk,boss',
        'move /workflows/call_flow/transitions/1/roles boss',
        'point /workflows/inspection_plans/0/steps/open/points checker,lab',
        'notify /rules/late_job/do/0/notify/to helper',
        'notify /project/lists/told/roles clerk,helper',
      ].sort(),
    )
  })
})

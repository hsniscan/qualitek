/** The ways that open a record of a type to a narrow scope, read from the definition (decision 0014 §6, §7). */
import type { AccessModel } from '@qualitek/definition'
import { arr, get, isString, strings } from '@qualitek/definition/json'
import type { JsonValue } from '@qualitek/definition'
import { visiblePaths } from './hiding.ts'
import { without } from './sets.ts'
import type { AccessProblem, Holder, LinkStep, Reach, RecordAction, Way, Whole } from './types.ts'

type Maybe = JsonValue | undefined
export type NarrowScope = 'own' | 'assigned'

/**
 * Ways that make the record the party's own work. Linked and shared records are only read. 'assign' leaves out the
 * assignment as well: who was given a job does not pass it on.
 */
const WRITING: readonly Way['kind'][] = ['owner', 'second', 'creator', 'assigned']
const ASSIGNING: readonly Way['kind'][] = ['owner', 'second', 'creator']

export function reachFor(ways: readonly Way[], action: RecordAction): Reach {
  if (action === 'read' || action === 'export') return ways
  const kinds = action === 'assign' ? ASSIGNING : WRITING
  return ways.filter((w) => kinds.includes(w.kind))
}

/** The steps of a 'link', or undefined when one does not name a link field. */
function linkSteps(model: AccessModel, type: string, link: Maybe): LinkStep[] | undefined {
  const steps: LinkStep[] = []
  let from = type
  for (const step of strings(link)) {
    const dot = step.indexOf('.')
    const reverse = dot >= 0
    const owner = reverse ? step.slice(0, dot) : from
    const field = step.slice(dot + 1)
    const target = model.recordTypes.get(owner)?.fields.get(field)
    // a rollup can have a link as its value; only a link field itself is stored as links
    if (target?.kind !== 'link' || target.to === undefined || target.engineWritten) return undefined
    if (reverse && target.to !== from) return undefined
    const to = reverse ? owner : target.to
    steps.push({ from, field, reverse, to })
    from = to
  }
  return steps.length > 0 ? steps : undefined
}

function holderOf(model: AccessModel, type: string, node: Maybe): Holder | undefined {
  if (get(node, 'assigned') === true) return 'assigned'
  const party = get(node, 'party')
  const reached = model.recordTypes.get(type)
  if (!isString(party)) return undefined
  if (party === reached?.partyField) return 'owner'
  return party === reached?.secondField ? 'second' : undefined
}

interface Path {
  readonly link: readonly LinkStep[]
  readonly holder: Holder
}

function pathOf(model: AccessModel, type: string, node: Maybe): Path | undefined {
  const link = linkSteps(model, type, get(node, 'link'))
  const holder = link && holderOf(model, link.at(-1)?.to ?? type, node)
  return link !== undefined && holder !== undefined ? { link, holder } : undefined
}

function wholeOf(model: AccessModel, type: string, node: Maybe): Whole | undefined {
  const path = pathOf(model, type, node)
  const fields = strings(get(node, 'fields'))
  if (path === undefined || !fields.every((f) => model.knows(type, f))) return undefined
  const closed = (t: string, p: string): boolean =>
    t === type && (fields.includes(p) || fields.includes(p.split('.')[0] ?? p))
  const open = visiblePaths(model, type, closed, true)
  const all = visiblePaths(model, type, () => false, false)
  return { ...path, fields, closes: without(all, open) }
}

/** A path that cannot be read opens nothing: without its 'whole' it would open the file it protects. */
function viaOf(model: AccessModel, type: string, node: Maybe): Way | undefined {
  const path = pathOf(model, type, node)
  if (path === undefined) return undefined
  if (get(node, 'whole') === undefined) return { kind: 'via', ...path }
  const whole = wholeOf(model, type, get(node, 'whole'))
  return whole === undefined ? undefined : { kind: 'via', ...path, whole }
}

/** Being the second party of a record is not being assigned to it (§6): such a path is not one of that scope. */
const throughSecond = (way: Way): boolean =>
  way.kind === 'via' && (way.holder === 'second' || way.whole?.holder === 'second')

export interface TypeWays {
  /** The kinds of party a record of the type can be assigned to. */
  readonly assignable: readonly string[]
  readonly own: readonly Way[]
  readonly assigned: readonly Way[]
  readonly problems: readonly AccessProblem[]
}

/** The ways of a record type per narrow scope; `partyAccess` is its party_access. */
export function waysOf(model: AccessModel, type: string, partyAccess: Maybe): TypeWays {
  const { partyField, secondField } = model.recordTypes.get(type) ?? {}
  const owner: Way[] = partyField === undefined ? [] : [{ kind: 'owner' }]
  const second: Way[] = secondField === undefined ? [] : [{ kind: 'second' }]
  const assignable = strings(get(partyAccess, 'assignable'))
  const shared = get(partyAccess, 'shared')
  const paths = arr(get(partyAccess, 'via')).map((node, i) => {
    const written = strings(get(node, 'scopes'))
    const way = viaOf(model, type, node)
    const scopes = way && throughSecond(way) ? written.filter((s) => s !== 'assigned') : written
    const broken = way === undefined || scopes.length < written.length
    return { scopes, way, broken, where: `party_access.via[${String(i)}]` }
  })
  const openTo = (scope: NarrowScope): Way[] => [
    ...(partyField !== undefined && strings(get(shared, 'scopes')).includes(scope)
      ? [{ kind: 'shared' as const, ownerKinds: strings(get(shared, 'owner_kinds')) }]
      : []),
    ...paths.flatMap(({ scopes, way }) =>
      way !== undefined && scopes.includes(scope) ? [way] : [],
    ),
  ]
  return {
    assignable,
    own: [...owner, ...second, ...openTo('own')],
    // nor does its own second party field open a record to it
    assigned: [
      ...owner,
      { kind: 'creator' },
      ...(assignable.length > 0 ? [{ kind: 'assigned' as const }] : []),
      ...openTo('assigned'),
    ],
    problems: paths.flatMap(({ broken, where }) =>
      broken ? [{ kind: 'path_unresolved' as const, type, path: where }] : [],
    ),
  }
}

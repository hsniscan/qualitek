/**
 * The part of a definition the menu needs (decision 0017 §6), worked out once per version with the rest of the access
 * layer: the modules in their order, and for each tab what has to be open to the person who asks. menu.ts asks it.
 */
import { arr, entries, get, isObject, isString, strings } from '@qualitek/definition/json'
import type { AccessModel, JsonObject, JsonValue } from '@qualitek/definition'
import { isListable } from '../records/model/condition.ts'
import { conditionReader } from '../records/model/read-as.ts'
import { conditionPaths, filteredWorkflows } from './menu-filter.ts'
import { askedSteps } from './query.ts'
import type { CompiledAccess } from './types.ts'

type Maybe = JsonValue | undefined

/** A record type that has to be open, and the fields a list of it is filtered by: the person must be able to ask them. */
export interface ViewNeed {
  readonly type: string
  readonly fields: readonly string[]
}

export interface CompiledView {
  readonly id: string
  /** As in the definition, but for a table of step events: 'events'. */
  readonly type: string
  readonly label: JsonValue
  /** What the section is for, or null. */
  readonly description: JsonValue
  /**
   * How its types have to be open: as a list, filtered by its fields, or at least as the target of a link (decision
   * 0014 §4), where no field is asked.
   */
  readonly ask: 'record' | 'reference'
  /** Shown when everything in one of these is open. Never empty, and none of them is. */
  readonly anyOf: readonly (readonly ViewNeed[])[]
}

export interface CompiledModule {
  readonly id: string
  /** Its package when that is a line of work; null for a shared one. */
  readonly discipline: string | null
  readonly label: JsonValue
  readonly views: readonly CompiledView[]
}

export interface CompiledMenu {
  /** In the order of the menu. */
  readonly modules: readonly CompiledModule[]
  /** The packages that are a line of work, with their names. */
  readonly disciplines: ReadonlyMap<string, JsonValue>
}

/** Why a tab is hidden from everyone, or a part of it opens nothing. */
export type ViewFault =
  | 'unknown_view'
  | 'other_module'
  | 'no_name'
  | 'unknown_type'
  | 'unknown_part'
  | 'unknown_record_type'
  | 'unknown_workflow'
  | 'unreadable_filter'
  | 'unknown_field'
  | 'nothing_to_show'

// types, not interfaces: the caller lists what is in them for the log
export type MenuProblem =
  | { readonly kind: 'module_unresolved'; readonly module: string; readonly reason: 'no_name' }
  | ViewProblem
  /** One part of a tab that may well be shown for its other parts. */
  | (Omit<ViewProblem, 'kind'> & { readonly kind: 'view_part_unresolved'; readonly part: string })
type ViewProblem = {
  readonly kind: 'view_unresolved'
  readonly module: string
  readonly view: string
  readonly reason: ViewFault
}

/** The record type of the engine itself: what happened at the steps of a workflow. No role names it. */
const STEP_EVENT = 'step_event'

interface Context {
  readonly definition: JsonObject
  readonly compiled: Pick<CompiledAccess, 'types' | 'steps'>
  readonly conditionOf: ReturnType<typeof conditionReader>
}

type Needs = readonly ViewNeed[] | ViewFault
type Question = Pick<CompiledView, 'ask' | 'anyOf'>

/** The page refuses an answer in which a name is no text, so a part without one would take the whole page with it. */
function hasName(part: Maybe): boolean {
  return isText(get(part, 'label'))
}

function isText(label: Maybe): boolean {
  const texts = entries(label)
  return texts.length > 0 && texts.every(([, text]) => isString(text))
}

const partOf = ({ definition }: Context, part: string, id: Maybe): Maybe =>
  isString(id) ? get(get(definition, part), id) : undefined

function need({ compiled }: Context, type: Maybe, fields: readonly Maybe[]): ViewNeed | ViewFault {
  if (!isString(type) || !compiled.types.has(type)) return 'unknown_record_type'
  const paths = fields.filter(isString)
  const readable = paths.every((path) => askedSteps(compiled, type, path) !== null)
  return readable && paths.length === fields.length ? { type, fields: paths } : 'unreadable_filter'
}

/**
 * Step events are asked by the records they are about: those of the workflows the filter names, all of them.
 * `workflow` and `action` are no fields of such a record; what tells the most about it is its state.
 */
function eventNeeds(ctx: Context, where: Maybe): Needs {
  const found = filteredWorkflows(where).map((id) => {
    const workflow = partOf(ctx, 'workflows', id)
    if (workflow === undefined) return 'unknown_workflow'
    return need(ctx, get(workflow, 'record_type'), [get(workflow, 'state_field')])
  })
  if (found.length === 0) return 'unknown_workflow'
  return (
    found.find((one) => isString(one)) ?? found.filter((one): one is ViewNeed => !isString(one))
  )
}

const oneNeed = (found: ViewNeed | ViewFault): Needs => (isString(found) ? found : [found])

/** A table, a queue or a matrix. */
function listNeeds(ctx: Context, view: JsonValue): Needs {
  const [type, where] = [get(view, 'record_type'), get(view, 'where')]
  if (type === STEP_EVENT) return eventNeeds(ctx, where)
  const isQueue = get(view, 'type') === 'queue'
  const workflow = partOf(ctx, 'workflows', get(view, 'workflow'))
  if (workflow === undefined && (isQueue || type === undefined)) return 'unknown_workflow'
  const paths = where === undefined ? [] : conditionPaths(where)
  if (paths === null) return 'unreadable_filter'
  const state = isQueue ? [get(workflow, 'state_field')] : []
  const listed = type ?? get(workflow, 'record_type')
  const found = need(ctx, listed, [...paths, ...state])
  if (isString(found) || where === undefined) return oneNeed(found)
  // every opening of the table would end in an error
  return isListable(ctx.conditionOf(found.type, where)) ? [found] : 'unreadable_filter'
}

function metricNeeds(ctx: Context, part: JsonValue): Needs {
  const metric = partOf(ctx, 'metrics', get(part, 'metric'))
  if (metric === undefined) return 'unknown_part'
  if (get(metric, 'record_type') === STEP_EVENT) return eventNeeds(ctx, get(metric, 'where'))
  return oneNeed(need(ctx, get(metric, 'record_type'), []))
}

function layerNeeds(ctx: Context, id: JsonValue): Needs {
  const layer = arr(get(get(ctx.definition, 'scene'), 'layers')).find((l) => get(l, 'id') === id)
  if (layer === undefined) return 'unknown_part'
  return oneNeed(need(ctx, get(layer, 'target'), []))
}

/** What a dashboard or a scene is made of, by the id of the metric or layer; of another view nothing. */
function partsOf(ctx: Context, view: JsonValue): ReadonlyMap<Maybe, Needs> {
  const type = get(view, 'type')
  if (type === 'dashboard')
    return new Map(arr(get(view, 'parts')).map((p) => [get(p, 'metric'), metricNeeds(ctx, p)]))
  if (type === 'scene')
    return new Map(arr(get(view, 'layers')).map((id) => [id, layerNeeds(ctx, id)]))
  return new Map()
}

/** One of the parts is enough; a part that names nothing neither opens nor closes the tab. */
function anyPart(parts: ReadonlyMap<Maybe, Needs>): Question | ViewFault {
  const anyOf = [...parts.values()].filter((part): part is readonly ViewNeed[] => !isString(part))
  return anyOf.length > 0 ? { ask: 'reference', anyOf } : 'nothing_to_show'
}

function questionOf(ctx: Context, view: JsonValue): Question | ViewFault {
  switch (get(view, 'type')) {
    case 'grid':
    case 'queue':
    case 'matrix': {
      const needs = listNeeds(ctx, view)
      return isString(needs) ? needs : { ask: 'record', anyOf: [needs] }
    }
    case 'dashboard':
    case 'scene':
      return anyPart(partsOf(ctx, view))
    default:
      return 'unknown_type'
  }
}

function viewOf(ctx: Context, module: string, id: string): CompiledView | ViewFault {
  const view = partOf(ctx, 'views', id)
  if (view === undefined) return 'unknown_view'
  // its name could tell about a module that is closed
  if (get(view, 'module') !== module) return 'other_module'
  if (!hasName(view)) return 'no_name'
  const question = questionOf(ctx, view)
  if (isString(question)) return question
  const type = get(view, 'record_type') === STEP_EVENT ? 'events' : (get(view, 'type') as string)
  // a tab is not hidden for want of a description
  const written = get(view, 'description')
  const description = isText(written) ? (written ?? null) : null
  return { id, type, label: get(view, 'label') ?? null, description, ...question }
}

/** What is told about a tab: that it is hidden, and which of its parts open nothing. */
function viewProblems(
  ctx: Context,
  at: { readonly module: string; readonly view: string },
  found: CompiledView | ViewFault,
): readonly MenuProblem[] {
  const hidden = isString(found) ? [{ kind: 'view_unresolved' as const, ...at, reason: found }] : []
  // of a tab hidden for another reason the parts were not asked
  if (isString(found) && found !== 'nothing_to_show') return hidden
  const parts = [...partsOf(ctx, partOf(ctx, 'views', at.view) ?? null)]
  return [
    ...hidden,
    ...parts.flatMap(([id, needs]) => {
      const part = isString(id) ? id : ''
      return isString(needs)
        ? [{ kind: 'view_part_unresolved' as const, ...at, part, reason: needs }]
        : []
    }),
  ]
}

/** One without an order comes last; of the same order, by id: the keys of the definition have no order. */
function byOrder([a, left]: [string, JsonValue], [b, right]: [string, JsonValue]): number {
  const place = (module: JsonValue): number => {
    const order = get(module, 'order')
    return typeof order === 'number' ? order : Number.MAX_SAFE_INTEGER
  }
  return place(left) - place(right) || (a < b ? -1 : 1)
}

export function compileMenu(
  definition: JsonObject,
  model: AccessModel,
  compiled: Context['compiled'],
): { readonly menu: CompiledMenu; readonly problems: readonly MenuProblem[] } {
  const ctx: Context = { definition, compiled, conditionOf: conditionReader(definition, model) }
  const packages = entries(get(get(definition, 'project'), 'packages'))
  const disciplines = new Map(
    packages.flatMap(([id, p]) =>
      isObject(p) && get(p, 'kind') === 'discipline' ? [[id, get(p, 'label') ?? null]] : [],
    ),
  )
  const problems: MenuProblem[] = []
  const modules = entries(get(definition, 'modules'))
    .toSorted(byOrder)
    .flatMap(([module, def]): CompiledModule[] => {
      if (!hasName(def)) {
        problems.push({ kind: 'module_unresolved', module, reason: 'no_name' })
        return []
      }
      const views = strings(get(def, 'menu')).flatMap((view) => {
        const found = viewOf(ctx, module, view)
        problems.push(...viewProblems(ctx, { module, view }, found))
        return isString(found) ? [] : [found]
      })
      const inPackage = get(def, 'package')
      const discipline = isString(inPackage) && disciplines.has(inPackage) ? inPackage : null
      return [{ id: module, discipline, label: get(def, 'label') ?? null, views }]
    })
  return { menu: { modules, disciplines }, problems }
}

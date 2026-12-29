/**
 * Loading one package from its files (port of compose.py merge_fragment, module_file_order, load_package,
 * check_module_file, check_package). Pure: the files' text comes in a PackageSource.
 */
import { packageProblem } from '../errors.ts'
import type { DefinitionError } from '../errors.ts'
import { loadJsonText } from '../json/load.ts'
import type { FileText } from '../json/load.ts'
import { listOfStrings, pyStr, sortedStrings } from '../json/py.ts'
import { arr, entries, get, has, isObject, keys, obj } from '../json/value.ts'
import type { JsonObject, JsonValue, Maybe } from '../json/value.ts'
import { isInnerPart, iterParts } from '../ownership/parts.ts'
import { packageSchemaProblems } from '../schema/schema-errors.ts'

export const HEADER_FILE = 'package.json'
const MAP_SECTIONS = new Set([
  'modules',
  'option_lists',
  'record_types',
  'metrics',
  'views',
  'imports',
  'templates',
  'settings',
  'groupings',
  'lists',
  'roles',
])
const LIST_SECTIONS = new Set([
  'extend_record_types',
  'rules',
  'schedules',
  'data_sources',
  'extend_roles',
])
const NO_ORDER = 10 ** 6

/** A package folder's JSON files, as read by the caller. `folder` and each `path` are only used in messages. */
export type PackageSource =
  | { readonly id: string; readonly folder: string; readonly missing: true }
  | {
      readonly id: string
      readonly folder: string
      readonly missing?: false
      readonly files: readonly {
        readonly name: string
        readonly path: string
        readonly content: FileText
      }[]
    }

export interface Package {
  readonly id: string
  readonly content: JsonObject
}

export class ComposeError extends Error {
  override readonly name = 'ComposeError'
  readonly problems: readonly DefinitionError[]
  constructor(problems: readonly DefinitionError[]) {
    super(problems.map((p) => p.message).join('\n'))
    this.problems = problems
  }
}

/** Python read_json: the parsed value or a ComposeError with '<path>: invalid JSON (...)'. */
export function readJson(path: string, content: FileText): JsonValue {
  const r = loadJsonText(path, content)
  if (r.ok) return r.value
  throw new ComposeError([packageProblem(r.code, r.where, r.message)])
}

type Origin = Map<string, string>

function mergeFragment(
  acc: JsonObject,
  frag: JsonObject,
  origin: Origin,
  fname: string,
): [JsonObject, DefinitionError[]] {
  const out: Record<string, JsonValue> = { ...acc }
  const problems: DefinitionError[] = []
  for (const [key, value] of Object.entries(frag)) {
    if (key === 'package') {
      if (has(out, 'package')) {
        problems.push(
          packageProblem(
            'package.header_outside_header_file',
            fname,
            `'package' header may appear only in ${HEADER_FILE}`,
          ),
        )
      }
      out['package'] = value
    } else if (MAP_SECTIONS.has(key)) {
      const target: Record<string, JsonValue> = { ...obj(out[key]) }
      for (const [pid, part] of entries(value)) {
        if (has(target, pid)) {
          problems.push(
            packageProblem(
              'package.duplicate_part',
              fname,
              `${key}.${pid} already defined in ${origin.get(`${key}\u0000${pid}`) ?? 'None'}`,
            ),
          )
          continue
        }
        target[pid] = part
        origin.set(`${key}\u0000${pid}`, fname)
      }
      out[key] = target
    } else if (LIST_SECTIONS.has(key)) {
      out[key] = [...arr(out[key]), ...arr(value)]
    } else if (key === 'workflows') {
      out['workflows'] = mergeWorkflows(obj(out['workflows']), obj(value), origin, fname, problems)
    } else if (key === 'scene') {
      const scene: Record<string, JsonValue> = { ...obj(out['scene']) }
      for (const [sk, items] of entries(value)) {
        scene[sk] = Array.isArray(items) ? [...arr(scene[sk]), ...arr(items)] : items
      }
      out['scene'] = scene
    } else {
      problems.push(
        packageProblem('package.unknown_top_level_key', fname, `unknown top-level key '${key}'`),
      )
    }
  }
  return [out, problems]
}

function mergeWorkflows(
  base: JsonObject,
  value: JsonObject,
  origin: Origin,
  fname: string,
  problems: DefinitionError[],
): JsonObject {
  const target: Record<string, JsonValue> = { ...base }
  for (const [wid, wf] of Object.entries(value)) {
    if (wid === 'inspection_plans') {
      target['inspection_plans'] = [...arr(target['inspection_plans']), ...arr(wf)]
    } else if (has(target, wid)) {
      problems.push(
        packageProblem(
          'package.duplicate_part',
          fname,
          `workflows.${wid} already defined in ${origin.get(`workflows\u0000${wid}`) ?? 'None'}`,
        ),
      )
    } else {
      target[wid] = wf
      origin.set(`workflows\u0000${wid}`, fname)
    }
  }
  return target
}

function checkModuleFile(pid: string, name: string, frag: JsonObject): DefinitionError[] {
  const where = `${pid}/${name}`
  if (name === HEADER_FILE) {
    const extra = Object.keys(frag).filter((k) => !['package', 'roles', 'extend_roles'].includes(k))
    if (extra.length === 0) return []
    return [
      packageProblem(
        'package.header_file_content',
        where,
        `may hold only package, roles, extend_roles (found ${listOfStrings(sortedStrings(extra))})`,
      ),
    ]
  }
  const mid = name.slice(0, -5)
  const mods = keys(has(frag, 'modules') ? frag['modules'] : {})
  if (mods.length !== 1 || mods[0] !== mid) {
    return [
      packageProblem(
        'package.module_file_content',
        where,
        `must define exactly module '${mid}' (found ${listOfStrings(sortedStrings(mods))})`,
      ),
    ]
  }
  if (has(frag, 'package') || has(frag, 'roles') || has(frag, 'extend_roles')) {
    return [
      packageProblem(
        'package.module_file_header_parts',
        where,
        `package, roles and extend_roles belong in ${HEADER_FILE}`,
      ),
    ]
  }
  return []
}

/** Where a field or a list says it was added in a project (decision 0031 §3), at any depth, in the order of the ids. */
function customFields(node: Maybe, path: string): string[] {
  if (Array.isArray(node))
    return node.flatMap((item, i) => customFields(item as JsonValue, `${path}[${String(i)}]`))
  if (!isObject(node)) return []
  const own = get(node, 'custom') === true ? [path] : []
  const inner = sortedStrings(keys(node)).flatMap((key) =>
    customFields(get(node, key), `${path}.${key}`),
  )
  return [...own, ...inner]
}

function checkPackage(pid: string, pkg: JsonObject): DefinitionError[] {
  const problems: DefinitionError[] = []
  const at = `package '${pid}'`
  const hdr = obj(pkg['package'])
  if (get(hdr, 'id') !== pid)
    problems.push(
      packageProblem('package.header_id', at, `header id is '${pyStr(get(hdr, 'id'))}'`),
    )
  const mods = new Set(keys(pkg['modules']))
  for (const [mid, m] of entries(pkg['modules'])) {
    if (get(m, 'package') !== pid) {
      problems.push(
        packageProblem(
          'package.module_other_package',
          at,
          `module '${mid}' names package '${pyStr(get(m, 'package'))}'`,
        ),
      )
    }
  }
  for (const { part, sub } of iterParts(pkg)) {
    const mod = get(sub, 'module')
    if (!isInnerPart(part) && !(typeof mod === 'string' && mods.has(mod))) {
      problems.push(
        packageProblem(
          'package.part_other_module',
          at,
          `${part[0]}.${String(part[1])} names module '${pyStr(mod)}', not a module of this package`,
        ),
      )
    }
  }
  for (const [rid, role] of entries(pkg['roles'])) {
    if (get(role, 'package') !== pid) {
      problems.push(
        packageProblem(
          'package.role_other_package',
          at,
          `role '${rid}' names package '${pyStr(get(role, 'package'))}'`,
        ),
      )
    }
  }
  arr(pkg['extend_record_types']).forEach((ext, i) => {
    const m = get(ext, 'module')
    if (!(typeof m === 'string' && mods.has(m))) {
      problems.push(
        packageProblem(
          'package.extension_other_module',
          at,
          `extend_record_types[${String(i)}].module '${pyStr(m)}' is not a module of this package`,
        ),
      )
    }
  })
  for (const [section, what] of [
    ['record_types', 'field'],
    ['extend_record_types', 'field'],
    ['option_lists', 'list'],
  ] as const)
    for (const where of customFields(pkg[section], section))
      problems.push(
        packageProblem(
          'package.custom_field',
          at,
          `${where}: 'custom' marks a ${what} added in a project; a package cannot carry it`,
        ),
      )
  for (const [rt, r] of entries(pkg['record_types'])) {
    if (has(r, 'archived_fields'))
      problems.push(
        packageProblem(
          'package.archived_fields',
          at,
          `record_types.${rt}: 'archived_fields' holds fields removed in a project; a package cannot carry it`,
        ),
      )
    if (has(r, 'card_layout'))
      problems.push(
        packageProblem(
          'package.card_layout',
          at,
          `record_types.${rt}: 'card_layout' is how a card was arranged in a project; a package cannot carry it`,
        ),
      )
  }
  for (const [vid, v] of entries(pkg['views']))
    if (has(v, 'layout'))
      problems.push(
        packageProblem(
          'package.layout',
          at,
          `views.${vid}: 'layout' is how a table was arranged in a project; a package cannot carry it`,
        ),
      )
  return problems
}

function orderKey(frag: JsonValue): number {
  const mods = isObject(frag) ? get(frag, 'modules') : undefined
  if (!isObject(mods)) return NO_ORDER
  const orders = Object.values(mods)
    .filter(isObject)
    .map((m) => {
      const o = get(m, 'order')
      return typeof o === 'number' ? o : o === undefined ? NO_ORDER : Number(o)
    })
  return orders.length > 0 ? Math.min(...orders) : NO_ORDER
}

/** package.json first, then module files by the module's 'order', then by name. Throws on unreadable files. */
function moduleFileOrder(
  files: readonly { name: string; path: string; content: FileText }[],
): string[] {
  const keyed = files.map((f) => ({ name: f.name, key: orderKey(readJson(f.path, f.content)) }))
  return keyed
    .sort((a, b) => a.key - b.key || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .map((x) => x.name)
}

/** Load and check one package (Python load_package); throws ComposeError with every problem found. */
export function loadPackage(src: PackageSource): Package {
  const pid = src.id
  if (src.missing === true) {
    throw new ComposeError([
      packageProblem(
        'package.folder_missing',
        `package '${pid}'`,
        `folder ${src.folder} not found`,
      ),
    ])
  }
  const json = src.files.filter((f) => f.name.endsWith('.json'))
  const header = json.find((f) => f.name === HEADER_FILE)
  if (header === undefined) {
    throw new ComposeError([
      packageProblem(
        'package.header_missing',
        `package '${pid}'`,
        `${HEADER_FILE} missing in ${src.folder}`,
      ),
    ])
  }
  const others = json.filter((f) => f.name !== HEADER_FILE)
  const ordered = [HEADER_FILE, ...moduleFileOrder(others)]
  let merged: JsonObject = {}
  const origin: Origin = new Map()
  const problems: DefinitionError[] = []
  for (const name of ordered) {
    const file = json.find((f) => f.name === name)
    if (file === undefined) continue
    const frag = readJson(file.path, file.content)
    if (!isObject(frag)) {
      problems.push(
        packageProblem('package.file_not_object', `${pid}/${name}`, 'top level must be an object'),
      )
      continue
    }
    problems.push(...checkModuleFile(pid, name, frag))
    const [next, more] = mergeFragment(merged, frag, origin, `${pid}/${name}`)
    merged = next
    problems.push(...more)
  }
  for (const p of packageSchemaProblems(merged)) {
    problems.push(
      packageProblem(`package.schema.${p.keyword}`, `package '${pid}': ${p.loc}`, p.message),
    )
  }
  if (problems.length === 0) problems.push(...checkPackage(pid, merged))
  if (problems.length > 0) throw new ComposeError(problems)
  return { id: pid, content: merged }
}

/**
 * Compose one flat project definition from a project skeleton and packages (port of tools/compose.py, decision
 * 0002): package requires (missing, major version, cycle), parts copied in dependency order (id collision is an
 * error), extend_record_types (added fields get 'module'; views named in add_to_views / add_to_filters get an
 * 'extensions' entry), extend_roles (grants only added), project.packages. Pure: packages come as PackageSource.
 */
import { packageProblem } from '../errors.ts'
import type { DefinitionError } from '../errors.ts'
import { deepCopy, pick, withKeys } from '../json/copy.ts'
import { copyFloatMarks, isIntegralFloat, markFloats } from '../json/float-marks.ts'
import { listOfStrings, pyStr, sortedStrings, truthy } from '../json/py.ts'
import { arr, entries, get, has, isObject, isString, keys, obj } from '../json/value.ts'
import type { JsonArray, JsonObject, JsonValue } from '../json/value.ts'
import { ComposeError, loadPackage } from './package-load.ts'
import type { Package, PackageSource } from './package-load.ts'

const PROJECT_MAPS = ['settings', 'groupings', 'lists']
const DEFINITION_MAPS = [
  'modules',
  'option_lists',
  'record_types',
  'metrics',
  'views',
  'imports',
  'templates',
  'roles',
]
const ID_LISTS = ['rules', 'schedules', 'data_sources']
const SECTION_ORDER = [
  'schema_version',
  'project',
  'modules',
  'option_lists',
  'record_types',
  'workflows',
  'rules',
  'metrics',
  'views',
  'imports',
  'templates',
  'scene',
  'roles',
  'schedules',
  'data_sources',
]

type Owner = Map<string, string>
type Defn = Record<string, JsonValue>

function header(pkg: Package): JsonObject {
  return obj(pkg.content['package'])
}

function ownerKey(where: string, id: string): string {
  return `${where}\u0000${id}`
}

// ----------------------------------------------------------------------------- dependency order
function installOrder(
  packages: ReadonlyMap<string, Package>,
  requested: readonly string[],
): string[] {
  const problems: DefinitionError[] = []
  for (const pid of requested) {
    const pkg = packages.get(pid)
    if (pkg === undefined) continue
    for (const [dep, major] of entries(get(header(pkg), 'requires'))) {
      const other = packages.get(dep)
      if (other === undefined) {
        problems.push(
          packageProblem(
            'package.requirement_missing',
            '',
            `package '${pid}' requires '${dep}', which is not being installed`,
            { package: pid, requires: dep },
          ),
        )
      } else if (pyStr(get(header(other), 'version')).split('.')[0] !== major) {
        problems.push(
          packageProblem(
            'package.major_mismatch',
            '',
            `package '${pid}' requires '${dep}' major version ${pyStr(major)}, found ${pyStr(get(header(other), 'version'))}`,
            {
              package: pid,
              requires: dep,
              major: pyStr(major),
              found: pyStr(get(header(other), 'version')),
            },
          ),
        )
      }
    }
  }
  if (problems.length > 0) throw new ComposeError(problems)
  const order: string[] = []
  const state = new Map<string, number>()
  const visit = (pid: string, path: string[]): void => {
    if (state.get(pid) === 2) return
    if (state.get(pid) === 1) {
      const cycle = [...path.slice(path.indexOf(pid)), pid]
      throw new ComposeError([
        packageProblem(
          'package.dependency_cycle',
          '',
          `package dependency cycle: ${cycle.join(' -> ')}`,
        ),
      ])
    }
    state.set(pid, 1)
    const pkg = packages.get(pid)
    for (const dep of keys(get(pkg === undefined ? {} : header(pkg), 'requires')))
      visit(dep, [...path, pid])
    state.set(pid, 2)
    order.push(pid)
  }
  for (const pid of requested) visit(pid, [])
  return order
}

// ----------------------------------------------------------------------------- composition
function emptyDefinition(skeleton: JsonObject): Defn {
  const proj = obj(skeleton['project'])
  const scene = obj(skeleton['scene'])
  const sceneBase = pick(scene, (k) => k === 'origin' || k === 'ground')
  const out: Defn = {
    schema_version: has(skeleton, 'schema_version') ? (skeleton['schema_version'] ?? null) : 1,
    project: {
      name: proj['name'] ?? null,
      languages: [...arr(proj['languages'])],
      parties: deepCopy(has(proj, 'parties') ? (proj['parties'] ?? null) : []),
      packages: {},
      settings: {},
      groupings: {},
      lists: {},
    },
    modules: {},
    option_lists: {},
    record_types: {},
    workflows: {},
    rules: [],
    metrics: {},
    views: {},
    imports: {},
    templates: {},
    scene: {
      ...Object.fromEntries(Object.entries(sceneBase).map(([k, x]) => [k, deepCopy(x)])),
      sources: [],
      layers: [],
    },
    roles: {},
    schedules: [],
    data_sources: [],
  }
  if (isIntegralFloat(skeleton, 'schema_version')) markFloats(out, new Set(['schema_version']))
  copyFloatMarks(sceneBase, obj(out['scene']))
  return out
}

/** The id_collision problem. Every id already installed has an owner today; the undefined case is type safety only. */
function idCollision(
  where: string,
  id: string,
  pid: string,
  installedBy: string | undefined,
): DefinitionError {
  return packageProblem(
    'package.id_collision',
    '',
    `id collision: ${where}.${id} from package '${pid}' already installed by package '${installedBy ?? 'None'}'`,
    { section: where, id, package: pid, ...(installedBy === undefined ? {} : { installedBy }) },
  )
}

function addMap(
  target: JsonValue | undefined,
  items: JsonValue | undefined,
  where: string,
  owner: Owner,
  pid: string,
): [JsonObject, DefinitionError[]] {
  const out: Record<string, JsonValue> = { ...obj(target) }
  const problems: DefinitionError[] = []
  for (const [xid, part] of entries(items)) {
    if (has(out, xid)) {
      problems.push(idCollision(where, xid, pid, owner.get(ownerKey(where, xid))))
      continue
    }
    out[xid] = deepCopy(part)
    owner.set(ownerKey(where, xid), pid)
  }
  return [out, problems]
}

function addList(
  target: JsonValue | undefined,
  items: JsonValue | undefined,
  where: string,
  owner: Owner,
  pid: string,
): [JsonArray, DefinitionError[]] {
  const out: JsonValue[] = [...arr(target)]
  const problems: DefinitionError[] = []
  for (const part of arr(items)) {
    const xid = get(part, 'id')
    if (xid !== undefined && xid !== null) {
      const k = ownerKey(where, pyStr(xid))
      if (owner.has(k)) {
        problems.push(idCollision(where, pyStr(xid), pid, owner.get(k)))
        continue
      }
      owner.set(k, pid)
    }
    out.push(deepCopy(part))
  }
  return [out, problems]
}

function installParts(defn: Defn, pkg: Package, owner: Owner): [Defn, DefinitionError[]] {
  const c = pkg.content
  const problems: DefinitionError[] = []
  const out: Defn = { ...defn }
  const project: Record<string, JsonValue> = { ...obj(defn['project']) }
  const scene: Record<string, JsonValue> = { ...obj(defn['scene']) }
  copyFloatMarks(obj(defn['scene']), scene)
  const add = <T>(r: [T, DefinitionError[]]): T => {
    problems.push(...r[1])
    return r[0]
  }
  for (const sec of DEFINITION_MAPS) out[sec] = add(addMap(out[sec], c[sec], sec, owner, pkg.id))
  for (const sec of PROJECT_MAPS)
    project[sec] = add(addMap(project[sec], c[sec], `project.${sec}`, owner, pkg.id))
  const wfs = Object.fromEntries(entries(c['workflows']).filter(([k]) => k !== 'inspection_plans'))
  const plans = get(c['workflows'], 'inspection_plans')
  const baseWf = Object.fromEntries(
    entries(out['workflows']).filter(([k]) => k !== 'inspection_plans'),
  )
  const mergedWf = add(addMap(baseWf, wfs, 'workflows', owner, pkg.id))
  const mergedPlans = add(
    addList(
      get(out['workflows'], 'inspection_plans'),
      plans,
      'workflows.inspection_plans',
      owner,
      pkg.id,
    ),
  )
  out['workflows'] = {
    ...mergedWf,
    ...(mergedPlans.length > 0 ? { inspection_plans: mergedPlans } : {}),
  }
  for (const sec of ID_LISTS) out[sec] = add(addList(out[sec], c[sec], sec, owner, pkg.id))
  for (const sk of ['sources', 'layers']) {
    scene[sk] = add(addList(scene[sk], get(c['scene'], sk), `scene.${sk}`, owner, pkg.id))
  }
  const hdr = header(pkg)
  project['packages'] = {
    ...obj(project['packages']),
    [pkg.id]: {
      version: hdr['version'] ?? null,
      kind: hdr['kind'] ?? null,
      label: deepCopy(hdr['label'] ?? null),
      requires: { ...obj(hdr['requires']) },
    },
  }
  out['project'] = project
  out['scene'] = scene
  return [out, problems]
}

function fieldWithModule(field: JsonValue, module: string): JsonObject {
  let out: Record<string, JsonValue> = {}
  for (const [k, x] of entries(field)) {
    if (k === 'module') continue
    out[k] = deepCopy(x)
    if (k === 'label') out['module'] = module
  }
  if (!has(out, 'module')) out = { module, ...out }
  if (isObject(field)) copyFloatMarks(field, out)
  return out
}

function viewExtension(
  view: JsonObject,
  module: string,
  fields: readonly JsonValue[],
  filters: readonly JsonValue[],
): JsonObject {
  const list = arr(view['extensions']).map((e) => ({ ...obj(e) }))
  let f = [...fields]
  let fl = [...filters]
  const last = list.at(-1)
  if (last !== undefined && last['module'] === module) {
    list.pop()
    f = [...arr(last['fields']), ...f]
    fl = [...arr(last['filters']), ...fl]
  }
  const entry: JsonObject = { module, fields: f, ...(fl.length > 0 ? { filters: fl } : {}) }
  return withKeys(view, { extensions: [...list, entry] })
}

function addFieldsToViews(
  w: string,
  views: JsonObject,
  ext: JsonObject,
): [JsonObject, DefinitionError[]] {
  const out: Record<string, JsonValue> = { ...views }
  const problems: DefinitionError[] = []
  const fields = keys(ext['fields'])
  const inViews = arr(ext['add_to_views'])
  const inFilters = arr(ext['add_to_filters'])
  for (const vid of inFilters.filter((x) => !inViews.includes(x))) {
    problems.push(
      packageProblem(
        'package.filter_view_not_in_views',
        w,
        `add_to_filters view '${pyStr(vid)}' must also be listed in add_to_views`,
      ),
    )
  }
  for (const vid of inViews) {
    const id = pyStr(vid)
    const view = isString(vid) && has(out, vid) ? out[vid] : undefined
    if (view === undefined || view === null) {
      problems.push(
        packageProblem(
          'package.extension_unknown_view',
          w,
          `add_to_views names unknown view '${id}'`,
        ),
      )
    } else if (get(view, 'record_type') !== ext['record_type']) {
      problems.push(
        packageProblem(
          'package.extension_view_record_type',
          w,
          `add_to_views: view '${id}' shows '${pyStr(get(view, 'record_type'))}', not '${pyStr(ext['record_type'])}'`,
        ),
      )
    } else if (!['grid', 'form', 'detail'].includes(pyStr(get(view, 'type')))) {
      problems.push(
        packageProblem(
          'package.extension_view_type',
          w,
          `add_to_views: view '${id}' of type '${pyStr(get(view, 'type'))}' cannot take added fields`,
        ),
      )
    } else if (inFilters.includes(vid) && get(view, 'type') !== 'grid') {
      problems.push(
        packageProblem(
          'package.extension_filter_view_type',
          w,
          `add_to_filters needs a grid view, '${id}' is '${pyStr(get(view, 'type'))}'`,
        ),
      )
    } else {
      out[id] = viewExtension(
        obj(view),
        pyStr(ext['module']),
        fields,
        inFilters.includes(vid) ? fields : [],
      )
    }
  }
  return [out, problems]
}

function applyRecordExtensions(defn: Defn, pkg: Package): [Defn, DefinitionError[]] {
  const problems: DefinitionError[] = []
  const rts: Record<string, JsonValue> = { ...obj(defn['record_types']) }
  let views: JsonObject = obj(defn['views'])
  const modules = obj(defn['modules'])
  const allowed = new Set([pkg.id, ...keys(get(header(pkg), 'requires'))])
  arr(pkg.content['extend_record_types']).forEach((extValue, i) => {
    const ext = obj(extValue)
    const w = `package '${pkg.id}': extend_record_types[${String(i)}]`
    const rt = pyStr(ext['record_type'])
    const mid = pyStr(ext['module'])
    if (!has(rts, rt)) {
      problems.push(
        packageProblem(
          'package.extension_unknown_record_type',
          w,
          `record type '${rt}' is not installed`,
        ),
      )
      return
    }
    const rtModule = pyStr(get(rts[rt], 'module'))
    const rtPkg = get(modules[rtModule], 'package')
    if (!(isString(rtPkg) && allowed.has(rtPkg))) {
      problems.push(
        packageProblem(
          'package.extension_not_required',
          w,
          `record type '${rt}' belongs to package '${pyStr(rtPkg)}', which '${pkg.id}' does not require`,
        ),
      )
      return
    }
    if (!arr(get(modules[mid], 'requires')).includes(rtModule)) {
      problems.push(
        packageProblem(
          'package.extension_module_requires',
          w,
          `module '${mid}' extends '${rt}' of module '${rtModule}' without requiring it`,
        ),
      )
    }
    const existing = new Set([
      ...keys(get(rts[rt], 'fields')),
      ...keys(get(rts[rt], 'field_groups')),
    ])
    const clash = sortedStrings(keys(ext['fields']).filter((f) => existing.has(f)))
    if (clash.length > 0) {
      problems.push(
        packageProblem(
          'package.extension_field_exists',
          w,
          `fields ${listOfStrings(clash)} already exist on '${rt}' (extensions may only add)`,
          { package: pkg.id, recordType: rt, fields: clash },
        ),
      )
      return
    }
    const added = Object.fromEntries(
      entries(ext['fields']).map(([f, fd]) => [f, fieldWithModule(fd, mid)]),
    )
    const newFields = { ...obj(get(rts[rt], 'fields')), ...added }
    copyFloatMarks(obj(get(rts[rt], 'fields')), newFields)
    rts[rt] = withKeys(obj(rts[rt]), { fields: newFields })
    const [nextViews, more] = addFieldsToViews(w, views, ext)
    views = nextViews
    problems.push(...more)
  })
  return [{ ...defn, record_types: rts, views }, problems]
}

function hiddenFieldProblems(
  w: string,
  defn: Defn,
  hidden: JsonValue | undefined,
  own: ReadonlySet<string>,
): DefinitionError[] {
  const out: DefinitionError[] = []
  for (const [rt, fields] of entries(hidden)) {
    const r = get(defn['record_types'], rt)
    if (r === undefined || r === null) {
      out.push(
        packageProblem(
          'package.hidden_unknown_record_type',
          w,
          `hidden_fields names unknown record type '${rt}'`,
        ),
      )
      continue
    }
    for (const f of arr(fields)) {
      const fd = isString(f) ? get(get(r, 'fields'), f) : undefined
      const ownerModule =
        fd !== undefined && fd !== null && has(fd, 'module') ? get(fd, 'module') : get(r, 'module')
      if (fd === undefined || fd === null || !(isString(ownerModule) && own.has(ownerModule))) {
        out.push(
          packageProblem(
            'package.hidden_field_not_owned',
            w,
            `hidden field '${rt}.${pyStr(f)}' is not a field owned by this package`,
          ),
        )
      }
    }
  }
  return out
}

function appendNew(base: JsonValue | undefined, more: JsonValue | undefined): JsonValue[] {
  const list = [...arr(base)]
  return [...list, ...arr(more).filter((x) => !list.includes(x))]
}

function extendRole(role: JsonObject, ext: JsonObject): JsonObject {
  const records: Record<string, JsonValue> = Object.fromEntries(
    entries(role['records']).map(([k, x]) => [k, [...arr(x)]]),
  )
  for (const [rt, perms] of entries(ext['records'])) records[rt] = appendNew(records[rt], perms)
  const changes: Record<string, JsonValue> = {
    modules: appendNew(role['modules'], ext['modules']),
    records,
  }
  if (truthy(ext['hidden_fields'])) {
    const hidden: Record<string, JsonValue> = Object.fromEntries(
      entries(role['hidden_fields']).map(([k, x]) => [k, [...arr(x)]]),
    )
    for (const [rt, fl] of entries(ext['hidden_fields'])) hidden[rt] = appendNew(hidden[rt], fl)
    changes['hidden_fields'] = hidden
  }
  return withKeys(role, changes)
}

function applyRoleExtensions(defn: Defn, pkg: Package): [Defn, DefinitionError[]] {
  const problems: DefinitionError[] = []
  const roles: Record<string, JsonValue> = { ...obj(defn['roles']) }
  const own = new Set(keys(pkg.content['modules']))
  const ownRts = new Set(
    entries(defn['record_types'])
      .filter(([, r]) => own.has(pyStr(get(r, 'module'))))
      .map(([rt]) => rt),
  )
  const requires = new Set(keys(get(header(pkg), 'requires')))
  for (const [i, extValue] of arr(pkg.content['extend_roles']).entries()) {
    const ext = obj(extValue)
    const rid = pyStr(ext['role'])
    const w = `package '${pkg.id}': extend_roles[${String(i)}] (${rid})`
    const role = has(roles, rid) ? roles[rid] : undefined
    if (role === undefined || role === null) {
      problems.push(
        packageProblem('package.role_extension_unknown_role', w, 'role is not installed'),
      )
      continue
    }
    const rolePkg = get(role, 'package')
    if (!(isString(rolePkg) && requires.has(rolePkg))) {
      problems.push(
        packageProblem(
          'package.role_extension_not_required',
          w,
          `role belongs to package '${pyStr(rolePkg)}', which '${pkg.id}' does not require`,
        ),
      )
      continue
    }
    const badM = sortedStrings(
      arr(ext['modules'])
        .map(pyStr)
        .filter((m) => !own.has(m)),
      true,
    )
    const badR = sortedStrings(
      keys(ext['records']).filter((r) => !ownRts.has(r)),
      true,
    )
    if (badM.length > 0)
      problems.push(
        packageProblem(
          'package.role_extension_foreign_modules',
          w,
          `modules ${listOfStrings(badM)} are not modules of '${pkg.id}'`,
        ),
      )
    if (badR.length > 0)
      problems.push(
        packageProblem(
          'package.role_extension_foreign_records',
          w,
          `records ${listOfStrings(badR)} are not record types of '${pkg.id}'`,
        ),
      )
    problems.push(...hiddenFieldProblems(w, defn, ext['hidden_fields'], own))
    if (badM.length > 0 || badR.length > 0) continue
    roles[rid] = extendRole(obj(role), ext)
  }
  return [{ ...defn, roles }, problems]
}

function finish(defn: Defn): JsonObject {
  const proj = pick(
    obj(defn['project']),
    (k) => truthy(get(defn['project'], k)) || ['settings', 'parties', 'packages'].includes(k),
  )
  const out: Defn = { ...defn, project: proj }
  const result: Record<string, JsonValue> = {}
  for (const k of SECTION_ORDER) if (has(out, k)) result[k] = out[k] ?? null
  copyFloatMarks(defn, result)
  return result
}

/**
 * Compose the definition. `sources` gives the files of every requested package (in request order).
 * Throws ComposeError with every problem found (package loading problems of all packages together).
 */
export function composeProject(
  skeleton: JsonObject,
  sources: readonly PackageSource[],
): JsonObject {
  const problems: DefinitionError[] = []
  const packages = new Map<string, Package>()
  for (const src of sources) {
    try {
      packages.set(src.id, loadPackage(src))
    } catch (e) {
      if (!(e instanceof ComposeError)) throw e
      problems.push(...e.problems)
    }
  }
  if (problems.length > 0) throw new ComposeError(problems)
  const order = installOrder(
    packages,
    sources.map((s) => s.id),
  )
  let defn = emptyDefinition(skeleton)
  const owner: Owner = new Map()
  for (const pid of order) {
    const pkg = packages.get(pid)
    if (pkg === undefined) continue
    const [next, p] = installParts(defn, pkg, owner)
    defn = next
    problems.push(...p)
  }
  if (problems.length > 0) throw new ComposeError(problems)
  for (const pid of order) {
    const pkg = packages.get(pid)
    if (pkg === undefined) continue
    const [a, p1] = applyRecordExtensions(defn, pkg)
    const [b, p2] = applyRoleExtensions(a, pkg)
    defn = b
    problems.push(...p1, ...p2)
  }
  if (problems.length > 0) throw new ComposeError(problems)
  return finish(defn)
}

/** Problems of a project skeleton file (Python check_skeleton); `path` is used in the messages. */
export function checkSkeleton(sk: JsonValue, path: string): DefinitionError[] {
  if (!isObject(sk))
    return [packageProblem('skeleton.not_object', path, 'top level must be an object')]
  const problems: DefinitionError[] = []
  const proj = sk['project']
  if (!isObject(proj) || !truthy(proj['name']) || !truthy(proj['languages'])) {
    problems.push(
      packageProblem('skeleton.project', path, 'project.name and project.languages are required'),
    )
  }
  const pk = sk['packages']
  if (!Array.isArray(pk) || pk.length === 0 || !arr(pk).every(isString)) {
    problems.push(
      packageProblem(
        'skeleton.packages',
        path,
        "'packages' must be a non-empty list of package ids",
      ),
    )
  } else if (new Set(arr(pk)).size !== pk.length) {
    problems.push(
      packageProblem('skeleton.packages_twice', path, "'packages' lists a package twice"),
    )
  }
  const extra = Object.keys(sk).filter(
    (k) => !['schema_version', 'project', 'scene', 'packages'].includes(k),
  )
  if (extra.length > 0)
    problems.push(
      packageProblem(
        'skeleton.unknown_keys',
        path,
        `unknown top-level keys ${listOfStrings(sortedStrings(extra))}`,
      ),
    )
  if (isObject(proj)) {
    const bad = Object.keys(proj).filter((k) => !['name', 'languages', 'parties'].includes(k))
    if (bad.length > 0)
      problems.push(
        packageProblem(
          'skeleton.project_keys',
          path,
          `project may hold only name, languages, parties (found ${listOfStrings(sortedStrings(bad))})`,
        ),
      )
  }
  const scene = sk['scene']
  if (isObject(scene) && Object.keys(scene).some((k) => k !== 'origin' && k !== 'ground')) {
    problems.push(
      packageProblem('skeleton.scene_keys', path, 'scene may hold only origin and ground'),
    )
  }
  return problems
}

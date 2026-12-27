/**
 * Ownership and reference-direction checks of a composed definition (port of tools/ownership.py, decision 0002):
 * ownership of every part, menus, step forms, module requires, view extensions, the module reference rule (from
 * the validator's reference notes plus the id references found in each part's own keys), role references across
 * packages, project.packages requires, and duplicate ids.
 */
import { listOfStrings, pyStr, sortedStrings } from '../json/py.ts'
import { arr, entries, get, has, isObject, isString, keys, obj, strings } from '../json/value.ts'
import type { JsonObject, JsonValue } from '../json/value.ts'
import { workflowFieldModule } from '../validator/model.ts'
import { err } from '../validator/state.ts'
import type { Ref as NoteRef, State } from '../validator/state.ts'
import { matchField, rowFields } from '../validator/lookups.ts'
import { badIdMessage, badIds, duplicateIds } from './id-checks.ts'
import { isInnerPart, iterParts, partKey, partWhere } from './parts.ts'
import type { Part } from './parts.ts'

/** A reference: [kind, ...ids]; kinds are those of the notes plus the id kinds below and 'step'. */
type Ref = readonly [string, ...string[]]

const MENU_VIEW_TYPES = ['grid', 'queue', 'dashboard', 'matrix', 'scene']
const SECTION_OF_KIND: Readonly<Record<string, string>> = {
  rt: 'record_types',
  ol: 'option_lists',
  wf: 'workflows',
  view: 'views',
  metric: 'metrics',
  tpl: 'templates',
  imp: 'imports',
  rule: 'rules',
  setting: 'settings',
  grouping: 'groupings',
  list: 'lists',
  source: 'scene_sources',
  layer: 'scene_layers',
}
const KIND_LABEL: Readonly<Record<string, string>> = {
  rt: 'record type',
  field: 'field',
  ol: 'option list',
  wf: 'workflow',
  view: 'view',
  metric: 'metric',
  tpl: 'template',
  imp: 'import',
  rule: 'rule',
  setting: 'setting',
  grouping: 'grouping',
  list: 'recipient list',
  source: 'scene source',
  layer: 'scene layer',
  role: 'role',
  step: 'workflow step',
}
const ID_KEYS: readonly (readonly [string, ReadonlySet<string>])[] = [
  [
    'rt',
    new Set([
      'record_type',
      'related',
      'archive_to',
      'table',
      'create',
      'assign',
      'output',
      'parent',
      'target',
    ]),
  ],
  ['ol', new Set(['options', 'repeat_over', 'over', 'reason_list'])],
  ['wf', new Set(['workflow', 'queue'])],
  ['view', new Set(['form'])],
  ['metric', new Set(['metric', 'cards', 'inputs'])],
  ['tpl', new Set(['template'])],
  ['imp', new Set(['imports'])],
  ['rule', new Set(['actions', 'rule'])],
  ['layer', new Set(['layers', 'default_layer'])],
]
const ID_PREFIXES: readonly (readonly [string, string])[] = [
  ['settings.', 'setting'],
  ['lists.', 'list'],
  ['grouping:', 'grouping'],
  ['template:', 'tpl'],
  ['metric:', 'metric'],
]

type Ids = Readonly<Record<string, ReadonlySet<string>>>

/** Map a validator location ('views.ncr_grid.columns[3]') to the part that owns it. */
export function whereToPart(where: string): Part | undefined {
  const s = where.split(/[.[\]]+/).filter((x) => x !== '')
  const [a, b, c, d] = s
  if (a === undefined || b === undefined) return undefined
  if (a === 'record_types') {
    if (c === 'party_access' && d === 'via' && s[4] !== undefined) return ['via', b, Number(s[4])]
    return s.length >= 4 && ['fields', 'field_groups', 'archived_fields'].includes(c ?? '')
      ? ['field', b, d ?? '']
      : ['record_types', b]
  }
  if (a === 'workflows' && b === 'inspection_plans') {
    return c !== undefined && /^\d+$/.test(c) ? ['inspection_plans', Number(c)] : undefined
  }
  if (a === 'project') {
    return c !== undefined && ['settings', 'groupings', 'lists'].includes(b) ? [b, c] : undefined
  }
  if (a === 'scene') return c !== undefined ? [`scene_${b}`, c] : undefined
  return [a, b]
}

function idRefs(node: JsonValue, ids: Ids, key: string | undefined, out: Ref[]): void {
  if (isObject(node)) {
    const to = get(node, 'to')
    if (get(node, 'type') === 'link' && isString(to) && ids['rt']?.has(to) === true)
      out.push(['rt', to])
    for (const [k, x] of Object.entries(node)) idRefs(x, ids, k, out)
  } else if (Array.isArray(node)) {
    for (const x of node as readonly JsonValue[]) idRefs(x, ids, key, out)
  } else if (isString(node)) {
    for (const [prefix, kind] of ID_PREFIXES) {
      if (node.startsWith(prefix) && ids[kind]?.has(node.slice(prefix.length)) === true) {
        out.push([kind, node.slice(prefix.length)])
      }
    }
    for (const [kind, names] of ID_KEYS) {
      if (key !== undefined && names.has(key) && ids[kind]?.has(node) === true)
        out.push([kind, node])
    }
  }
}

/** Field names the base checks look up directly on a known record type (not through resolve()). */
function directFieldRefs(part: Part, sub: JsonValue): Ref[] {
  const out: Ref[] = []
  if (part[0] === 'record_types') {
    const rt = String(part[1])
    const names: JsonValue[] = [
      ...arr(get(sub, 'key')),
      get(sub, 'party_field') ?? null,
      get(get(sub, 'party_access'), 'field') ?? null,
      ...Object.values(obj(get(sub, 'measures'))).filter(isString),
    ]
    for (const f of names)
      if (f !== null && f !== '' && f !== false && f !== 0) out.push(['field', rt, pyStr(f)])
  } else if (part[0] === 'rules') {
    out.push(...ruleFieldRefs(obj(sub)))
  } else if (part[0] === 'data_sources') {
    for (const f of arr(get(sub, 'fields')))
      out.push(['field', pyStr(get(sub, 'record_type')), pyStr(f)])
  }
  return out
}

function ruleFieldRefs(rule: JsonObject): Ref[] {
  const out: Ref[] = []
  const rt = pyStr(get(rule, 'record_type'))
  const lookup = obj(get(rule, 'lookup'))
  for (const m of arr(get(lookup, 'match'))) {
    const table = pyStr(get(lookup, 'table'))
    out.push(['field', rt, matchField(m)])
    out.push(...rowFields(m).map((f): Ref => ['field', table, f]))
  }
  const ef = get(rule, 'exception_field')
  if (isString(ef) && ef !== '') out.push(['field', rt, ef])
  for (const a of arr(get(rule, 'do'))) {
    const collect = get(a, 'collect')
    if (isString(collect) && collect !== '') out.push(['field', pyStr(get(a, 'create')), collect])
    for (const k of ['source_field', 'target_field']) {
      const name = get(a, k)
      if (isString(name) && name !== '') out.push(['field', pyStr(get(a, 'assign')), name])
    }
  }
  return out
}

/** A literal compared with step_event.workflow / step_event.step names a workflow / a workflow step. */
function literalRef(ref: NoteRef): Ref | undefined {
  if (ref[0] !== 'literal') return ref
  const [, rt, field, value] = ref
  if (rt === 'step_event' && field === 'workflow') return ['wf', value]
  if (rt === 'step_event' && field === 'step') return ['step', value]
  return undefined
}

export function findCycle(graph: ReadonlyMap<string, readonly string[]>): string[] | undefined {
  const state = new Map<string, number>()
  const visit = (n: string, path: string[]): string[] | undefined => {
    if (state.get(n) === 1) return [...path.slice(path.indexOf(n)), n]
    if (state.get(n) === 2 || !graph.has(n)) return undefined
    state.set(n, 1)
    for (const m of graph.get(n) ?? []) {
      const found = visit(m, [...path, n])
      if (found) return found
    }
    state.set(n, 2)
    return undefined
  }
  for (const n of sortedStrings(graph.keys())) {
    const found = visit(n, [])
    if (found) return found
  }
  return undefined
}

class Ownership {
  readonly v: State
  readonly modules: JsonObject
  readonly packages: JsonObject
  readonly partModule: Map<string, JsonValue | undefined>

  constructor(v: State) {
    this.v = v
    this.modules = obj(get(v.d, 'modules'))
    this.packages = obj(get(get(v.d, 'project'), 'packages'))
    this.partModule = new Map()
    for (const { part, sub } of iterParts(v.d)) {
      const m =
        part[0] === 'field'
          ? this.fieldModule(String(part[1]), String(part[2]))
          : part[0] === 'via'
            ? (get(sub, 'module') ?? this.rtModule(String(part[1])))
            : isObject(sub)
              ? get(sub, 'module')
              : undefined
      this.partModule.set(partKey(part), m)
    }
  }

  rtModule(rt: string): JsonValue | undefined {
    return get(get(get(this.v.d, 'record_types'), rt), 'module')
  }

  fieldModule(rt: string, key: string): JsonValue | undefined {
    const r = get(get(this.v.d, 'record_types'), rt)
    if (r === undefined) return undefined
    const fd = get(get(r, 'fields'), key) ?? get(get(get(r, 'archived_fields'), key), 'field')
    if (fd !== undefined && fd !== null)
      return has(fd, 'module') ? get(fd, 'module') : get(r, 'module')
    // else a field group or an engine field of every record type
    return workflowFieldModule(this.v.workflows, rt, key) ?? get(r, 'module')
  }

  /** Location of a part; an archived field is not among the fields. */
  whereOf(part: Part): string {
    const [kind, rt, name] = part.map(String)
    const r = get(get(this.v.d, 'record_types'), rt ?? '')
    const isIn = (section: string): boolean => has(get(r, section) ?? {}, name ?? '')
    const isArchived = kind === 'field' && isIn('archived_fields')
    return isArchived && !isIn('fields') && !isIn('field_groups')
      ? `record_types.${String(rt)}.archived_fields.${String(name)}`
      : partWhere(part)
  }

  targetModule(ref: Ref): JsonValue | undefined {
    if (ref[0] === 'field') return this.fieldModule(ref[1] ?? '', ref[2] ?? '')
    if (ref[0] === 'rt') return this.rtModule(ref[1] ?? '')
    const sec = SECTION_OF_KIND[ref[0]]
    return sec !== undefined ? this.partModule.get(partKey([sec, ref[1] ?? ''])) : undefined
  }

  packageOf(module: JsonValue | undefined): JsonValue | undefined {
    return isString(module) && module !== '' ? get(get(this.modules, module), 'package') : undefined
  }

  packageRequires(pkg: JsonValue | undefined): Set<string> {
    return isString(pkg) && pkg !== ''
      ? new Set(keys(get(get(this.packages, pkg), 'requires')))
      : new Set()
  }

  packageAllows(pkg: JsonValue | undefined, target: JsonValue | undefined): boolean {
    return pkg === target || (isString(target) && this.packageRequires(pkg).has(target))
  }

  moduleRequires(mod: string): JsonValue[] {
    return [...arr(get(get(this.modules, mod), 'requires'))]
  }

  ids(): Ids {
    const d = this.v.d
    const p = obj(get(d, 'project'))
    const sceneIds = (sec: string): Set<string> =>
      new Set(arr(get(get(d, 'scene'), sec)).map((x) => pyStr(get(x, 'id'))))
    return {
      rt: new Set(keys(get(d, 'record_types'))),
      ol: new Set(keys(this.v.options)),
      wf: new Set(keys(this.v.workflows)),
      view: new Set(keys(this.v.views)),
      metric: new Set(keys(this.v.metrics)),
      tpl: new Set(keys(this.v.templates)),
      imp: new Set(keys(get(d, 'imports'))),
      rule: new Set([...this.v.rules.keys()].map((k) => pyStr(k))),
      setting: new Set(keys(this.v.settings)),
      grouping: new Set(keys(get(p, 'groupings'))),
      list: new Set(keys(get(p, 'lists'))),
      source: sceneIds('sources'),
      layer: sceneIds('layers'),
    }
  }

  run(): void {
    this.checkPackages()
    this.checkOwnership()
    this.checkMenus()
    this.checkModuleRequires()
    this.checkViewExtensions()
    this.checkStepForms()
    this.checkReferences()
    for (const [where, dup] of duplicateIds(this.v.d)) {
      err(this.v, where, 'duplicate_id', `duplicate id(s) ${listOfStrings(dup)}`)
    }
    for (const [where, id] of badIds(this.v.d)) {
      err(this.v, where, 'bad_id_chars', badIdMessage(id))
    }
  }

  checkPackages(): void {
    for (const [pid, info] of entries(this.packages)) {
      for (const [dep, major] of entries(get(info, 'requires'))) {
        const w = `project.packages.${pid}.requires`
        if (!has(this.packages, dep)) {
          err(
            this.v,
            w,
            'package_requirement_missing',
            `package '${pid}' requires '${dep}', which is not installed`,
          )
          continue
        }
        const version = get(get(this.packages, dep), 'version')
        if (pyStr(version ?? '').split('.')[0] !== major) {
          err(
            this.v,
            w,
            'package_major_mismatch',
            `package '${pid}' requires '${dep}' major version ${pyStr(major)}, installed ${pyStr(version)}`,
          )
        }
      }
    }
    const graph = new Map(entries(this.packages).map(([p, i]) => [p, keys(get(i, 'requires'))]))
    const cycle = findCycle(graph)
    if (cycle)
      err(
        this.v,
        'project.packages',
        'package_cycle',
        `package requires cycle: ${cycle.join(' -> ')}`,
      )
  }

  checkOwnership(): void {
    for (const [mid, m] of entries(this.modules)) {
      const pkg = get(m, 'package')
      if (!(isString(pkg) && has(this.packages, pkg))) {
        err(
          this.v,
          `modules.${mid}.package`,
          'module_package_not_installed',
          `module '${mid}' names package '${pyStr(pkg)}', which is not in project.packages`,
        )
      }
    }
    for (const [rid, r] of entries(this.v.roles)) {
      const pkg = get(r, 'package')
      if (pkg === undefined) continue // made in the project (decision 0014)
      if (!(isString(pkg) && has(this.packages, pkg))) {
        err(
          this.v,
          `roles.${rid}.package`,
          'role_package_not_installed',
          `role '${rid}' names package '${pyStr(pkg)}', which is not in project.packages`,
        )
      }
    }
    for (const { part, sub } of iterParts(this.v.d)) this.checkPartOwner(part, sub)
  }

  checkPartOwner(part: Part, sub: JsonValue): void {
    const mod = isObject(sub) ? get(sub, 'module') : undefined
    const w = `${this.whereOf(part)}.module`
    if (!isInnerPart(part)) {
      if (!(isString(mod) && has(this.modules, mod)))
        err(this.v, w, 'part_unknown_module', `part names unknown module '${pyStr(mod)}'`)
      return
    }
    if (mod === undefined || mod === null) return
    const rtMod = this.rtModule(String(part[1]))
    const [kind, what] = part[0] === 'via' ? ['via', 'path'] : ['field', 'field']
    if (!(isString(mod) && has(this.modules, mod))) {
      err(this.v, w, `${kind}_unknown_module`, `${what} names unknown module '${pyStr(mod)}'`)
    } else if (mod === rtMod) {
      err(
        this.v,
        w,
        `${kind}_names_own_module`,
        `${what} names its own record type's module '${mod}'; only a ${what} added by another module carries 'module'`,
      )
    } else if (!this.moduleRequires(mod).includes(rtMod ?? null)) {
      err(
        this.v,
        w,
        `${kind}_module_missing_requires`,
        `${what} added by module '${mod}' to record type '${String(part[1])}' of module '${pyStr(rtMod)}', which '${mod}' does not require`,
      )
    }
  }

  checkMenus(): void {
    for (const [mid, m] of entries(this.modules)) {
      arr(get(m, 'menu')).forEach((vid, i) => {
        if (!(isString(vid) && has(this.v.views, vid))) return
        const view = this.v.views[vid]
        const owner = get(view, 'module')
        const vtype = get(view, 'type')
        const w = `modules.${mid}.menu[${String(i)}]`
        if (owner !== mid)
          err(
            this.v,
            w,
            'menu_view_other_module',
            `menu entry '${vid}' is a view owned by module '${pyStr(owner)}', not by '${mid}'`,
          )
        if (!(isString(vtype) && MENU_VIEW_TYPES.includes(vtype))) {
          err(
            this.v,
            w,
            'menu_view_type',
            `menu entry '${vid}' is a ${pyStr(vtype)} view; a menu holds only ${MENU_VIEW_TYPES.join(', ')} views`,
          )
        }
      })
    }
  }

  /** Decision 0003 §5: a step's form view belongs to the workflow's module. */
  checkStepForms(): void {
    for (const [wid, wf] of Object.entries(this.v.workflows)) {
      for (const step of arr(get(wf, 'steps'))) {
        const form = get(step, 'form')
        if (!(isString(form) && has(this.v.views, form))) continue
        const owner = get(this.v.views[form], 'module')
        if (owner !== get(wf, 'module')) {
          err(
            this.v,
            `workflows.${wid}.steps.${pyStr(get(step, 'id'))}.form`,
            'step_form_other_module',
            `step form '${form}' belongs to module '${pyStr(owner)}', not to the workflow's module '${pyStr(get(wf, 'module'))}'`,
          )
        }
      }
    }
  }

  checkViewExtensions(): void {
    for (const [vid, view] of Object.entries(this.v.views)) {
      arr(get(view, 'extensions')).forEach((ext, i) => {
        this.checkViewExtension(`views.${vid}.extensions[${String(i)}]`, obj(view), obj(ext))
      })
    }
  }

  checkViewExtension(w: string, view: JsonObject, ext: JsonObject): void {
    const mod = get(ext, 'module')
    const vmod = get(view, 'module')
    const rt = get(view, 'record_type')
    if (!(isString(mod) && has(this.modules, mod))) {
      err(
        this.v,
        `${w}.module`,
        'extension_unknown_module',
        `view extension names unknown module '${pyStr(mod)}'`,
      )
      return
    }
    if (mod === vmod || !this.moduleRequires(mod).includes(vmod ?? null)) {
      err(
        this.v,
        `${w}.module`,
        'extension_module_requires',
        `view extension module '${mod}' must be another module that requires the view's module '${pyStr(vmod)}'`,
      )
    }
    if (arr(get(ext, 'filters')).length > 0 && get(view, 'type') !== 'grid') {
      err(
        this.v,
        `${w}.filters`,
        'extension_filters_on_non_grid',
        `filters can be added only to grid views, not to a ${pyStr(get(view, 'type'))} view`,
      )
    }
    const fields = obj(get(get(get(this.v.d, 'record_types'), isString(rt) ? rt : ''), 'fields'))
    const own = arr(get(ext, 'fields'))
    const names = [...own, ...arr(get(ext, 'filters')).filter((x) => !own.includes(x))]
    for (const f of names) {
      if (!(isString(f) && has(fields, f))) {
        err(
          this.v,
          w,
          'extension_unknown_field',
          `'${pyStr(f)}' is not a field of the view's record type '${pyStr(rt)}'`,
        )
      } else if (get(fields[f], 'module') !== mod) {
        err(
          this.v,
          w,
          'extension_field_other_module',
          `field '${pyStr(rt)}.${f}' is not owned by the extension's module '${mod}'`,
        )
      }
    }
  }

  checkModuleRequires(): void {
    for (const [mid, m] of entries(this.modules)) {
      const pkg = get(m, 'package')
      for (const dep of arr(get(m, 'requires'))) {
        const w = `modules.${mid}.requires`
        if (!(isString(dep) && has(this.modules, dep)))
          err(this.v, w, 'unknown_module', `unknown module '${pyStr(dep)}'`)
        else if (dep === mid)
          err(this.v, w, 'module_requires_itself', 'a module cannot require itself')
        else if (!this.packageAllows(pkg, this.packageOf(dep))) {
          err(
            this.v,
            w,
            'module_requires_against_package',
            `module '${mid}' (package '${pyStr(pkg)}') requires '${dep}' of package '${pyStr(this.packageOf(dep))}', which package '${pyStr(pkg)}' does not require`,
          )
        }
      }
    }
  }

  allRefs(): { where: string; part: Part; ref: Ref }[] {
    const out: { where: string; part: Part; ref: Ref }[] = []
    for (const n of this.v.notes) {
      const part = whereToPart(n.where)
      if (part === undefined || part[0] === 'roles' || part[0] === 'modules') continue
      const ref = literalRef(n.ref)
      if (ref !== undefined) out.push({ where: n.where, part, ref })
    }
    const ids = this.ids()
    for (const { part, sub } of iterParts(this.v.d)) {
      const refs: Ref[] = []
      idRefs(sub, ids, undefined, refs)
      refs.push(...directFieldRefs(part, sub))
      for (const ref of refs) out.push({ where: this.whereOf(part), part, ref })
    }
    return out
  }

  checkReferences(): void {
    const seen = new Set<string>()
    for (const { where, part, ref } of this.allRefs()) {
      const k = JSON.stringify([part, ref])
      if (seen.has(k)) continue
      seen.add(k)
      const src = this.partModule.get(partKey(part))
      if (!(isString(src) && has(this.modules, src))) continue
      if (ref[0] === 'role') this.checkRoleRef(where, src, ref[1] ?? '')
      else if (ref[0] === 'step') this.checkStepRef(where, src, ref[1] ?? '')
      else this.checkPartRef(where, src, ref)
    }
  }

  checkPartRef(where: string, src: string, ref: Ref): void {
    const dst = this.targetModule(ref)
    if (dst === undefined || dst === null || dst === src || this.moduleRequires(src).includes(dst))
      return
    const what = `${KIND_LABEL[ref[0]] ?? ref[0]} '${ref.slice(1).join('.')}'`
    const sp = this.packageOf(src)
    const dp = this.packageOf(dst)
    if (!this.packageAllows(sp, dp)) {
      err(
        this.v,
        where,
        'reference_against_package',
        `module '${src}' (package '${pyStr(sp)}') references ${what} of module '${pyStr(dst)}' (package '${pyStr(dp)}'): package '${pyStr(sp)}' does not require package '${pyStr(dp)}'`,
      )
    } else {
      err(
        this.v,
        where,
        'reference_outside_requires',
        `module '${src}' references ${what} of module '${pyStr(dst)}', which is not in its requires`,
      )
    }
  }

  /** A step id compared with step_event.step: some workflow with that step must be visible to the module. */
  checkStepRef(where: string, src: string, step: string): void {
    const owners = new Set<string>()
    for (const wf of Object.values(this.v.workflows)) {
      const steps = arr(get(wf, 'steps')).map((s) => get(s, 'id'))
      const m = get(wf, 'module')
      if (steps.includes(step) && m !== undefined && m !== null) owners.add(pyStr(m))
    }
    const sorted = sortedStrings(owners)
    const allowed = new Set([src, ...strings(get(get(this.modules, src), 'requires'))])
    if (sorted.length > 0 && !sorted.some((o) => allowed.has(o))) {
      err(
        this.v,
        where,
        'reference_step_outside_requires',
        `module '${src}' references workflow step '${step}', which only workflows of module(s) ${listOfStrings(sorted)} have; none is '${src}' or in its requires`,
      )
    }
  }

  checkRoleRef(where: string, src: string, role: string): void {
    const rp = get(get(this.v.roles, role), 'package')
    const sp = this.packageOf(src)
    if (rp !== undefined && rp !== null && !this.packageAllows(sp, rp)) {
      err(
        this.v,
        where,
        'role_reference_against_package',
        `module '${src}' (package '${pyStr(sp)}') references role '${role}' of package '${pyStr(rp)}', which package '${pyStr(sp)}' does not require`,
      )
    }
  }
}

/** Run the decision-0002 checks on a state whose base checks have run (they produce the reference notes). */
export function checkOwnership(v: State): void {
  new Ownership(v).run()
}

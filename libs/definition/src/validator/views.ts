/** Views (port of check_views, check_columns, check_group_column, check_frozen, check_not_actor). */
import { listOfStrings, pyStr, sortedStrings, truthy } from '../json/py.ts'
import { arr, get, has, isObject, isString, obj, strings } from '../json/value.ts'
import type { JsonObject, JsonValue, Maybe } from '../json/value.ts'
import { checkNewRow } from './cell-entry.ts'
import { checkCondition } from './conditions.ts'
import { checkFolded } from './folded.ts'
import { checkListCondition } from './list-conditions.ts'
import { isActor } from './model.ts'
import { checkReadsAs } from './reads-as.ts'
import { resolve, ResolveError, quietResolve, resolveShown, tryResolve } from './resolve.ts'
import type { RtArg } from './resolve.ts'
import { err, note } from './state.ts'
import type { State } from './state.ts'

export function checkColumns(v: State, w: string, rt: RtArg, cols: Maybe): void {
  for (const c of arr(cols)) {
    if (isObject(c)) {
      checkGroupColumn(v, w, rt, c)
    } else if (isString(c) && c.startsWith('group:')) {
      const parts = c.split(':')
      const gname = parts[1] ?? ''
      const group = isString(rt) ? v.groups.get(rt)?.get(gname) : undefined
      if (group === undefined) {
        err(v, w, 'unknown_field_group', `unknown field group '${gname}' on '${pyStr(rt)}'`)
      } else {
        note(v, w, ['field', pyStr(rt), gname])
        if (parts.length === 3 && !group.items.has(parts[2] ?? '')) {
          err(v, w, 'unknown_group_item', `'${parts[2] ?? ''}' is not an item of group '${gname}'`)
        }
      }
    } else {
      resolveShown(v, w, rt, pyStr(c))
    }
  }
}

/** One place of a field of the record itself; past the link ('welders[0].name') it is only read. */
const PLACE = /^([^.[]+)\[\d+\]$/u

/** In a list that is typed into, each place stands once: not twice, and not beside the whole field. */
export function checkPlacesOnce(v: State, w: string, cols: readonly JsonValue[]): void {
  const plain = cols.filter(isString)
  const places = plain.filter((c) => PLACE.test(c))
  for (const c of new Set(places)) {
    const name = PLACE.exec(c)?.[1] ?? ''
    if (plain.includes(name)) {
      const message = `'${name}' is listed both as a whole and by place ('${c}')`
      err(v, w, 'place_beside_whole', message)
    }
    if (places.filter((other) => other === c).length > 1)
      err(v, w, 'place_twice', `place '${c}' is listed twice`)
  }
}

/** Decision 0003 §2: {group, summary}; each summary field exists for every item of the group. */
function checkGroupColumn(v: State, w: string, rt: RtArg, c: JsonObject): void {
  const g = get(c, 'group')
  const gd = isString(rt) && isString(g) ? v.groups.get(rt)?.get(g) : undefined
  if (gd === undefined || !isString(g)) {
    err(v, w, 'unknown_field_group', `unknown field group '${pyStr(g)}' on '${pyStr(rt)}'`)
    return
  }
  note(v, w, ['field', pyStr(rt), g])
  for (const f of arr(get(c, 'summary'))) {
    const fdef = isString(f) && has(gd.fields, f) ? gd.fields[f] : undefined
    if (fdef === undefined) {
      err(
        v,
        w,
        'summary_field_unknown',
        `summary field '${pyStr(f)}' is not a field of group '${g}'`,
      )
      continue
    }
    const onlyFor = strings(get(fdef, 'only_for'))
    if (truthy(get(fdef, 'only_for')) && ![...gd.items].every((i) => onlyFor.includes(i))) {
      err(
        v,
        w,
        'summary_field_only_for',
        `summary field '${pyStr(f)}' of group '${g}' exists only for ${listOfStrings(sortedStrings(onlyFor))}, not for every item`,
      )
    }
  }
}

function checkFrozen(v: State, w: string, view: JsonObject): void {
  const frozen = arr(get(view, 'frozen'))
  const cols = strings(get(view, 'columns'))
  for (const f of frozen) {
    if (!(isString(f) && cols.includes(f))) {
      err(
        v,
        `${w}.frozen`,
        'frozen_not_a_column',
        `frozen column '${pyStr(f)}' is not in the view's columns`,
      )
    }
  }
  if (new Set(frozen.map((x) => JSON.stringify(x))).size !== frozen.length) {
    err(v, `${w}.frozen`, 'frozen_twice', 'a column is frozen twice')
  }
}

/** Engine actor fields are read-only: not in form inputs, queue editable columns, imports or rule 'set'. */
function checkNotActor(v: State, w: string, rt: RtArg, paths: Maybe, what: string): void {
  for (const p of arr(paths)) {
    if (!isString(p) || p.startsWith('group:')) continue
    const r = quietResolve(v, rt, p)
    if (r !== undefined && isActor(r.fdef)) {
      err(
        v,
        w,
        'actor_field_not_writable',
        `'${p}' is an engine actor field (read-only) and cannot be ${what}`,
      )
    }
  }
}

const RECORD_VIEW_TYPES = new Set(['grid', 'form', 'detail'])

export function checkViews(v: State): void {
  for (const [vid, view] of Object.entries(v.views)) {
    const w = `views.${vid}`
    const t = get(view, 'type')
    const rt = get(view, 'record_type')
    const needsRt =
      (isString(t) && RECORD_VIEW_TYPES.has(t)) || ((t === 'matrix' || t === 'plan') && truthy(rt))
    if (needsRt && !(isString(rt) && v.rts.has(rt))) {
      err(v, w, 'unknown_record_type', `unknown record type '${pyStr(rt)}'`)
      continue
    }
    const o = obj(view)
    if (t === 'grid') checkGrid(v, w, o, pyStr(rt))
    else if (t === 'form' || t === 'detail') checkFormOrDetail(v, w, o, pyStr(rt), t)
    else if (t === 'queue') checkQueue(v, w, o)
    else if (t === 'dashboard') checkDashboard(v, w, o)
    else if (t === 'matrix') checkMatrix(v, w, o, rt)
    else if (t === 'scene') checkSceneView(v, w, o)
  }
}

function checkFilter(v: State, w: string, where: Maybe, rt: string): void {
  checkCondition(v, w, where, rt, { this: rt })
  checkListCondition(v, w, where, rt)
}

function checkGrid(v: State, w: string, view: JsonObject, rt: string): void {
  checkColumns(v, `${w}.columns`, rt, get(view, 'columns'))
  checkPlacesOnce(v, `${w}.columns`, arr(get(view, 'columns')))
  checkFrozen(v, w, view)
  checkNewRow(v, w, rt, view)
  for (const fl of arr(get(view, 'filters'))) tryResolve(v, `${w}.filters`, rt, pyStr(fl))
  for (const c of arr(get(view, 'sort')))
    resolveShown(v, `${w}.sort`, rt, pyStr(c).replace(/^-+/, ''))
  if (truthy(get(view, 'where'))) checkFilter(v, `${w}.where`, get(view, 'where'), rt)
  arr(get(view, 'saved_filters')).forEach((sf, i) => {
    checkFilter(v, `${w}.saved_filters[${String(i)}]`, get(sf, 'where'), rt)
  })
  for (const e of strings(get(view, 'export'))) {
    if (!e.startsWith('template:')) continue
    const id = e.slice(9)
    const tp = has(v.templates, id) ? v.templates[id] : undefined
    if (!truthy(tp)) err(v, `${w}.export`, 'unknown_template', `unknown template '${id}'`)
    else if (get(tp, 'record_type') !== rt) {
      err(
        v,
        `${w}.export`,
        'template_wrong_record_type',
        `template '${id}' is for '${pyStr(get(tp, 'record_type'))}', not '${rt}'`,
      )
    }
  }
  const imports = obj(get(v.d, 'imports'))
  for (const im of arr(get(view, 'imports'))) {
    const i = isString(im) && has(imports, im) ? imports[im] : undefined
    if (!truthy(i)) err(v, `${w}.imports`, 'unknown_import', `unknown import '${pyStr(im)}'`)
    else if (get(i, 'record_type') !== rt) {
      err(
        v,
        `${w}.imports`,
        'import_wrong_record_type',
        `import '${pyStr(im)}' is for '${pyStr(get(i, 'record_type'))}'`,
      )
    }
  }
  for (const a of arr(get(view, 'actions'))) {
    const r = v.rules.get(a)
    if (!truthy(r)) err(v, `${w}.actions`, 'unknown_rule', `unknown rule '${pyStr(a)}'`)
    else if (!arr(get(r, 'on')).includes('manual') || get(r, 'record_type') !== rt) {
      err(
        v,
        `${w}.actions`,
        'action_not_manual_rule',
        `rule '${pyStr(a)}' is not a manual rule on '${rt}'`,
      )
    }
  }
}

function checkFormOrDetail(v: State, w: string, view: JsonObject, rt: string, t: string): void {
  checkColumns(v, `${w}.header`, rt, get(view, 'header'))
  arr(get(view, 'sections')).forEach((s, i) => {
    checkColumns(v, `${w}.sections[${String(i)}]`, rt, get(s, 'fields'))
    if (t === 'form')
      checkNotActor(v, `${w}.sections[${String(i)}]`, rt, get(s, 'fields'), 'a form input')
  })
  if (t === 'form') {
    const inputs = arr(get(view, 'sections')).flatMap((s) => arr(get(s, 'fields')))
    checkPlacesOnce(v, `${w}.sections`, inputs)
    checkFolded(v, w, rt, get(view, 'sections'))
  }
  const sentence = get(view, 'reads_as')
  if (sentence !== undefined) checkReadsAs(v, `${w}.reads_as`, rt, sentence)
  for (const c of arr(get(view, 'cards'))) {
    if (!(isString(c) && has(v.metrics, c)))
      err(v, `${w}.cards`, 'unknown_metric', `unknown metric '${pyStr(c)}'`)
  }
}

function checkQueue(v: State, w: string, view: JsonObject): void {
  const wid = get(view, 'workflow')
  const wf = isString(wid) && has(v.workflows, wid) ? v.workflows[wid] : undefined
  if (!truthy(wf)) {
    err(v, w, 'unknown_workflow', `unknown workflow '${pyStr(wid)}'`)
    return
  }
  const steps = arr(get(wf, 'steps')).map((s) => get(s, 'id') ?? null)
  if (!steps.includes(get(view, 'step') ?? null)) {
    err(
      v,
      w,
      'unknown_step',
      `unknown step '${pyStr(get(view, 'step'))}' in workflow '${pyStr(wid)}'`,
    )
  }
  const rt = get(wf, 'record_type')
  checkColumns(v, `${w}.columns`, rt, get(view, 'columns'))
  checkColumns(v, `${w}.editable`, rt, get(view, 'editable'))
  checkPlacesOnce(v, `${w}.editable`, arr(get(view, 'editable')))
  checkNotActor(v, `${w}.editable`, rt, get(view, 'editable'), 'editable in a queue')
}

function checkDashboard(v: State, w: string, view: JsonObject): void {
  const partRts = new Set<JsonValue>()
  arr(get(view, 'parts')).forEach((p, i) => {
    const mid = get(p, 'metric')
    const m = isString(mid) && has(v.metrics, mid) ? v.metrics[mid] : undefined
    if (!truthy(m)) {
      err(v, `${w}.parts[${String(i)}]`, 'unknown_metric', `unknown metric '${pyStr(mid)}'`)
      return
    }
    partRts.add(get(m, 'record_type') ?? null)
    const allowed = new Set(strings(get(m, 'group_by')))
    const extra = sortedStrings(strings(get(p, 'group_by')), true).filter((g) => !allowed.has(g))
    if (extra.length > 0) {
      err(
        v,
        `${w}.parts[${String(i)}]`,
        'dashboard_group_by_not_allowed',
        `group_by ${listOfStrings(extra)} not allowed by metric '${pyStr(mid)}'`,
      )
    }
  })
  for (const fl of arr(get(view, 'filters'))) {
    let ok = false
    for (const prt of partRts) {
      try {
        resolve(v, prt, pyStr(fl), { where: `${w}.filters` })
        ok = true
      } catch (e) {
        if (!(e instanceof ResolveError)) throw e
      }
    }
    if (!ok)
      err(
        v,
        `${w}.filters`,
        'dashboard_filter_unresolved',
        `filter '${pyStr(fl)}' does not resolve on any part's record type`,
      )
  }
}

function checkMatrix(v: State, w: string, view: JsonObject, rt: RtArg): void {
  if (get(view, 'source') === 'inspection_plan') {
    const wid = get(view, 'workflow')
    if (!(isString(wid) && has(v.workflows, wid)))
      err(v, w, 'unknown_workflow', `unknown workflow '${pyStr(wid)}'`)
    return
  }
  for (const k of ['rows', 'columns']) resolveShown(v, `${w}.${k}`, rt, pyStr(get(view, k) ?? ''))
  const cell = get(view, 'cell')
  if (isObject(cell)) {
    const mid = get(cell, 'metric')
    if (!(isString(mid) && has(v.metrics, mid)))
      err(v, `${w}.cell`, 'unknown_metric', `unknown metric '${pyStr(mid)}'`)
  } else if (isString(cell) && cell !== 'count') {
    resolveShown(v, `${w}.cell`, rt, cell)
  }
}

function checkSceneView(v: State, w: string, view: JsonObject): void {
  const layers = new Set(arr(get(get(v.d, 'scene'), 'layers')).map((l) => get(l, 'id') ?? null))
  const own = arr(get(view, 'layers'))
  for (const l of own) {
    if (!layers.has(l))
      err(v, `${w}.layers`, 'unknown_scene_layer', `unknown scene layer '${pyStr(l)}'`)
  }
  const dl = get(view, 'default_layer')
  if (truthy(dl) && !own.includes(dl ?? null)) {
    err(v, w, 'default_layer_not_in_layers', "default_layer must be one of the view's layers")
  }
}

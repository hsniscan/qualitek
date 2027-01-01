/** Imports, templates and the 3D scene (port of check_imports / check_templates / check_scene). */
import { pyStr, truthy } from '../json/py.ts'
import { arr, entries, get, has, isString, obj } from '../json/value.ts'
import type { JsonObject, JsonValue } from '../json/value.ts'
import { checkCondition, checkRoleList, checkValue } from './conditions.ts'
import { isActor } from './model.ts'
import { noteFieldOptions } from './option-uses.ts'
import { tryResolve } from './resolve.ts'
import type { RtArg } from './resolve.ts'
import { err } from './state.ts'
import type { FieldDef, State } from './state.ts'
import { checkOpened, checkStandIn, checkThen } from './uploads.ts'
import { checkValueTypes } from './value-types.ts'
import { checkColumns, checkPlacesOnce } from './views.ts'

const DERIVED_MATCH = new Set(['rollup', 'computed', '_state'])
const DERIVED = new Set(['rollup', 'computed', 'sequence', '_state'])

export function checkImports(v: State): void {
  for (const [iid, im] of entries(get(v.d, 'imports'))) {
    const w = `imports.${iid}`
    const rt = get(im, 'record_type')
    if (!(isString(rt) && v.rts.has(rt))) {
      err(v, w, 'unknown_record_type', `unknown record type '${pyStr(rt)}'`)
      continue
    }
    const match = arr(get(im, 'match'))
    for (const m of match) tryResolve(v, `${w}.match`, rt, pyStr(m))
    for (const [col, p] of entries(get(im, 'columns'))) {
      const wc = `${w}.columns['${col}']`
      const res = tryResolve(v, wc, rt, pyStr(p))
      const derived = match.includes(p) ? DERIVED_MATCH : DERIVED
      const isUploaded = has(res?.fdef ?? undefined, 'importable') && !match.includes(p)
      if (
        res &&
        truthy(res.fdef ?? undefined) &&
        derived.has(pyStr(get(res.fdef ?? undefined, 'type'))) &&
        !isUploaded
      ) {
        err(v, wc, 'import_into_derived_field', `cannot import into derived field '${pyStr(p)}'`)
      } else if (res && isActor(res.fdef)) {
        err(
          v,
          wc,
          'import_into_actor_field',
          `cannot import into engine actor field '${pyStr(p)}' (read-only, derived from step events)`,
        )
      }
    }
    const mapped = Object.values(obj(get(im, 'columns')))
    checkPlacesOnce(v, `${w}.columns`, mapped)
    for (const m of match) {
      if (!mapped.includes(m))
        err(
          v,
          `${w}.match`,
          'match_not_mapped',
          `match field '${pyStr(m)}' is not mapped from any column`,
        )
    }
    checkOpened(v, w, rt, im)
    checkStandIn(v, w, rt, im)
    checkThen(v, w, iid, im)
    checkRoleList(v, `${w}.approval_roles`, get(im, 'approval_roles'))
    checkSubmitStep(v, w, get(im, 'submit_step'), rt)
  }
}

function checkSubmitStep(v: State, w: string, ss: JsonValue | undefined, rt: string): void {
  if (!truthy(ss)) return
  const wid = get(ss, 'workflow')
  const wf = isString(wid) && has(v.workflows, wid) ? v.workflows[wid] : undefined
  if (!truthy(wf)) {
    err(v, `${w}.submit_step`, 'unknown_workflow', `unknown workflow '${pyStr(wid)}'`)
    return
  }
  const steps = arr(get(wf, 'steps')).map((s) => get(s, 'id') ?? null)
  if (get(wf, 'record_type') !== rt || !steps.includes(get(ss, 'step') ?? null)) {
    err(
      v,
      `${w}.submit_step`,
      'submit_step_not_on_record_type',
      `'${pyStr(get(ss, 'step'))}' is not a step of a workflow on '${rt}'`,
    )
  }
}

export function checkTemplates(v: State): void {
  for (const [tid, t] of Object.entries(v.templates)) {
    const w = `templates.${tid}`
    const rt = get(t, 'record_type')
    if (!(isString(rt) && v.rts.has(rt))) {
      err(v, w, 'unknown_record_type', `unknown record type '${pyStr(rt)}'`)
      continue
    }
    for (const [b, p] of entries(get(t, 'bindings')))
      tryResolve(v, `${w}.bindings['${b}']`, rt, pyStr(p))
    if (truthy(get(t, 'where'))) checkCondition(v, `${w}.where`, get(t, 'where'), rt, { this: rt })
    arr(get(t, 'tables')).forEach((tb, i) => {
      checkTemplateTable(v, `${w}.tables[${String(i)}]`, obj(t), obj(tb), rt)
    })
    arr(get(t, 'parts')).forEach((p, i) => {
      checkTemplatePart(v, `${w}.parts[${String(i)}]`, tid, obj(p), rt)
    })
  }
}

function checkTemplateTable(v: State, w: string, t: JsonObject, tb: JsonObject, rt: string): void {
  const rows = get(tb, 'rows')
  let rowRt: RtArg
  if (rows === 'records') {
    if (get(t, 'scope') !== 'list')
      err(
        v,
        w,
        'records_rows_outside_list',
        "'records' rows are only valid in list-scope templates",
      )
    rowRt = rt
  } else {
    const res = tryResolve(v, `${w}.rows`, rt, pyStr(rows))
    if (!res) return
    if (res.fdef !== null && !(get(res.fdef, 'type') === 'link' && truthy(get(res.fdef, 'many')))) {
      err(
        v,
        `${w}.rows`,
        'rows_not_many_link',
        `'${pyStr(rows)}' is not a many-link or reverse hop`,
      )
      return
    }
    rowRt = res.fdef === null ? res.finalRt : get(res.fdef, 'to')
  }
  checkColumns(v, `${w}.columns`, rowRt, get(tb, 'columns'))
}

function checkTemplatePart(v: State, w: string, tid: string, p: JsonObject, rt: string): void {
  if (has(p, 'template')) {
    const id = get(p, 'template')
    if (!(isString(id) && has(v.templates, id)))
      err(v, w, 'unknown_template', `unknown template '${pyStr(id)}'`)
    else if (id === tid) err(v, w, 'bundle_includes_itself', 'bundle includes itself')
    return
  }
  const files = get(p, 'files')
  const res = tryResolve(v, `${w}.files`, rt, pyStr(files))
  if (res && (res.fdef === null || !['file', 'photo'].includes(pyStr(get(res.fdef, 'type'))))) {
    err(v, `${w}.files`, 'part_not_file_field', `'${pyStr(files)}' does not end on a file field`)
  }
}

export function checkScene(v: State): void {
  const sc = get(v.d, 'scene')
  if (!truthy(sc)) return
  for (const s of arr(get(sc, 'sources'))) checkSceneSource(v, obj(s))
  const layers = arr(get(sc, 'layers'))
  const ids = layers.map((l) => JSON.stringify(get(l, 'id') ?? null))
  if (new Set(ids).size !== ids.length)
    err(v, 'scene.layers', 'duplicate_layer_id', 'duplicate layer id')
  for (const l of layers) checkSceneLayer(v, obj(l))
}

function checkSceneSource(v: State, s: JsonObject): void {
  const w = `scene.sources.${pyStr(get(s, 'id'))}`
  const frm = pyStr(get(s, 'from') ?? '')
  const src = frm.split('.')[0] ?? ''
  if (!v.rts.has(src)) {
    err(v, w, 'unknown_record_type', `unknown record type '${src}' in from`)
  } else {
    const res = tryResolve(v, w, src, frm.includes('.') ? frm.slice(frm.indexOf('.') + 1) : '')
    if (res && (res.fdef === null || get(res.fdef, 'type') !== 'file')) {
      err(v, w, 'scene_source_not_file', `'${frm}' is not a file field`)
    }
  }
  for (const [k, o] of entries(get(s, 'objects'))) {
    const rt = get(o, 'record_type')
    if (!(isString(rt) && v.rts.has(rt))) {
      err(v, `${w}.objects.${k}`, 'unknown_record_type', `unknown record type '${pyStr(rt)}'`)
      continue
    }
    for (const m of arr(get(o, 'match'))) tryResolve(v, `${w}.objects.${k}.match`, rt, pyStr(m))
  }
}

function checkSceneLayer(v: State, l: JsonObject): void {
  const w = `scene.layers.${pyStr(get(l, 'id'))}`
  const rt = get(l, 'target')
  if (!(isString(rt) && v.rts.has(rt))) {
    err(v, w, 'unknown_target_record_type', `unknown target record type '${pyStr(rt)}'`)
    return
  }
  const cb = pyStr(get(l, 'color_by') ?? '')
  let fdef: FieldDef | null = null
  if (cb.startsWith('metric:')) {
    if (!has(v.metrics, cb.slice(7))) err(v, w, 'unknown_metric', `unknown metric '${cb.slice(7)}'`)
  } else {
    const res = tryResolve(v, `${w}.color_by`, rt, cb)
    fdef = res ? res.fdef : null
  }
  for (const s of arr(get(l, 'scale'))) {
    for (const op of ['is', 'is_not', 'in']) {
      if (!has(s, op)) continue
      checkValue(v, `${w}.scale`, get(s, op), { this: rt }, fdef)
      noteFieldOptions(v, `${w}.scale`, get(s, op), fdef)
      checkValueTypes(v, `${w}.scale`, op, get(s, op), fdef, { this: rt })
    }
  }
  if (truthy(get(l, 'visible_when')))
    checkCondition(v, `${w}.visible_when`, get(l, 'visible_when'), rt, { this: rt })
}

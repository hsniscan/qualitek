/** Project, option lists, modules, roles, schedules, data sources (ports of the matching check_* methods). */
import { pyStr, truthy } from '../json/py.ts'
import { arr, entries, get, has, isString, obj } from '../json/value.ts'
import type { JsonValue } from '../json/value.ts'
import { checkCondition, checkRecipients, checkRoleList, checkSetting } from './conditions.ts'
import { optionIds } from './model.ts'
import { err } from './state.ts'
import type { State } from './state.ts'

function hasDuplicates(xs: readonly JsonValue[]): boolean {
  const seen = new Set<string>()
  for (const x of xs) {
    const k = JSON.stringify(x)
    if (seen.has(k)) return true
    seen.add(k)
  }
  return false
}

export function checkProject(v: State): void {
  const p = obj(get(v.d, 'project'))
  if (hasDuplicates(arr(get(p, 'parties')).map((x) => get(x, 'id') ?? null))) {
    err(v, 'project.parties', 'duplicate_party_id', 'duplicate party id')
  }
  for (const [k, s] of entries(v.settings)) {
    if (get(s, 'type') !== 'choice') continue
    const options = get(s, 'options')
    if (!(isString(options) && has(v.options, options))) {
      err(
        v,
        `project.settings.${k}`,
        'unknown_option_list',
        `unknown option list '${pyStr(options)}'`,
      )
    } else if (!(isString(get(s, 'value')) && optionIds(v, options).has(pyStr(get(s, 'value'))))) {
      err(
        v,
        `project.settings.${k}`,
        'setting_value_not_in_list',
        `value '${pyStr(get(s, 'value'))}' not in '${options}'`,
      )
    }
  }
  for (const [k, g] of entries(get(p, 'groupings'))) {
    const rt = get(g, 'record_type')
    if (!(isString(rt) && v.rts.has(rt))) {
      err(v, `project.groupings.${k}`, 'unknown_record_type', `unknown record type '${pyStr(rt)}'`)
      continue
    }
    arr(get(g, 'groups')).forEach((grp, i) => {
      if (has(grp, 'when')) {
        checkCondition(
          v,
          `project.groupings.${k}.groups[${String(i)}].when`,
          get(grp, 'when'),
          rt,
          {
            this: rt,
          },
        )
      }
    })
  }
  for (const [k, l] of entries(get(p, 'lists')))
    checkRoleList(v, `project.lists.${k}`, get(l, 'roles'))
}

export function checkOptionLists(v: State): void {
  for (const [k, ol] of entries(v.options)) {
    if (hasDuplicates(arr(get(ol, 'items')).map((i) => get(i, 'id') ?? null))) {
      err(v, `option_lists.${k}`, 'duplicate_option_id', 'duplicate item id')
    }
  }
}

export function checkModules(v: State): void {
  const mods = obj(get(v.d, 'modules'))
  for (const [mid, m] of entries(mods)) {
    arr(get(m, 'menu')).forEach((x, i) => {
      if (!(isString(x) && has(v.views, x))) {
        err(
          v,
          `modules.${mid}.menu[${String(i)}]`,
          'menu_unknown_view',
          `menu entry '${pyStr(x)}' is not an existing view`,
        )
      }
    })
  }
  // decision 0002: ownership is the record type's own 'module' field
  for (const [rt, r] of entries(get(v.d, 'record_types'))) {
    const m = get(r, 'module')
    if (!(isString(m) && has(mods, m))) {
      err(
        v,
        `record_types.${rt}.module`,
        'record_type_without_module',
        `record type '${rt}' belongs to no existing module ('${pyStr(m)}')`,
      )
    }
  }
}

export function checkRoles(v: State): void {
  const mods = obj(get(v.d, 'modules'))
  for (const [rid, r] of entries(v.roles)) {
    const w = `roles.${rid}`
    for (const m of arr(get(r, 'modules'))) {
      if (!(isString(m) && has(mods, m)))
        err(v, `${w}.modules`, 'unknown_module', `unknown module '${pyStr(m)}'`)
    }
    for (const rt of Object.keys(obj(get(r, 'records')))) {
      if (!v.rts.has(rt))
        err(v, `${w}.records`, 'unknown_record_type', `unknown record type '${rt}'`)
    }
    for (const [rt, fl] of entries(get(r, 'hidden_fields'))) {
      const model = v.rts.get(rt)
      if (model === undefined) {
        err(v, `${w}.hidden_fields`, 'unknown_record_type', `unknown record type '${rt}'`)
        continue
      }
      for (const f of arr(fl)) {
        if (!(isString(f) && Object.hasOwn(model.fields, f))) {
          err(v, `${w}.hidden_fields.${rt}`, 'unknown_field', `unknown field '${pyStr(f)}'`)
        }
      }
    }
  }
}

export function checkSchedules(v: State): void {
  const schedules = arr(get(v.d, 'schedules'))
  if (hasDuplicates(schedules.map((s) => get(s, 'id') ?? null))) {
    err(v, 'schedules', 'duplicate_schedule_id', 'duplicate schedule id')
  }
  for (const s of schedules) {
    const w = `schedules.${pyStr(get(s, 'id'))}`
    const doPart = obj(get(s, 'do'))
    if (has(doPart, 'send')) {
      const tpl = get(get(doPart, 'send'), 'template')
      if (!(isString(tpl) && has(v.templates, tpl)))
        err(v, w, 'unknown_template', `unknown template '${pyStr(tpl)}'`)
      checkRecipients(v, `${w}.send.to`, get(get(doPart, 'send'), 'to'))
    }
    if (has(doPart, 'analysis')) checkAnalysis(v, w, obj(s), doPart)
    if (has(doPart, 'notify')) {
      const q = get(get(doPart, 'notify'), 'queue')
      if (truthy(q) && !(isString(q) && has(v.workflows, q))) {
        err(v, w, 'unknown_workflow_queue', `unknown workflow queue '${pyStr(q)}'`)
      }
      checkRecipients(v, `${w}.notify.to`, get(get(doPart, 'notify'), 'to'))
    }
    if (has(doPart, 'rule')) checkScheduledRule(v, w, get(doPart, 'rule'))
    if (truthy(get(s, 'uses_ai')) && !has(s, 'ai_monthly_cap')) {
      err(v, w, 'ai_without_cap', 'uses_ai requires ai_monthly_cap')
    }
    const cap = get(s, 'ai_monthly_cap')
    if (isString(cap)) checkSetting(v, w, cap)
  }
  for (const r of arr(get(v.d, 'rules'))) {
    const scheduled = arr(get(r, 'on')).includes('schedule')
    if (scheduled && !schedules.some((s) => get(get(s, 'do'), 'rule') === get(r, 'id'))) {
      err(
        v,
        `rules.${pyStr(get(r, 'id'))}`,
        'scheduled_rule_without_schedule',
        "rule has a 'schedule' trigger but no schedule runs it",
      )
    }
  }
}

function checkAnalysis(
  v: State,
  w: string,
  s: Record<string, JsonValue>,
  doPart: Record<string, JsonValue>,
): void {
  if (!truthy(get(s, 'uses_ai')))
    err(v, w, 'analysis_without_ai', 'an analysis job must declare uses_ai: true')
  for (const m of arr(get(doPart, 'inputs'))) {
    if (!(isString(m) && has(v.metrics, m)))
      err(v, `${w}.inputs`, 'unknown_metric', `unknown metric '${pyStr(m)}'`)
  }
  const archive = get(doPart, 'archive_to')
  if (truthy(archive) && !(isString(archive) && v.rts.has(archive))) {
    err(v, w, 'unknown_record_type', `unknown record type '${pyStr(archive)}'`)
  }
}

function checkScheduledRule(v: State, w: string, id: JsonValue | undefined): void {
  const r = v.rules.get(id ?? null)
  if (r === undefined) err(v, w, 'unknown_rule', `unknown rule '${pyStr(id)}'`)
  else if (!arr(get(r, 'on')).includes('schedule')) {
    err(v, w, 'rule_without_schedule_trigger', `rule '${pyStr(id)}' has no 'schedule' trigger`)
  }
}

export function checkDataSources(v: State): void {
  for (const ds of arr(get(v.d, 'data_sources'))) {
    const w = `data_sources.${pyStr(get(ds, 'id'))}`
    const rt = get(ds, 'record_type')
    const model = isString(rt) ? v.rts.get(rt) : undefined
    if (model === undefined) {
      err(v, w, 'unknown_record_type', `unknown record type '${pyStr(rt)}'`)
      continue
    }
    for (const f of arr(get(ds, 'fields'))) {
      if (!(isString(f) && Object.hasOwn(model.fields, f))) {
        err(v, w, 'unknown_field', `field '${pyStr(f)}' does not exist on '${pyStr(rt)}'`)
      }
    }
  }
}

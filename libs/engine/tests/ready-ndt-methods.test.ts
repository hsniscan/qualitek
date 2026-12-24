// The NDT methods in the piping package 1.4.0 (decisions 0022 §7, 0023 §4): MT and PT are one method, and the request and
// the report say which of the two; the counts of a method are those of that method; a weld that has to be examined
// whatever its group says no longer carries the number of a rule. Written by hand from the decisions.
import { describe, expect, it } from 'vitest'
import type { JsonObject } from '@qualitek/definition'
import { compileAccess, compileRecords, effectiveAccess, viewDefinition } from '../src/index.ts'
import { told, write } from './records/made-up.ts'
import { person, readRealDefinition } from './support.ts'

const definition = readRealDefinition()
const at = (...path: string[]): JsonObject =>
  path.reduce((of, key) => of[key] as JsonObject, definition)
const doneBy = (rule: string): unknown =>
  (definition['rules'] as unknown as readonly JsonObject[]).find(({ id }) => id === rule)?.['do']

describe('which of MT and PT it is', () => {
  const technique = { type: 'choice', options: 'mt_pt_techniques' }

  it('is chosen from the two', () => {
    const items = at('option_lists', 'mt_pt_techniques')['items'] as unknown as JsonObject[]
    expect(items.map(({ id, short }) => [id, (short as JsonObject)['tr']])).toEqual([
      ['mt', 'MT'],
      ['pt', 'PT'],
    ])
  })

  it.each(['ndt_request', 'ndt_report'])('%s asks it for MT/PT alone, and may go without', (id) => {
    const field = at('record_types', id, 'fields', 'technique')
    expect(field).toMatchObject({ ...technique, visible_when: { field: 'method', is: 'mt_pt' } })
    expect(field).not.toHaveProperty('required')
    const model = compileRecords(definition).types.get(id)
    if (model === undefined) throw new Error('no such type')
    const wrong = (value: string): readonly string[] => {
      const checked = write({ method: 'mt_pt', technique: value }, { model })
      return checked.ok ? [] : told(checked).filter((one) => one.startsWith('technique'))
    }
    expect([wrong('mt'), wrong('pt'), wrong('rt')]).toEqual([[], [], ['technique: unknown_option']])
  })

  it('stands beside the method in both tables, and on the form that goes to the NDT company', () => {
    const access = compileAccess(definition)
    const paths = (view: string, role: string): readonly string[] | undefined =>
      viewDefinition(effectiveAccess(access, person([role])), view)?.view.columns.map(
        ({ path }) => path,
      )
    for (const role of ['qc_engineer', 'ndt_contractor']) {
      expect(paths('ndt_requests_grid', role)?.slice(0, 3), role).toEqual([
        ...['request_no', 'method', 'technique'],
      ])
      expect(paths('ndt_reports_grid', role)?.slice(0, 3), role).toEqual([
        ...['report_no', 'method', 'technique'],
      ])
    }
    expect(at('templates', 'ndt_request_form', 'bindings')).toEqual({
      '{{request_no}}': 'request_no',
      '{{date}}': 'request_date',
      '{{method}}': 'method.label',
      '{{technique}}': 'technique.label',
      '{{company}}': 'company',
    })
  })

  it('numbers a request so that it is not read as the number of a rule', () => {
    expect(at('record_types', 'ndt_request', 'fields', 'request_no')).toMatchObject({
      pattern: 'NDTR-{00000}',
    })
  })

  it('comes to the weld from its last report, as the result does', () => {
    const fields = at('record_types', 'weld', 'field_groups', 'ndt', 'fields')
    const result = fields['result'] as JsonObject
    expect(result['field']).toBe('link.result')
    expect(fields['technique']).toEqual({
      ...{ ...result, label: { tr: 'Technique', en: 'Technique' } },
      ...{ field: 'technique', only_for: ['mt_pt'] },
    })
  })
})

describe('the counts of a method', () => {
  const OF_METHOD =
    /^(?:ndt_)?(mt_pt|rt|ut|paut|pmi|ferrite|pwht|ht)_(applied|accepted|rejected|required_percent_sum|required|reported|backlog)$/u
  const counts = Object.entries(at('metrics')).flatMap(([id, metric]) => {
    const [, method = '', what = ''] = OF_METHOD.exec(id) ?? []
    return method === '' ? [] : [{ id, method, what, metric: metric as JsonObject }]
  })
  /** The fields of a method and the other counts that a count reads. */
  const readIn = (metric: JsonObject): readonly string[] =>
    [
      ...JSON.stringify(metric).matchAll(
        /"([a-z_]+\.(?:result|group_rate))"|"metric":"([a-z_]+)"/gu,
      ),
    ].map(([, field, other]) => field ?? other ?? '')

  it('are those of the methods the package counts; the ultrasonic one has none before 1.5.0', () => {
    const methodsOf = (what: string): readonly string[] =>
      counts.filter((one) => one.what === what).map(({ method }) => method)
    const reported = ['ferrite', 'ht', 'mt_pt', 'paut', 'pmi', 'pwht', 'rt']
    for (const what of ['applied', 'accepted', 'rejected'])
      expect(methodsOf(what).toSorted(), what).toEqual(reported)
    for (const what of ['required_percent_sum', 'required', 'reported', 'backlog'])
      expect(methodsOf(what).toSorted(), what).toEqual(['ht', 'mt_pt', 'rt'])
  })

  it.each(counts)('$id reads its own method', ({ method, what, metric }) => {
    const READS: Readonly<Record<string, readonly string[]>> = {
      applied: [`${method}.result`],
      accepted: [`${method}.result`],
      rejected: [`${method}.result`],
      reported: [`${method}.result`],
      required_percent_sum: [`${method}.group_rate`],
      required: [`${method}_required_percent_sum`],
      backlog: [`${method}_required`, `${method}_reported`],
    }
    expect(readIn(metric)).toEqual(READS[what])
    const RESULT: Readonly<Record<string, object>> = {
      applied: { is_not: null },
      accepted: { is: 'acc' },
      rejected: { is: 'rej' },
    }
    if (what in RESULT)
      expect(metric['where']).toEqual({ field: `${method}.result`, ...RESULT[what] })
  })
})

describe('a weld that is examined whatever its group says', () => {
  it('as a penalty: its rate becomes 100, and is no longer that of a rule', () => {
    expect(doneBy('penalty_mark_weld')).toEqual([
      { set: 'penalty_weld.rt_category', to: 'penalty' },
      { set: 'penalty_weld.rt.group_rate', to: 100 },
      { set: 'penalty_weld.rt.group_rule', to: null },
    ])
  })

  it('as one of the first of its welder: the same', () => {
    expect(doneBy('welder_first_production_rt')).toEqual([
      { set: 'rt_category', to: 'welder_production' },
      { set: 'rt.group_rate', to: 'settings.welder_first_rt_percent' },
      { set: 'rt.group_rule', to: null },
    ])
  })

  it('and no rule but the lookup writes a rate and leaves the number of another', () => {
    const rules = definition['rules'] as unknown as readonly JsonObject[]
    const writers = rules.filter((rule) => JSON.stringify(rule['do'] ?? []).includes('group_rate'))
    expect(writers.map(({ id }) => id).toSorted()).toEqual([
      ...['ndt_requirement', 'penalty_mark_weld', 'welder_first_production_rt'],
    ])
    for (const rule of writers) expect(JSON.stringify(rule['do'])).toContain('group_rule')
  })
})

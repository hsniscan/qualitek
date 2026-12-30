// The lists of the ready tables (decision 0031, 6b-4), by hand: which options the packages name, so that they cannot be
// closed, which lists only have their names changed, and what a rule table is asked by. It changes with the packages.
import { optionUses } from '@qualitek/definition'
import { describe, expect, it } from 'vitest'
import {
  compileAccess,
  designColumns,
  lookedUpFields,
  optionFacts,
  planEditOptions,
} from '../../src/index.ts'
import type { OptionFacts } from '../../src/index.ts'
import { readRealDefinition } from '../support.ts'

/** Those that are named somewhere; of every other list each option can be closed. */
const NAMED: Readonly<Record<string, string>> = {
  weld_types: 'bw gw',
  acc_rej: 'acc rej',
  rt_categories: 'process welder_production penalty',
  welding_processes: 'gtaw smaw',
  draft_changes: 'removed renumbered changed',
  ndt_methods: 'mt_pt rt ut paut',
  ndt_request_types: 'backlog penalty welder_production',
  punch_categories: 'a b c',
  welder_status: 'candidate active',
  wps_status: 'draft approved',
  pass_fail: 'pass fail',
  task_types: 'welder_monitoring improvement corrective',
  task_priorities: 'medium',
  task_sources: 'analysis welder ncr manual',
}
const real = readRealDefinition()
const compiled = compileAccess(real)
const uses = optionUses(real)
const factsOf = (view: string, field: string): OptionFacts | null => {
  const facts = optionFacts(real, { view, field }, compiled, uses)
  return facts.ok ? facts : null
}
const lists = new Map(
  [...compiled.tables.keys()].flatMap((view) =>
    (designColumns(real, view, compiled) ?? []).flatMap(({ field }) => {
      const facts = field === null ? null : factsOf(view, field)
      return facts === null ? [] : [[facts.list, facts] as const]
    }),
  ),
)
const listOf = (id: string): OptionFacts => {
  const facts = lists.get(id)
  if (facts === undefined) throw new Error(id)
  return facts
}
const english = (labels: readonly Readonly<Record<string, string>>[]): readonly string[] =>
  labels.map(({ en = '' }) => en)

describe('the lists of the ready tables', () => {
  it('have these options named by the packages', () => {
    const named = [...lists].flatMap(([id, { items }]) => {
      const kept = items.filter(({ places }) => places.length > 0).map((one) => one.id)
      return kept.length === 0 ? [] : [[id, kept.toSorted().join(' ')] as const]
    })
    const byHand = Object.entries(NAMED).map(([id, all]) => [
      id,
      all.split(' ').toSorted().join(' '),
    ])
    expect(Object.fromEntries(named)).toEqual(Object.fromEntries(byHand))
  })

  it('the methods of inspection alone have only their names changed', () => {
    const only = [...lists].filter(([, { onlyNames }]) => onlyNames).map(([id]) => id)
    expect(only).toEqual(['ndt_methods'])
    // over the columns of the weld log too, which has no column of the list
    expect(english(listOf('ndt_methods').tables)).toEqual(
      expect.arrayContaining(['Weld log', 'NDT requests', 'NDT reports', 'NDT rules']),
    )
  })

  it('a butt weld is named by two rules and a measure', () => {
    const { tables, items } = listOf('weld_types')
    expect(english(tables)).toEqual([
      ...['Weld log', 'Fit-up inspection', 'Weld inspection', 'Extracted welds', 'NDT rules'],
    ])
    expect(items.find(({ id }) => id === 'bw')?.places).toEqual([
      { kind: 'rule', where: 'rules.welder_first_production_rt.when.all[0].in' },
      { kind: 'rule', where: 'rules.penalty_welds.when.all[1].in' },
      { kind: 'rule', where: 'rules.penalty_welds.do[0].candidates.where.all[1].in' },
      { kind: 'metric', where: 'metrics.welder_bw_count.where.all[1].is' },
    ])
  })

  it('three are looked up in the NDT rules', () => {
    const looked = [...lists.keys()].flatMap((id) =>
      lookedUpFields(real, id).map(({ type, field }) => `${id} ${type}.${field}`),
    )
    expect(looked.toSorted()).toEqual([
      'fluid_codes ndt_rule.fluid_codes',
      'piping_classes ndt_rule.piping_classes',
      'weld_types ndt_rule.weld_types',
    ])
    const { ruleTables } = listOf('piping_classes')
    expect(ruleTables.map(({ label }) => label['en'])).toEqual(['NDT rules'])
    expect(listOf('areas').ruleTables).toEqual([])
  })

  it('what people type for a butt weld is not given to another one', () => {
    const add = (name: string): unknown =>
      planEditOptions(
        real,
        {
          ...{ view: 'weld_log_grid', field: 'weld_type' },
          ...{ names: [], added: [name], closed: [], opened: [] },
        },
        ['option_0123456789ab'],
        compiled,
        uses,
      )
    for (const name of ['BW', 'bw', 'Butt weld', 'BUTT WELD (BW)'])
      expect(add(name), name).toMatchObject({
        ...{ code: 'option_name_taken', at: 'added.0', isOpen: true },
        like: { en: 'Butt weld (BW)' },
      })
    expect(add('Lap weld')).toMatchObject({ ok: true })
  })
})

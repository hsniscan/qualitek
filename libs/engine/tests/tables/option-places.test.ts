// Every place that can name an option is known (decision 0031, K57, K58): the schema says where there are any, and each of
// them keeps the option from being closed. The same id elsewhere keeps nothing.
import { optionUses, validateDefinition } from '@qualitek/definition'
import { describe, expect, it } from 'vitest'
import { planEditOptions } from '../../src/index.ts'
import type { NotClosable, OptionsPlan, TableRefused } from '../../src/index.ts'
import type { JsonObject } from '@qualitek/definition'
import { OPTION_PLACES } from '../../src/tables/option-places.ts'
import { readRealDefinition } from '../support.ts'
import { NO_OPTIONS } from './no-options.ts'
import { LIST, OPTION, OPTION_CASES, TRAPS, withHues } from './option-cases.ts'
import { fieldOf, jobs, JOINT, label, MARK, put, rule } from './place-parts.ts'
import { schemaPlaces } from './schema-places.ts'

const HUE = { type: 'choice', options: LIST }
const closing = (definition: JsonObject): OptionsPlan | TableRefused | NotClosable =>
  planEditOptions(
    definition,
    { view: 'joints', field: MARK, names: [], added: [], closed: [OPTION], opened: [] },
    [],
  )

describe('the places that name an option', () => {
  it('are told apart from all others of the schema: a new one is written into one of the two lists', () => {
    const others = Object.entries(NO_OPTIONS).flatMap(([section, all]) =>
      all
        .trim()
        .split(/\s+/u)
        .map((at) => (at === '-' ? section : `${section}/${at}`)),
    )
    expect([...others, ...OPTION_PLACES].toSorted()).toEqual(schemaPlaces)
  })

  it('are all tried below, but for the one of a list only the names of which change', () => {
    const tried = new Set(OPTION_CASES.map(({ at }) => at))
    expect(OPTION_PLACES.filter((at) => !tried.has(at))).toEqual(['field/only_for/*'])
  })
})

describe('a place that keeps the option open', () => {
  it.each(OPTION_CASES.map((one, i) => [`${String(i)} ${one.at} (${one.where})`, one] as const))(
    '%s',
    (_name, { kind, where, field, ops, part }) => {
      const definition = withHues(field, ...ops)
      expect(validateDefinition(definition)).toEqual([])
      const places = [{ kind, where, ...(part === undefined ? {} : { part }) }]
      expect(closing(definition)).toEqual({
        ...{ ok: false, code: 'option_not_closable' },
        options: [{ option: OPTION, places }],
      })
    },
  )

  it('is said with all others, each once', () => {
    const [one, two] = [OPTION_CASES[2], OPTION_CASES.at(-1)]
    if (one === undefined || two === undefined) throw new Error('no cases')
    const definition = withHues({ ...HUE, default: OPTION }, ...one.ops, ...two.ops)
    const plan = closing(definition)
    if (plan.ok || plan.code !== 'option_not_closable') throw new Error(JSON.stringify(plan))
    expect(plan.options[0]?.places.map(({ where }) => where).toSorted()).toEqual(
      ['record_types.joint.fields.mark', one.where, two.where].toSorted(),
    )
  })

  it('a rule that blocks or warns as a setting says needs both, whichever is set', () => {
    const items = ['block', 'warn', 'silent'].map((id) => ({ id, label }))
    const definition = withHues(
      HUE,
      put(['option_lists', 'modes'], { module: 'jobs', label, items }),
      put(['project', 'settings', 'mode'], {
        ...{ label, module: 'jobs', type: 'choice', options: 'modes', value: 'warn' },
      }),
      rule({ check: { field: 'size', gt: 1 }, else: 'settings.mode', message: label }),
    )
    expect(validateDefinition(definition)).toEqual([])
    expect(optionUses(definition).filter(({ list }) => list === 'modes')).toEqual([
      { where: 'project.settings.mode', list: 'modes', option: 'warn' },
      { where: 'rules.made.else', list: 'modes', option: 'block' },
      { where: 'rules.made.else', list: 'modes', option: 'warn' },
    ])
  })

  it('a field that is for some items of a group alone names them', () => {
    const definition = withHues(
      HUE,
      put([...JOINT, 'field_groups', 'sides', 'fields', 'tone'], {
        ...fieldOf('text', { only_for: ['left'] }),
      }),
    )
    expect(validateDefinition(definition)).toEqual([])
    expect(optionUses(definition)).toContainEqual({
      where: 'record_types.joint.field_groups.sides.fields.tone.only_for',
      ...{ list: 'ends', option: 'left' },
    })
  })
})

describe('the same id somewhere else', () => {
  it('in another list, or as the name of a field, does not keep it open', () => {
    const definition = withHues(HUE, ...TRAPS)
    expect(validateDefinition(definition)).toEqual([])
    expect(JSON.stringify(definition).split(`"${OPTION}"`).length).toBeGreaterThan(8)
    expect(closing(definition)).toMatchObject({ ok: true })
  })
})

describe('what is noted', () => {
  it('adds no error: a value the validator says nothing of is no option of the list and is left out', () => {
    const when = { field: MARK, contains: 'no_such' }
    const definition = withHues(
      { ...HUE, many: true },
      rule({ ...jobs, do: [{ set: 'remarks', to: 'x' }], when }),
    )
    expect(validateDefinition(definition)).toEqual([])
    expect(optionUses(definition).filter(({ list }) => list === LIST)).toEqual([])
  })

  it('is no search for words: in the ready packages `rt` is a method and a kind of test', () => {
    const uses = optionUses(readRealDefinition())
    const lists = new Set(uses.filter(({ option }) => option === 'other').map(({ list }) => list))
    expect(lists.size).toBeLessThan(7)
    const bw = uses.filter(({ list, option }) => list === 'weld_types' && option === 'bw')
    expect(bw.map(({ where }) => where)).not.toEqual([])
  })
})

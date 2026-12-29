// The cards of the ready packages (decision 0032: K1, K4, K11), of every type and for every role. What should be on a
// card is worked out here from the definition and the rights, not from the code of the cards.
import { describe, expect, it } from 'vitest'
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { entries, get } from '@qualitek/definition/json'
import { composeFixture } from '@qualitek/definition/testing'
import type { PackageFiles } from '@qualitek/definition/testing'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { rowsToDraw } from '../../src/cards/filled.ts'
import {
  cardOf,
  checkUpdate,
  compileAccess,
  compileRecords,
  effectiveAccess,
  viewDefinition,
} from '../../src/index.ts'
import type { Access, CardDefinition, GroupBox } from '../../src/index.ts'
import {
  person,
  readJson,
  readRealDefinition,
  ROOT,
  THEM,
  US,
  writeGrant,
  writeTarget,
} from '../support.ts'
import {
  boxOf,
  cellsOn,
  ofTable,
  placeOf,
  tabOf,
  turned,
  unwritten,
  writesOn,
} from './card-fixture.ts'

const READY = readRealDefinition()
/** As a project has it that was installed on the 23rd of December 2026. */
const EARLY = ((): JsonObject => {
  const folder = ['apps', 'api', 'src', 'test-support', 'published', 'piping-1.3.0']
  const files = (...path: string[]): Record<string, unknown> =>
    Object.fromEntries(
      readdirSync(join(ROOT, ...path)).map((name) => [name, readJson(...path, name)]),
    )
  const packages = {
    ...{ core: files('packages', 'core'), welding: files('packages', 'welding') },
    piping: files(...folder),
  } as unknown as PackageFiles
  return composeFixture(packages, ['core', 'welding', 'piping'])
})()
const types = (definition: JsonObject): readonly string[] =>
  entries(get(definition, 'record_types')).map(([id]) => id)
const roles = (definition: JsonObject): readonly string[] =>
  entries(get(definition, 'roles')).map(([id]) => id)

/** What has no value yet, or none that can be shown. */
const LEFT_OUT = ['computed', 'rollup', 'file', 'photo']

/** Every value of the type this person is shown somewhere, as a table writes it. */
function expected(definition: JsonObject, access: Access, type: string): readonly string[] {
  const def = get(get(definition, 'record_types'), type)
  const seen = (path: string): boolean =>
    access.record(type, 'read')?.permits.some(({ visible }) => visible.has(path)) === true
  const isShown = ([, field]: [string, JsonValue]): boolean =>
    !LEFT_OUT.includes(get(field, 'type') as string)
  const own = entries(get(def, 'fields'))
    .filter((one) => isShown(one) && seen(one[0]))
    .flatMap(([name, field]) =>
      get(field, 'slots') === true
        ? Array.from({ length: get(field, 'max') as number }, (_, n) => `${name}[${String(n)}]`)
        : [name],
    )
  const inGroups = entries(get(def, 'field_groups')).flatMap(([group, one]) => {
    const list = get(get(definition, 'option_lists'), get(one, 'repeat_over') as string)
    const items = (get(list, 'items') as readonly JsonObject[]).map(({ id }) => id as string)
    return entries(get(one, 'fields'))
      .filter((field) => isShown(field) && seen(`${group}.${field[0]}`))
      .flatMap(([name, field]) => {
        const only = get(field, 'only_for') as readonly string[] | undefined
        return items
          .filter((item) => only === undefined || only.includes(item))
          .map((item) => `${item}.${name}`)
      })
  })
  return [...own, ...inGroups].toSorted()
}

const cards = (definition: JsonObject, access: Access): readonly [string, CardDefinition][] =>
  types(definition).flatMap((type) => {
    const card = cardOf(access, type)
    return card === null ? [] : [[type, card]]
  })

/** Nobody writes them, whatever their rights: the program does, or they are filled in elsewhere. */
const NEVER_TYPED = ['sequence', 'table']
const isNeverTyped = (definition: JsonObject, type: string, field: string): boolean => {
  const [head = '', part] = field.split('.')
  const def = get(get(definition, 'record_types'), type)
  const own =
    part === undefined
      ? get(get(def, 'fields'), head)
      : get(get(get(get(def, 'field_groups'), head), 'fields'), part)
  return NEVER_TYPED.includes(get(own, 'type') as string)
}
/** The field of a place as a role names it: 'k1.reason' is the field 'reason' of the group with the item k1. */
function fieldOf(definition: JsonObject, type: string, path: string): string {
  const [item = '', part] = path.replace(/\[\d+\]$/u, '').split('.')
  if (part === undefined) return item
  const groups = entries(get(get(get(definition, 'record_types'), type), 'field_groups'))
  const found = groups.find(([, one]) => {
    const list = get(get(definition, 'option_lists'), get(one, 'repeat_over') as string)
    const items = (get(list, 'items') as readonly JsonObject[]).map(({ id }) => id)
    return items.includes(item) && get(get(one, 'fields'), part) !== undefined
  })
  return `${found?.[0] ?? '?'}.${part}`
}
const PARTIES = [US, THEM, null]
const RECORDS = PARTIES.flatMap((owner) =>
  PARTIES.flatMap((second) =>
    [US, THEM].flatMap((creator) =>
      [true, false].map((assigned) => ({ owner, second, creator, assigned })),
    ),
  ),
)
/** Whether the check of a write lets this person change the field of some record there can be. */
function isChanged(access: Access, type: string, field: string): boolean {
  if (writeGrant(access, type, 'update') === null) return false
  const marks = (access.record(type, 'read')?.permits ?? []).map(() => true)
  return RECORDS.some((parties) =>
    [THEM, US].some((value) => {
      const target = writeTarget(access, [type, 'update'], { marks, parties })
      return checkUpdate(access, type, target, { [field]: value }).ok
    }),
  )
}

describe.each([
  ['as they are', READY],
  ['of piping 1.3.0', EARLY],
])('the ready packages %s', (_, definition) => {
  const compiled = compileAccess(definition)
  const owner = effectiveAccess(
    compiled,
    person([], { accountOwner: true, isMember: false, partyId: null }),
  )

  it('have a card of every type, with a tab of its own and the history', () => {
    const all = cards(definition, owner)
    expect(all.map(([type]) => type)).toEqual(types(definition))
    expect(all.length).toBeGreaterThan(20)
    for (const [type, card] of all) {
      expect([type, card.tabs[0]?.id, card.tabs.at(-1)?.id]).toEqual([type, 'general', 'history'])
      expect(tabOf(card, 'general')?.boxes.length, type).toBeGreaterThan(0)
    }
  })

  it('show every field a role sees exactly once on its card', () => {
    let count = 0
    for (const role of roles(definition)) {
      const access = effectiveAccess(compiled, person([role]))
      for (const [type, card] of cards(definition, access)) {
        const on = cellsOn(card)
        expect([role, type, on.toSorted()]).toEqual([
          role,
          type,
          expected(definition, access, type),
        ])
        count += on.length
      }
    }
    expect(count).toBeGreaterThan(1000)
  })

  it('say of every field a role changes what it takes, once, and as the tables do', () => {
    const models = compileRecords(definition)
    const views = entries(get(definition, 'views')).filter(
      ([, view]) => get(view, 'type') === 'grid',
    )
    const count = { typed: 0, inTable: 0, inNoTable: 0 }
    for (const role of roles(definition)) {
      const access = effectiveAccess(compiled, person([role]))
      const tables = views.flatMap(([id]) => viewDefinition(access, id, { models })?.view ?? [])
      for (const type of types(definition)) {
        const card = cardOf(access, type, { models })
        if (card === null) continue
        const writes = writesOn(card)
        const at = `${role}, ${type}`
        const places = writes.map(([, write]) => placeOf(write))
        expect(places, at).toEqual(writes.map(([path]) => path))
        const mine = cellsOn(card).filter((path) => {
          const field = fieldOf(definition, type, path)
          return !isNeverTyped(definition, type, field) && isChanged(access, type, field)
        })
        expect([at, places.toSorted()]).toEqual([at, mine.toSorted()])
        expect(JSON.stringify(unwritten(card)), at).not.toContain('"write"')
        // the rest of the card is that of a project nobody writes in
        expect(unwritten(card), at).toEqual(cardOf(access, type))

        const on = new Map(writes)
        const listed = new Set<string>()
        for (const { columns } of tables.filter(({ recordType }) => recordType === type))
          for (const { path, write } of columns) {
            if (write === undefined || write.only === 'create') continue
            expect([at, path, on.get(path)]).toEqual([at, path, ofTable(write)])
            listed.add(path)
          }
        count.typed += places.length
        count.inTable += listed.size
        count.inNoTable += places.filter((path) => !listed.has(path)).length
      }
    }
    expect(count.typed).toBeGreaterThan(900)
    expect(count.inTable).toBeGreaterThan(500)
    expect(count.inNoTable).toBeGreaterThan(50)
  })

  it('give the same cards from a definition whose keys are the other way round', () => {
    const stored = effectiveAccess(
      compileAccess(turned(definition) as JsonObject),
      person([], { accountOwner: true, isMember: false, partyId: null }),
    )
    for (const [type, card] of cards(definition, owner)) {
      const other = cardOf(stored, type)
      expect(other, type).toEqual(card)
      // the order of the option lists is that of the card and may differ; of all that is drawn it may not
      expect(JSON.stringify(other?.tabs.map(({ boxes }) => boxes.map(({ id }) => id)))).toEqual(
        JSON.stringify(card.tabs.map(({ boxes }) => boxes.map(({ id }) => id))),
      )
      expect(cellsOn(other as CardDefinition), type).toEqual(cellsOn(card))
    }
  })

  it('say of a record of the same kind what it is to this one', () => {
    const [, weld] = cards(definition, owner).find(([type]) => type === 'weld') ?? []
    const boxes = weld?.tabs.flatMap((tab) => tab.boxes) ?? []
    expect(boxes.find(({ id }) => id === 'linked:weld.repair_of')?.label).toEqual({
      ...{ tr: 'Weld, Repair of', en: 'Weld, Repair of' },
    })
  })

  it('name a record without a number by a link of it', () => {
    const unnumbered = cards(definition, owner).filter(
      ([type]) => compiled.types.get(type)?.key.length === 0,
    )
    expect(unnumbered.map(([type]) => type).toSorted()).toEqual([
      ...['iso_weld_draft', 'penalty_assignment', 'tp_document', 'wpqt_result'],
    ])
    for (const [type, { header }] of unnumbered) {
      expect(header.namedBy?.length, type).toBeGreaterThan(0)
      expect(header.fields.length, type).toBeGreaterThan(0)
    }
  })
})

describe('the card of a weld and of an isometric', () => {
  const card = (type: string): CardDefinition => {
    const owner = person([], { accountOwner: true, isMember: false, partyId: null })
    const found = cardOf(effectiveAccess(compileAccess(READY), owner), type)
    if (found === null) throw new Error(`no card of ${type}`)
    return found
  }
  const headerPaths = (type: string): readonly string[] =>
    card(type).header.fields.map(({ path }) => path)

  it('say under the number what tells it apart', () => {
    expect(headerPaths('weld')).toEqual(['weld_type', 'size_inch', 'company'])
    expect(headerPaths('isometric')).toEqual(['revision', 'line', 'area'])
  })

  it('has the welds and then the spools of an isometric, each in a tab', () => {
    expect(card('isometric').tabs.map(({ id, label }) => [id, label])).toEqual([
      ['general', null],
      ['linked:weld.iso', { tr: 'Welds', en: 'Welds' }],
      ['linked:spool.iso', { tr: 'Spools', en: 'Spools' }],
      ['links', null],
      ['history', null],
    ])
  })

  it('keeps what an isometric belongs to and the rest of it in the first tab', () => {
    const boxes = tabOf(card('isometric'), 'general')?.boxes ?? []
    expect(
      boxes.map((box) => [box.id, box.kind === 'facts' ? box.fields.map(({ path }) => path) : []]),
    ).toEqual([
      ['parents', ['line', 'fabrication_company']],
      [
        'rest',
        [
          ...['iso_no', 'revision', 'area', 'erection_company', 'uploaded_by'],
          ...['fluid_code', 'piping_class', 'size_inch'],
        ],
      ],
    ])
  })
})

describe('the methods of a weld', () => {
  const box = (definition: JsonObject, role = 'qc_engineer'): GroupBox =>
    trials(cardOf(effectiveAccess(compileAccess(definition), person([role])), 'weld'))
  const trials = (card: CardDefinition | null): GroupBox => {
    if (card === null) throw new Error('no card of a weld')
    expect(tabOf(card, 'group:ndt')?.label).toEqual({ tr: 'NDT', en: 'NDT' })
    expect(tabOf(card, 'general')?.boxes.map(({ id }) => id)).not.toContain('group:ndt')
    return boxOf(card, 'group', 'group:ndt')
  }
  const drawn = (one: GroupBox, ndt: object): readonly string[] =>
    rowsToDraw(one, { ndt }).map(({ item }) => item)

  it('are those a rule asks for: one of 0 percent is not drawn, whatever wrote its number', () => {
    const ready = box(READY)
    expect(ready.columns.map(({ path, aside }) => [path, aside])).toEqual([
      ['group_rate', undefined],
      ['group_rule', true],
    ])
    const values = {
      rt: { group_rate: 10, group_rule: 'NDT-001' },
      ut: { group_rate: 0, group_rule: 'NDT-001' },
      pwht: { group_rate: null, group_rule: null },
      mt_pt: { group_rate: 100, group_rule: null },
    }
    expect(drawn(ready, values)).toEqual(['mt_pt', 'rt'])
    expect(drawn(ready, {})).toEqual([])
  })

  it('are so in a project of an earlier version too, where one field of them is not waiting', () => {
    const early = box(EARLY)
    expect(early.columns.map(({ path }) => path)).toEqual(['requirement_percent'])
    const values = { rt: { requirement_percent: 10 }, ut: { requirement_percent: 0 }, pmi: {} }
    expect(drawn(early, values)).toEqual(['rt'])
  })
})

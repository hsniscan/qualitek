// What the card says is written on it (decision 0032, 7b: Y1): of a made-up type with a field of every kind that is
// typed into, each answer written by hand. Of definitions drawn at random and of the ready packages the other two files.
import { describe, expect, it } from 'vitest'
import { compileRecords, viewDefinition } from '../../src/index.ts'
import type { CardDefinition } from '../../src/index.ts'
import { ENTRY, JOINT_VIEW, RECORDS, writerWith } from '../entry-fixture.ts'
import { change, role } from '../support.ts'
import { named } from '../view-fixture.ts'
import {
  accessTo,
  boxOf,
  card,
  CARDS,
  ofTable,
  typedCard,
  unwritten,
  writesOn,
} from './card-fixture.ts'

const joint = (roles = ['writer'], definition = ENTRY): CardDefinition =>
  typedCard(definition, { id: 'joint', roles })
const pathsOf = (one: CardDefinition): readonly string[] => writesOn(one).map(([path]) => path)

const readsWriter = (): typeof CARDS =>
  change(CARDS, {
    at: ['roles', 'reader'],
    set: role({
      records: { asset: ['read', 'update'], job: ['read'], person: ['read'], doc: ['read'] },
    }),
  })

const TYPED = [
  ...['firm', 'plan', 'piece', 'tester', 'joint_no', 'zone', 'ways', 'size', 'span', 'made_on'],
  ...['remarks', 'is_spare', 'spare_of', 'hands[0]', 'hands[1]', 'gang', 'helpers', 'boss'],
  ...['left.heat', 'left.metal', 'right.heat', 'right.metal', 'old.heat', 'old.metal', 'grade'],
].toSorted()

describe('what is written on a card', () => {
  it('is every field the person changes, whether a table has it or not', () => {
    expect(pathsOf(joint()).toSorted()).toEqual(TYPED)
    // without any table, and with one that is only looked at
    const bare = change(
      ENTRY,
      { at: ['views', 'joints'], remove: true },
      { at: ['modules', 'jobs', 'menu'], set: [] },
    )
    const looked = change(ENTRY, { at: ['views', 'joints'], set: { ...JOINT_VIEW, edit: 'none' } })
    for (const definition of [bare, looked])
      expect(pathsOf(joint(['writer'], definition)).toSorted()).toEqual(TYPED)
  })

  it('is what the column of the table says, but for the record that could be opened from it', () => {
    for (const roles of [['writer'], ['fixer'], ['own_writer'], ['helper'], ['opener', 'helper']]) {
      const on = new Map(writesOn(joint(roles)))
      const models = compileRecords(ENTRY)
      const view = viewDefinition(accessTo(ENTRY, roles), 'joints', { models })?.view
      const columns = (view?.columns ?? []).filter(
        // of an item out of use the table says beside that no new record takes it
        ({ path, write }) =>
          write !== undefined && write.only !== 'create' && !path.startsWith('old.'),
      )
      expect(columns.length).toBeGreaterThan(15)
      for (const { path, write } of columns)
        expect([path, on.get(path)]).toEqual([path, ofTable(write ?? {})])
    }
    expect(JSON.stringify(joint())).not.toMatch(/"opens":\{/)
  })

  it('has the place of a link, and leaves the item of a group to the row', () => {
    const one = joint()
    expect(boxOf(one, 'places', 'places:hands').fields.map(({ write }) => write)).toEqual([
      { field: 'hands', slot: 0, required: false, link: true },
      { field: 'hands', slot: 1, required: false, link: true },
    ])
    const { columns, rows } = boxOf(one, 'group', 'group:sides')
    expect(rows.map(({ item }) => item)).toContain('old')
    // the first row is of an item in use or not: the column says the same
    expect(columns.map(({ path, write }) => [path, write])).toEqual(
      ['heat', 'metal'].map((name) => [
        name,
        { field: `sides.${name}`, required: false, max: 500 },
      ]),
    )
    const items = [
      { id: 'old', label: named('old'), active: false },
      { id: 'left', label: named('left') },
    ]
    const turned = joint(
      ['writer'],
      change(ENTRY, { at: ['option_lists', 'ends', 'items'], set: items }),
    )
    expect(boxOf(turned, 'group', 'group:sides').columns).toEqual(columns)
    // of a role that opens none it is said of every column
    const fixed = boxOf(joint(['fixer']), 'group', 'group:sides').columns
    expect(fixed.map(({ write }) => write?.only)).toEqual(['update', 'update'])
  })

  it('is said once: not under the number, in the list of the links or beside a link', () => {
    const at = ['views', 'joint_card']
    const set = {
      ...{ type: 'detail', module: 'jobs', label: named('joint card'), record_type: 'joint' },
      header: ['size', 'hands[0]', 'left.heat', 'zone'],
      sections: [{ label: named('A'), fields: ['left.heat', 'hands[1]', 'size', 'plan.zone'] }],
    }
    const one = joint(['writer'], change(ENTRY, { at, set }))
    expect(one.header.fields.map(({ path }) => path)).toEqual(set.header)
    expect(pathsOf(one).toSorted()).toEqual(TYPED)
    expect(JSON.stringify(unwritten(one))).not.toContain('"write"')
    const own = boxOf(one, 'links', 'own_links').fields
    expect(own.map(({ path }) => path)).toEqual(expect.arrayContaining(['hands', 'gang', 'plan']))
    expect(own.filter((field) => 'write' in field)).toEqual([])
    // alone in a section the cell of a group names its item, as no row does it
    const [cell] = boxOf(one, 'facts', 'section').fields
    expect(cell?.write).toEqual({ field: 'sides.heat', item: 'left', required: false, max: 500 })
  })
})

describe('nothing is written on a card', () => {
  const untyped = (one: CardDefinition): void => {
    expect(one.tabs.length).toBeGreaterThan(1)
    expect(JSON.stringify(one)).not.toContain('"write"')
  }

  it('by whoever only looks, or only opens records', () => {
    untyped(joint(['looker']))
    untyped(joint(['opener']))
  })

  it('in a project that is not written in any more', () => {
    untyped(card(CARDS))
    const roles = readsWriter()
    expect(pathsOf(typedCard(roles)).length).toBeGreaterThan(10)
    untyped(card(roles))
  })

  it('of a type whose records cannot be written with this definition', () => {
    const at = ['record_types', 'joint', 'fields', 'joint_no', 'pattern']
    const broken = change(ENTRY, { at, set: '(' })
    expect(compileRecords(broken).types.get('joint')?.ready).toBe(false)
    untyped(joint(['writer'], broken))
  })
})

describe('a field the person does not write', () => {
  const with_ = (more: object, records: object = RECORDS): CardDefinition =>
    joint(['writer'], change(ENTRY, writerWith({ records, ...more })))

  it('takes nothing, and says it of itself only', () => {
    const readonly = { joint: ['size', 'hands', 'sides.heat'] }
    const gone = ['size', 'hands[0]', 'hands[1]', 'left.heat', 'right.heat', 'old.heat']
    const paths = pathsOf(with_({ readonly_fields: readonly }))
    expect(paths.toSorted()).toEqual(TYPED.filter((path) => !gone.includes(path)))
  })

  it('that is closed is named by no other: not by the link it narrows', () => {
    const narrowed = (one: CardDefinition): unknown =>
      writesOn(one).find(([path]) => path === 'piece')?.[1].within
    expect(narrowed(with_({}))).toEqual(['plan'])
    const closed = with_({ hidden_fields: { joint: ['plan', 'sides.metal'] } })
    expect(pathsOf(closed)).toContain('piece')
    expect(narrowed(closed)).toBeUndefined()
    expect(JSON.stringify(closed)).not.toMatch(/plan|metal/)
  })
})

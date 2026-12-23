import { describe, expect, it } from 'vitest'
import type { HasScreen } from '../modules/ready-views.ts'
import { MENU, menuModule, named, type MenuViewFixture } from '../test/fixtures.ts'
import {
  chosenDiscipline,
  entryModule,
  firstModuleOf,
  firstView,
  menuParts,
  type MenuParts,
} from './menu-model.ts'

const view = (id: string, type: string): MenuViewFixture => ({
  ...{ id, type, label: named(id) },
  description: null,
})
const [boardOnly, both, listOnly, shared] = [
  menuModule('north_a', 'A', 'north', [view('a_board', 'dashboard')]),
  menuModule('north_b', 'B', 'north', [view('b_board', 'dashboard'), view('b_list', 'grid')]),
  menuModule('south_a', 'C', 'south', [view('c_list', 'grid')]),
  menuModule('visitors', 'D', null, [view('d_list', 'grid')]),
]
const menu = {
  disciplines: [
    { id: 'north', label: named('Kuzey') },
    { id: 'south', label: named('Güney') },
  ],
  // As the server sends them: by their own order, not by that of the menu.
  modules: [shared, boardOnly, listOnly, both],
}
const none: HasScreen = () => false
const lists: HasScreen = (type) => type === 'grid'
const idsOf = ({ own, shared: rest }: MenuParts): readonly (readonly string[])[] =>
  [own, rest].map((modules) => modules.map(({ id }) => id))

describe('the parts of the menu', () => {
  it('are the modules of the chosen line of work, then the shared ones, in the order sent', () => {
    expect(idsOf(menuParts(menu, 'north'))).toEqual([['north_a', 'north_b'], ['visitors']])
    expect(idsOf(menuParts(menu, 'south'))).toEqual([['south_a'], ['visitors']])
  })

  it('are only the shared ones without a line of work', () => {
    expect(idsOf(menuParts(menu, null))).toEqual([[], ['visitors']])
  })
})

describe('the line of work', () => {
  it.each([
    ['the wanted one', 'south', 'south'],
    ['the first after a reload', null, 'north'],
    ['the first when the wanted one is no longer there', 'east', 'north'],
  ])('is %s', (_name, wanted, expected) => {
    expect(chosenDiscipline(menu, wanted)).toBe(expected)
  })

  it('is none where the project has none, or no menu yet', () => {
    expect(chosenDiscipline({ disciplines: [], modules: [shared] }, 'north')).toBeNull()
    expect(chosenDiscipline(undefined, 'north')).toBeNull()
  })
})

describe('where things open', () => {
  it('a module opens with its first view that can be drawn, otherwise with the first', () => {
    expect(firstView(both, lists)?.id).toBe('b_list')
    expect(firstView(both, none)?.id).toBe('b_board')
  })

  it('a line of work opens with its first module that can be drawn, otherwise with the first', () => {
    expect(firstModuleOf(menu, 'north', lists)?.id).toBe('north_b')
    expect(firstModuleOf(menu, 'north', none)?.id).toBe('north_a')
    expect(firstModuleOf(menu, 'east', none)).toBeUndefined()
  })

  it('a project opens with the first of the menu, from top to bottom, that can be drawn', () => {
    // The shared module was sent first and stands last.
    expect(entryModule(menu, lists)?.id).toBe('north_b')
    expect(entryModule({ ...menu, modules: [shared, boardOnly] }, lists)?.id).toBe('visitors')
  })

  it('a project without anything to draw has no first module', () => {
    expect(entryModule(menu, none)).toBeUndefined()
    expect(entryModule(MENU, none)).toBeUndefined()
    expect(entryModule({ disciplines: [], modules: [] }, lists)).toBeUndefined()
  })
})

// Which of its columns a table offers as a file, and to whom (decision 0035 §2, §8).
import type { JsonObject } from '@qualitek/definition'
import { arr, entries, get } from '@qualitek/definition/json'
import { describe, expect, it } from 'vitest'
import { compileAccess, effectiveAccess, viewDefinition } from '../src/index.ts'
import type { ViewDefinition } from '../src/index.ts'
import { change, person, readRealDefinition, role } from './support.ts'

const LOG = 'weld_log_grid'
const modules = entries(get(readRealDefinition(), 'modules')).map(([id]) => id)
const made = (actions: readonly string[], hidden: readonly string[] = []): JsonObject => ({
  ...(role({ records: { weld: actions } }) as JsonObject),
  modules,
  ...(hidden.length === 0 ? {} : { hidden_fields: { weld: hidden } }),
})
const definition = change(
  readRealDefinition(),
  { at: ['roles', 'sees'], set: made(['read']) },
  { at: ['roles', 'exports'], set: made(['read', 'export']) },
  { at: ['roles', 'exports_less'], set: made(['read', 'export'], ['size_inch']) },
)
const viewOf = (from: JsonObject, roles: string[], view = LOG): ViewDefinition | undefined =>
  viewDefinition(effectiveAccess(compileAccess(from), person(roles)), view)?.view
const columnsOf = (view: ViewDefinition | undefined): readonly string[] | undefined =>
  view?.columns.map(({ path }) => path)

describe('what goes into a file', () => {
  it('every ready table that offers one gives it to whoever exports everything', () => {
    const tables = entries(get(definition, 'views')).filter(([, view]) =>
      arr(get(view, 'export')).includes('xlsx'),
    )
    expect(tables.length).toBeGreaterThan(3)
    const access = effectiveAccess(compileAccess(definition), person([], { accountOwner: true }))
    const closed = tables.flatMap(([id]) => {
      const view = viewDefinition(access, id)?.view
      return view === undefined || view.exports !== null ? [] : [id]
    })
    expect(closed).toEqual([])
  })

  it('reading gives none; nor does a view that offers no workbook', () => {
    expect(viewOf(definition, ['sees'])).toMatchObject({ exports: null })
    const without = change(definition, { at: ['views', LOG, 'export'], remove: true })
    expect(viewOf(without, ['exports'])).toMatchObject({ exports: null })
  })

  it('only what the exporting role shows, in the order of the table, whatever another role reads', () => {
    const view = viewOf(definition, ['exports_less', 'sees'])
    expect(columnsOf(view)).toContain('size_inch')
    expect(view?.exports?.columns).not.toContain('size_inch')
    const own = viewOf(definition, ['exports_less'])
    expect(view?.exports?.columns).toEqual(own?.exports?.columns)
    const order = columnsOf(view)?.filter((path) => view?.exports?.columns.includes(path))
    expect(view?.exports?.columns).toEqual(order)
  })

  it('a table chosen by what the person may not export is not offered: its rows would be others', () => {
    const where = { field: 'size_inch', gt: 1 }
    const ruled = change(definition, { at: ['views', LOG, 'where'], set: where })
    expect(viewOf(ruled, ['exports_less', 'sees'])).toMatchObject({ exports: null })
    expect(viewOf(ruled, ['exports'])?.exports).not.toBeNull()
  })
})

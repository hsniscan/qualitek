// What a drawing gives to a weld that is typed in a row under the weld log (decision 0024 §5.1, 137): the cells of the
// page (apps/web/src/grid/write) on the real server, a real database and the repository's own packages. A project keeps
// the packages it was installed with: with the ones of before, nothing of it is there.
import { randomUUID } from 'node:crypto'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { ApiResult } from '../../../web/src/api/contract.ts'
import type { GridColumn, GridRow } from '../../../web/src/grid/types.ts'
import {
  createCellWrites,
  spotOf,
  type CellWrites,
} from '../../../web/src/grid/write/cell-writes.ts'
import { NOTHING_KEPT } from '../../../web/src/grid/write/keeper.ts'
import { createWriteStore, type WriteStore } from '../../../web/src/grid/write/write-store.ts'
import { translator } from '../../../web/src/messages.ts'
import { loadCatalog } from '../packages/catalog.ts'
import { packagesDeps } from '../packages/setup.ts'
import { createDbHarness, type DbHarness } from '../test-support/db-harness.ts'
import { installed, ownedProject } from '../test-support/installs.ts'
import { packageFolder } from '../test-support/package-folder.ts'
import {
  newMember,
  newParty,
  personOf,
  type Person,
  type Place,
} from '../test-support/people-db.ts'

const ALL = ['core', 'welding', 'piping']
/** The last version whose tables give nothing. */
const BEFORE = '1.5.2'

interface Site {
  readonly place: Place
  readonly quality: Person
  readonly us: string
  /** The only spool, of ISO-1. */
  readonly spool: string
  /** The number of a drawing -> its id; ISO-1 has an area and a line, ISO-2 only another area, ISO-3 nothing. */
  readonly drawings: ReadonlyMap<string, string>
}
let h: DbHarness | undefined
let [now, then] = [undefined, undefined] as unknown as [Site, Site]

const dataOf = <T>(result: ApiResult<T>): T => {
  if (!result.ok) throw new Error(JSON.stringify(result.error))
  return result.data
}
async function siteOf(app: Hono, db: DbHarness['db']): Promise<Site> {
  const own = await ownedProject(app)
  await installed(app, own, ALL)
  const place = { ...own, page: personOf(app, own.user).page }
  const us = await newParty(place, 'subcontractor')
  const staff = await newParty(place, 'main_contractor')
  const member = (role: string): Promise<Person> =>
    newMember(app, db, place, { roleKeys: [role], partyId: staff })
  const [quality, boss] = [await member('qc_engineer'), await member('project_manager')]
  const there = async (type: string, values: object): Promise<string> => {
    const id = randomUUID()
    const asked = { requestId: randomUUID(), person: boss.user.id, id, values: { ...values } }
    dataOf(await boss.page.createRecord(place.projectId, type, asked))
    return id
  }
  const line = await there('line', { line_no: 'L-100' })
  const drawing = (iso_no: string, more: object): Promise<string> =>
    there('isometric', { iso_no, revision: '0', fabrication_company: us, ...more })
  const drawings = new Map([
    ['ISO-1', await drawing('ISO-1', { area: 'area_01', line: { id: line } })],
    ['ISO-2', await drawing('ISO-2', { area: 'area_02' })],
    ['ISO-3', await drawing('ISO-3', {})],
  ])
  const iso = { id: drawings.get('ISO-1') }
  const spool = await there('spool', { iso, spool_no: 'SP-01', company: us })
  return { place, quality, us, spool, drawings }
}

beforeAll(async () => {
  h = await createDbHarness()
  now = await siteOf(h.app({ packages: packagesDeps(loadCatalog()) }).app, h.db)
  const folder = packageFolder()
  try {
    folder.copyReal('core')
    folder.copyReal('welding')
    folder.copyPublished('piping', BEFORE)
    folder.lock()
    then = await siteOf(h.app({ packages: packagesDeps(loadCatalog(folder.dir)) }).app, h.db)
  } finally {
    folder.remove()
  }
}, 120_000)
afterAll(async () => {
  await h?.close()
})

interface Table {
  readonly store: WriteStore
  /** The next row, with what comes along from the last one; `filter`: by which the table is filtered. */
  readonly add: (filter?: Readonly<Record<string, unknown>>) => GridRow
  readonly type: (row: GridRow, path: string, text: string) => void
  readonly company: (row: GridRow, id: string) => void
  readonly shows: (row: GridRow, path: string) => unknown
  readonly leave: () => Promise<void>
  /** How often names and lists were asked for. */
  readonly asked: () => readonly number[]
}
async function weldLog({ place, quality: { page, user } }: Site): Promise<Table> {
  const view = dataOf(await page.view(place.projectId, 'weld_log_grid'))
  const columns: readonly GridColumn[] = view.columns
  const calls = { resolve: 0, options: 0 }
  const client = {
    ...page,
    resolve: (...asked: Parameters<typeof page.resolve>) => {
      calls.resolve += 1
      return page.resolve(...asked)
    },
    options: (...asked: Parameters<typeof page.options>) => {
      calls.options += 1
      return page.options(...asked)
    },
  }
  const store = createWriteStore({
    ...{ client, person: user.id, project: place.projectId, newId: randomUUID },
    keeper: {
      open: () => Promise.resolve(NOTHING_KEPT),
      save: () => false,
      forget: () => undefined,
      close: () => undefined,
    },
    clock: {
      now: () => Date.now(),
      after: (ms, run) => {
        const timer = setTimeout(run, ms < 20_000 ? ms / 100 : ms)
        return () => {
          clearTimeout(timer)
        }
      },
    },
  })
  const table = {
    ...{ id: view.id, type: view.recordType, columns: columns.map(({ path }) => path) },
    spots: columns.flatMap((column) => spotOf(column) ?? []),
  }
  const writes: CellWrites = createCellWrites({
    ...{ store, view: table, columns, create: view.create, today: () => '2026-12-26' },
    context: { t: translator('tr'), locale: 'tr', lists: view.lists },
    ask: () => Promise.resolve(null),
    parts: {} as Parameters<typeof createCellWrites>[0]['parts'],
  })
  const columnAt = (path: string): GridColumn => {
    const found = columns.find((one) => one.path === path)
    if (found === undefined) throw new Error(`no column ${path}`)
    return found
  }
  return {
    store,
    add: (filter = {}) => {
      const added = writes.addRow(writes.newRows(0), filter)
      if (added === null) throw new Error('no row is added')
      return added.row
    },
    type: (row, path, text) => {
      writes.commit(row, columnAt(path), { text, isByKey: false })
    },
    company: ({ id }, value) => {
      store.write({ view: table, record: id, spot: { field: 'company' } }, { text: 'x', value })
    },
    shows: ({ id }, path) => {
      const spot = spotOf(columnAt(path))
      const cell = spot === null ? undefined : store.seen().cellAt(id, spot)
      return cell?.value === undefined ? null : (cell.shown ?? cell.value)
    },
    leave: async () => {
      store.stand(null)
      await vi.waitFor(
        () => {
          const { waiting, problems, newRows } = store.seen()
          const open = newRows.filter((one) => one.openedAt === null)
          expect([waiting, problems, open]).toEqual([0, [], []])
        },
        { timeout: 20_000, interval: 5 },
      )
    },
    asked: () => [calls.resolve, calls.options],
  }
}
const known = (check: () => void): Promise<void> => vi.waitFor(check, { timeout: 20_000 })

/** Area and line of a weld, as the server has them. */
async function saved({ place, quality }: Site, id: string): Promise<readonly unknown[]> {
  const { values } = dataOf(await quality.page.record(place.projectId, 'weld', id))
  const { area, line } = values as {
    readonly area: unknown
    readonly line: { readonly items: readonly { readonly key: string }[] }
  }
  return [area, line.items.map(({ key }) => key).join()]
}
let count = 0
function begun(site: Site, table: Table, iso: string): GridRow {
  count += 1
  const row = table.add()
  table.type(row, 'iso', iso)
  table.type(row, 'weld_no', `W${String(count + 10)}`)
  table.company(row, site.us)
  table.type(row, 'weld_type', 'BW')
  return row
}

describe('a weld in a row under the weld log', () => {
  it('begins with the area and the line of its drawing, and is saved with them', async () => {
    const table = await weldLog(now)
    const row = begun(now, table, 'ISO-1')
    await table.leave()
    expect(await saved(now, row.id)).toEqual(['area_01', 'L-100'])
    // the row after it, though this one was changed by hand
    const second = begun(now, table, 'ISO-1')
    await known(() => {
      expect(table.shows(second, 'line')).toBe('L-100')
    })
    table.type(second, 'area', 'Area 02')
    const third = table.add()
    expect([table.shows(second, 'area'), table.shows(third, 'area')]).toEqual([
      ...['area_02', 'area_01'],
    ])
    table.store.accept(third.id)
    await table.leave()
    expect(await saved(now, second.id)).toEqual(['area_02', 'L-100'])
    expect(await saved(now, third.id)).toEqual(['area_01', 'L-100'])
    // twice the drawing was typed: that is all that was asked
    expect(table.asked()).toEqual([2, 0])
  })

  it('takes those of another drawing instead, and nothing where that has nothing', async () => {
    const table = await weldLog(now)
    const row = begun(now, table, 'ISO-1')
    table.type(row, 'iso', 'ISO-2')
    await table.leave()
    expect(await saved(now, row.id)).toEqual(['area_02', ''])
    const next = begun(now, table, 'ISO-3')
    await table.leave()
    expect(await saved(now, next.id)).toEqual([null, ''])
  })

  it.each([
    ['now', () => now, ['area_01', 'L-100']],
    ['installed before', () => then, ['area_03', '']],
  ] as const)(
    'has the spool and the diameter of the row before in a table filtered by the drawing, project %s',
    async (_what, site, second) => {
      const table = await weldLog(site())
      const filter = { iso: site().drawings.get('ISO-1') }
      count += 1
      const row = table.add(filter)
      for (const [path, text] of [
        ['spool', 'SP-01'],
        ['weld_no', `W${String(count + 10)}`],
        ['weld_type', 'BW'],
        ['size_inch', '6'],
        ['area', 'Area 03'],
      ] as const)
        table.type(row, path, text)
      table.company(row, site().us)
      await known(() => {
        expect(table.shows(row, 'spool')).toBe(site().spool)
      })
      const asked = table.asked()
      const next = table.add(filter)
      expect([table.shows(next, 'spool'), table.shows(next, 'size_inch')]).toEqual(['SP-01', 6])
      table.store.accept(next.id)
      await table.leave()
      count += 1
      // all of it is known from the row before
      expect(table.asked()).toEqual(asked)
      const { projectId } = site().place
      const { values } = dataOf(await site().quality.page.record(projectId, 'weld', next.id))
      expect(values).toMatchObject({ size_inch: 6, spool: { items: [{ id: site().spool }] } })
      expect(await saved(site(), row.id)).toEqual(['area_03', second[1]])
      expect(await saved(site(), next.id)).toEqual(second)
    },
  )

  it('is given nothing in a project that was installed before', async () => {
    const { page } = then.quality
    const { create } = dataOf(await page.view(then.place.projectId, 'weld_log_grid'))
    const iso = create?.carry.find(({ path }) => path === 'iso')
    expect(iso?.with).toEqual(
      expect.arrayContaining(['line', 'area', 'spool', 'piping_class']) as unknown,
    )
    expect(iso).not.toHaveProperty('gives')
    const asked = { field: 'iso', person: then.quality.user.id, resolve: [{ text: 'ISO-1' }] }
    const { resolved } = dataOf(await page.resolve(then.place.projectId, 'weld', asked))
    expect(resolved).toEqual([{ id: then.drawings.get('ISO-1') }])
    const table = await weldLog(then)
    const row = begun(then, table, 'ISO-1')
    table.type(row, 'area', 'Area 03')
    const next = table.add()
    // what stood in the row before, as ever
    expect(table.shows(next, 'area')).toBe('area_03')
    table.store.accept(next.id)
    await table.leave()
    expect(await saved(then, row.id)).toEqual(['area_03', ''])
    expect(await saved(then, next.id)).toEqual(['area_03', ''])
  })
})

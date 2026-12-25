// A weld that is typed in a row under the weld log and the rates of the rule table (decision 0024 §5, decision 0030
// §2): the rows of the page (apps/web/src/grid/write) on the real server, a real database and the repository's own
// packages. What the row shows by itself is not what the person says: the rules write over it.
import { randomUUID } from 'node:crypto'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { ApiResult } from '../../../web/src/api/contract.ts'
import type { GridColumn, GridRow } from '../../../web/src/grid/types.ts'
import type { CellSpot } from '../../../web/src/grid/write/cell-spot.ts'
import { ruleOf, spotOf } from '../../../web/src/grid/write/cell-writes.ts'
import { NOTHING_KEPT } from '../../../web/src/grid/write/keeper.ts'
import { newRowsOf, type NewRows } from '../../../web/src/grid/write/new-rows.ts'
import { createWriteStore, type WriteStore } from '../../../web/src/grid/write/write-store.ts'
import { translator } from '../../../web/src/messages.ts'
import { loadCatalog } from '../packages/catalog.ts'
import { packagesDeps } from '../packages/setup.ts'
import { createDbHarness, type DbHarness } from '../test-support/db-harness.ts'
import { installed, ownedProject } from '../test-support/installs.ts'
import {
  newMember,
  newParty,
  personOf,
  type Person,
  type Place,
} from '../test-support/people-db.ts'

let h: DbHarness | undefined
let app: Hono
let place: Place
let people: Readonly<Record<string, Person>> = {}
let us = ''

const dataOf = <T>(result: ApiResult<T>): T => {
  if (!result.ok) throw new Error(JSON.stringify(result.error))
  return result.data
}
const who = (role: string): Person => {
  const one = people[role]
  if (one === undefined) throw new Error(`nobody is ${role}`)
  return one
}
async function there(role: string, type: string, values: object): Promise<string> {
  const id = randomUUID()
  const { page, user } = who(role)
  const asked = { requestId: randomUUID(), person: user.id, id, values: { ...values } }
  dataOf(await page.createRecord(place.projectId, type, asked))
  return id
}

beforeAll(async () => {
  h = await createDbHarness()
  app = h.app({ packages: packagesDeps(loadCatalog()) }).app
  const own = await ownedProject(app)
  await installed(app, own, ['core', 'welding', 'piping'])
  place = { ...own, page: personOf(app, own.user).page }
  us = await newParty(place, 'subcontractor')
  const staff = await newParty(place, 'main_contractor')
  const { db } = h
  const member = async (role: string): Promise<readonly [string, Person]> => [
    role,
    await newMember(app, db, place, { roleKeys: [role], partyId: staff }),
  ]
  people = Object.fromEntries([await member('qc_engineer'), await member('project_manager')])
  await there('qc_engineer', 'ndt_rule', {
    ...{ weld_types: ['bw'], size_min: 2, vt_rate: 50 },
    rates: { rt: { percent: 10 } },
  })
})
afterAll(async () => {
  await h?.close()
})

interface Table {
  readonly store: WriteStore
  readonly rows: NewRows
  readonly type: (row: GridRow, path: string, value: string | number | null) => void
  /** What a cell of the row says, saved or not. */
  readonly shows: (row: GridRow, path: string) => unknown
  /** They go to no row at all, and all that can be saved is. */
  readonly leave: () => Promise<void>
}
/** The weld log as this person has it. */
async function weldLog({ page, user }: Person): Promise<Table> {
  const { view } = { view: dataOf(await page.view(place.projectId, 'weld_log_grid')) }
  const columns: readonly GridColumn[] = view.columns
  const columnAt = (path: string): GridColumn => {
    const found = columns.find((one) => one.path === path)
    if (found === undefined) throw new Error(`no column ${path}`)
    return found
  }
  const spotAt = (path: string): CellSpot => spotOf(columnAt(path)) ?? { field: path }
  const store = createWriteStore({
    ...{ client: page, person: user.id, project: place.projectId, newId: randomUUID },
    keeper: {
      open: () => Promise.resolve(NOTHING_KEPT),
      save: () => false,
      forget: () => undefined,
      close: () => undefined,
    },
    clock: {
      now: () => Date.now(),
      after: (ms, run) => {
        const timer = setTimeout(run, ms / 100)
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
  const context = { t: translator('tr'), locale: 'tr', lists: view.lists } as const
  const rows = newRowsOf({
    ...{ store, view: table, columns, context, create: view.create, spotOf, newId: randomUUID },
    ruleOf: (column) => ruleOf(column, context),
    isAsked: () => false,
    unnamed: '?',
  })
  return {
    ...{ store, rows },
    type: ({ id }, path, value) => {
      const at = { view: table, record: id, spot: spotAt(path) }
      store.write(at, { text: String(value ?? ''), value })
    },
    shows: ({ id }, path) => {
      const cell = store.seen().cellAt(id, spotAt(path))
      if (cell !== undefined) return cell.value
      const { values } = store.seen().newRows.find(({ record }) => record === id)?.row ?? {}
      return values?.[path]
    },
    leave: async () => {
      store.stand(null)
      await vi.waitFor(
        () => {
          const { waiting, problems, newRows } = store.seen()
          expect([waiting, problems, newRows.filter((one) => one.openedAt === null)]).toEqual([
            ...[0, [], []],
          ])
        },
        { timeout: 20_000, interval: 5 },
      )
    },
  }
}

/** 'RT and its number', 'VT and its number', as the quality engineer reads them. */
async function rates(id: string): Promise<readonly string[]> {
  const record = dataOf(await who('qc_engineer').page.record(place.projectId, 'weld', id))
  const { vt_rate, vt_rule, ndt } = record.values as Readonly<Record<string, unknown>> & {
    readonly ndt?: { readonly rt?: Readonly<Record<string, unknown>> }
  }
  const text = (...all: unknown[]): string =>
    all.map((one) => (one ?? '-') as string | number).join(' ')
  return [text(ndt?.rt?.['group_rate'], ndt?.rt?.['group_rule']), text(vt_rate, vt_rule)]
}

let count = 0
/** A butt weld of 4 inches in a drawing of its own, that has not been left. */
async function begun(table: Table): Promise<GridRow> {
  count += 1
  const iso = await there('project_manager', 'isometric', {
    ...{ iso_no: `ISO-${String(count)}`, revision: '0', fabrication_company: us },
  })
  const added = table.rows.add([], {})
  if (added === null) throw new Error('no row is added')
  const { row } = added
  for (const [path, value] of Object.entries({ company: us, iso, weld_no: 'W01', weld_type: 'bw' }))
    table.type(row, path, value)
  table.type(row, 'size_inch', 4)
  return row
}

describe.each(['qc_engineer', 'project_manager'])('a new row of the %s', (role) => {
  it('shows the default, is given the rates of the rules, and shows those', async () => {
    const table = await weldLog(who(role))
    const row = await begun(table)
    expect(table.shows(row, 'vt_rate')).toBe(100)
    await table.leave()
    expect(await rates(row.id)).toEqual(['10 NDT-001', '50 NDT-001'])
    expect([table.shows(row, 'vt_rate'), table.shows(row, 'vt_rule')]).toEqual([50, 'NDT-001'])
    // and goes on following them
    table.type(row, 'size_inch', 1)
    await table.leave()
    expect(await rates(row.id)).toEqual(['- -', '100 -'])
  })

  it('does not hand the rates of its rules on to the row after it', async () => {
    const table = await weldLog(who(role))
    const row = await begun(table)
    await table.leave()
    const [saved] = table.rows.rows(0)
    const next = saved === undefined ? null : table.rows.add([saved], null)
    if (next === null) throw new Error('no second row')
    expect([table.shows(next.row, 'vt_rate'), table.shows(next.row, 'size_inch')]).toEqual([100, 4])
    // of a size no rule is for: what stood in the row before would be wrong here
    table.type(next.row, 'size_inch', 1)
    await table.leave()
    expect(await rates(row.id)).toEqual(['10 NDT-001', '50 NDT-001'])
    expect(await rates(next.row.id)).toEqual(['- -', '100 -'])
  })
})

describe('what the quality engineer types over the default', () => {
  it.each([
    ['another rate', 70, '70 -'],
    ['the default itself', 100, '100 -'],
    ['nothing', null, '- -'],
  ])('is theirs: %s', async (_what, value, vt) => {
    const table = await weldLog(who('qc_engineer'))
    const row = await begun(table)
    table.type(row, 'vt_rate', value)
    await table.leave()
    expect(await rates(row.id)).toEqual(['10 NDT-001', vt])
  })
})

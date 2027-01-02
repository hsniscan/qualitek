// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import type { TableView } from '../api/views-client.ts'
import { runExport, type ExportSetup } from './run.ts'
import { ExportSheet } from './sheet.ts'
import { bad, good, idsOf, planOf, readBack, rowsOf } from './test-export.ts'

const view = (stamp = 's1'): TableView =>
  ({ id: 'trees', recordType: 'tree', stamp, exports: { columns: [] } }) as unknown as TableView
const many = (count: number): readonly string[] =>
  Array.from({ length: count }, (_, at) => `T${String(at)}`)

function setupOf(more: Partial<ExportSetup> & { ids?: readonly string[] } = {}): {
  readonly setup: ExportSetup
  readonly exportIds: ReturnType<typeof vi.fn<ExportSetup['records']['exportIds']>>
  readonly exportRows: ReturnType<typeof vi.fn<ExportSetup['records']['exportRows']>>
  readonly closed: () => number
  readonly stop: AbortController
} {
  const { ids = many(950), ...rest } = more
  const stop = new AbortController()
  let closed = 0
  const exportIds = vi.fn<ExportSetup['records']['exportIds']>(() => Promise.resolve(idsOf(ids)))
  const exportRows = vi.fn<ExportSetup['records']['exportRows']>((_, __, asked) =>
    Promise.resolve(rowsOf(asked.ids)),
  )
  return {
    ...{ exportIds, exportRows, stop, closed: () => closed },
    setup: {
      ...{ records: { exportIds, exportRows }, projectId: 'p1', view: view() },
      readView: () => Promise.resolve(good(view('s2'))),
      questionOf: () => ({ view: 'trees' }),
      isSameQuestion: () => true,
      planOf: () => planOf(),
      connect: (plan) => {
        const sheet = new ExportSheet(plan)
        return {
          add: (rows) => {
            sheet.add(rows)
            return Promise.resolve()
          },
          end: () => Promise.resolve(sheet.end()),
          close: () => {
            closed += 1
          },
        }
      },
      signal: stop.signal,
      onProgress: () => undefined,
      wait: () => Promise.resolve(),
      ...rest,
    },
  }
}

describe('an export', () => {
  it('has every record once and in order, whatever answers first, and asks two at a time', async () => {
    const { setup, exportRows } = setupOf()
    let [flying, most] = [0, 0]
    exportRows.mockImplementation(async (_, __, { ids }) => {
      flying += 1
      most = Math.max(most, flying)
      await new Promise((resolve) => setTimeout(resolve, Math.random() * 10))
      flying -= 1
      return rowsOf(ids)
    })
    const onProgress = vi.fn()
    const end = await runExport({ ...setup, onProgress })
    if (end.kind !== 'done') throw new Error(end.kind)
    expect(end).toMatchObject({ rows: 950, gone: 0 })
    const { rows } = await readBack(end.file)
    expect(rows.slice(3).map(({ cells }) => cells[3])).toEqual(many(950))
    expect(most).toBe(2)
    expect(exportRows.mock.calls.every(([, , { ids }]) => ids.length <= 200)).toBe(true)
    expect(onProgress.mock.calls.at(-1)).toEqual([950, 950])
  })

  it('counts the records that are gone meanwhile', async () => {
    const { setup, exportRows } = setupOf()
    exportRows.mockImplementation((_, __, { ids }) =>
      Promise.resolve(rowsOf(ids.filter((id) => id !== 'T3' && id !== 'T700'))),
    )
    expect(await runExport(setup)).toMatchObject({ kind: 'done', rows: 948, gone: 2 })
  })

  it('waits as long as it is told while the server has no place', async () => {
    const wait = vi.fn(() => Promise.resolve())
    const { setup, exportRows } = setupOf({ ids: many(3), wait })
    exportRows
      .mockResolvedValueOnce(bad('service_busy', 2))
      .mockResolvedValueOnce(bad('network_error'))
    expect(await runExport(setup)).toMatchObject({ kind: 'done', rows: 3 })
    expect(wait).toHaveBeenCalledTimes(2)
    expect((wait.mock.calls as unknown as number[][])[0]?.[0]).toBeGreaterThanOrEqual(2000)
  })

  it('begins anew once when the rights change, with nothing of what was read before', async () => {
    const { setup, exportIds, exportRows, closed } = setupOf({ ids: many(500) })
    exportRows.mockImplementation((_, __, { ids }) => Promise.resolve(rowsOf(ids, 's2')))
    exportIds.mockResolvedValueOnce(idsOf(many(500))).mockResolvedValueOnce(idsOf(['X1'], 's2'))
    const end = await runExport(setup)
    if (end.kind !== 'done') throw new Error(end.kind)
    expect((await readBack(end.file)).rows.slice(3).map(({ cells }) => cells[3])).toEqual(['X1'])
    expect(closed()).toBe(2)
  })

  it('says so when they change a second time, and gives no file', async () => {
    const { setup, exportIds } = setupOf()
    exportIds.mockResolvedValue(idsOf(['T1'], 'other'))
    expect(await runExport(setup)).toEqual({ kind: 'changed' })
    expect(exportIds).toHaveBeenCalledTimes(2)
  })

  it('tells why there is no file', async () => {
    const { setup, exportIds, exportRows } = setupOf()
    exportIds.mockResolvedValueOnce(
      good({ ok: false, code: 'too_many', count: 120_000, max: 100_000 }),
    )
    expect(await runExport(setup)).toEqual({ kind: 'too_many', count: 120_000, max: 100_000 })
    exportIds.mockResolvedValueOnce(bad('unknown_field'))
    const same = { ...setup, readView: () => Promise.resolve(good(view())) }
    expect(await runExport(same)).toMatchObject({
      kind: 'failed',
      error: { code: 'unknown_field' },
    })
    exportIds.mockResolvedValueOnce(idsOf([]))
    expect(await runExport(setup)).toEqual({ kind: 'none' })
    exportRows.mockResolvedValue(bad('network_error'))
    expect(await runExport(setup)).toMatchObject({ kind: 'failed' })
  })

  it('reads the view again when a column of it is gone, and then asks for what is left', async () => {
    const { setup, exportIds, exportRows } = setupOf()
    exportIds.mockResolvedValueOnce(bad('unknown_field')).mockResolvedValueOnce(idsOf(['X1'], 's2'))
    exportRows.mockImplementation((_, __, { ids }) => Promise.resolve(rowsOf(ids, 's2')))
    expect(await runExport(setup)).toMatchObject({ kind: 'done', rows: 1 })
  })

  it('does not go on without a filter the table has lost meanwhile', async () => {
    const { setup, exportIds } = setupOf({ isSameQuestion: () => false })
    exportIds.mockResolvedValue(idsOf(['T1', 'T2'], 's2'))
    expect(await runExport(setup)).toEqual({ kind: 'changed' })
    expect(exportIds).toHaveBeenCalledTimes(1)
  })

  it('stops at once when it is given up', async () => {
    const { setup, exportRows, stop, closed } = setupOf()
    exportRows.mockImplementationOnce((_, __, { ids }) => {
      stop.abort()
      return Promise.resolve(rowsOf(ids))
    })
    expect(await runExport(setup)).toEqual({ kind: 'given_up' })
    expect(exportRows.mock.calls.length).toBeLessThanOrEqual(2)
    expect(closed()).toBe(1)
  })
})

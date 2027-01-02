import type { ApiResult } from '../api/contract.ts'
import type { ExportIds, ExportRow, ExportRows } from '../api/export-schema.ts'
import { openHere } from '../import/problems/test-problems.ts'
import type { SheetEnd, SheetRow } from '../import/read/contract.ts'
import type { SheetColumn, SheetPlan } from './sheet.ts'

// A made up table and the server it comes from, for the tests of the file.

const label = (en: string, tr = en): Record<string, string> => ({ en, tr })
const column = (path: string, type: string, more: Partial<SheetColumn> = {}): SheetColumn => ({
  ...{ path, type, label: label(path), name: label(path), isRead: true },
  ...more,
})
const LEFT = { id: 'sides.left', label: label('Left', 'Sol') }
export const COLUMNS: readonly SheetColumn[] = [
  column('box', 'link', { key: true }),
  column('shelf', 'link', { key: true }),
  column('no', 'text', { key: true }),
  column('left.grade', 'choice', { top: LEFT, list: 'grades', label: label('Grade', 'Sınıf') }),
  column('left.heat', 'text', { top: LEFT, label: label('Heat') }),
  column('day', 'date'),
  column('size', 'number', { unit: 'in' }),
  column('crew[0]', 'link'),
  column('tags', 'choice', { list: 'grades' }),
  column('docs', 'link'),
  column('firm', 'party'),
  column('isDone', 'boolean'),
  column('box.revision', 'text', { isRead: false }),
]
export const planOf = (columns = COLUMNS): SheetPlan => ({
  ...{ projectId: 'p1', type: 'tree', view: 'trees', locale: 'tr', day: '2027-01-02' },
  ...{ name: 'Ağaçlar', columns, fileMark: 'SEALED' },
  words: {
    ...{ locale: 'tr', yes: 'Evet', no: 'Hayır', timeZone: 'Europe/Istanbul' },
    lists: {
      grades: [
        { id: 'a', label: label('Good', 'İyi'), active: true },
        { id: 'b', label: label('Bad', 'Kötü'), active: true },
        // Out of use, and called as the first one is.
        { id: 'old', label: label('Good', 'İyi'), active: false },
      ],
    },
  },
})

const KEY = 'AAECAwQFBgcICQoLDA0ODw'
export const rowOf = (
  id: string,
  values: Readonly<Record<string, unknown>>,
  more: Partial<ExportRow> = {},
): ExportRow => ({
  ...{ id, key: id, values, closed: [], mark: `MARK-${id}`, cellKey: KEY },
  ...more,
})
export const link = (...keys: readonly (string | readonly [string, string])[]): object => ({
  items: keys.map((one, at) => {
    const [key, short] = typeof one === 'string' ? [one, one] : one
    return { link: `l${String(at)}`, slot: at, id: `i${key}`, key, label: short }
  }),
  hasHidden: false,
})

export async function readBack(
  file: Blob,
): Promise<{ readonly rows: readonly SheetRow[]; readonly end: SheetEnd }> {
  const book = await openHere(file)
  const rows: SheetRow[] = []
  const end = await book.read(0, (more) => {
    rows.push(...more)
  })
  book.close()
  return { rows, end }
}

export const good = <T>(data: T): ApiResult<T> => ({ ok: true, data })
export const bad = (
  code: 'service_busy' | 'network_error' | 'unknown_field',
  retryAfterSeconds: number | null = null,
): ApiResult<never> => ({ ok: false, error: { code, fields: [], retryAfterSeconds } })
export const idsOf = (ids: readonly string[], stamp = 's1'): ApiResult<ExportIds> =>
  good({ ok: true, ids: [...ids], fileMark: 'SEALED', stamp })
export const rowsOf = (ids: readonly string[], stamp = 's1'): ApiResult<ExportRows> =>
  good({ rows: ids.map((id) => rowOf(id, { no: id })), stamp })

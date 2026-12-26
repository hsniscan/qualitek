import { act, type ReactElement } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import type { RecordsClient } from '../api/records-client.ts'
import type { TableView } from '../api/views-client.ts'
import '../form/changing.ts'
import type { CellWrites } from '../grid/write/cell-writes.ts'
import type { RowAct } from '../grid/row-acts.ts'
import type { GridRow } from '../grid/types.ts'
import { held } from '../grid/write/test-held.ts'
import { VIEW } from '../grid/write/test-writes.ts'
import { translator } from '../messages.ts'
import { TARIFF } from '../test/form-fixtures.ts'
import { setupDom } from '../test/harness.tsx'
import { useRecordChange } from './use-record-change.tsx'

// One window after the other (decision 0023, NK-3 §4): nothing of the first is in the second, however soon it comes, and
// a second one does not open beside the first.

setupDom()

const row = (id: string): GridRow => ({
  ...{ id, version: 1, key: `T-${id}`, closed: [], values: {} },
  can: { delete: false, assign: false, writable: ['note', 'rates.percent'] },
})
const texts = (): readonly string[] =>
  [...document.querySelectorAll<HTMLInputElement>('dialog textarea')].map((one) => one.value)
const titles = (): readonly string[] =>
  [...document.querySelectorAll('dialog[open] h2')].map((one) => one.textContent)

const whenRead = (): Promise<void> => Promise.resolve()
interface Table {
  readonly begin: (...ids: readonly string[]) => Promise<void>
  readonly actOf: (row: GridRow) => RowAct | null
  readonly leave: () => void
}
/** `over`: the row as the queue has it by now. */
async function table(over: (row: GridRow) => GridRow | null = () => null): Promise<Table> {
  const { store } = await held()
  const view = {
    ...{ id: VIEW.id, stamp: 's', recordType: 'tariff', columns: [], form: TARIFF },
  } as unknown as TableView
  const records = {
    record: (_project: string, _type: string, id: string) =>
      Promise.resolve({
        ok: true,
        data: { ...row(id), values: { note: `note of ${id}`, rates: { road: { percent: 1 } } } },
      }),
    records: () => Promise.resolve({ ok: true, data: { rows: [], hasMore: false, stamp: 's' } }),
  } as unknown as RecordsClient
  let actOf: (one: GridRow) => RowAct | null = () => null
  function Page(): ReactElement {
    const change = useRecordChange({
      ...{ context: { t: translator('tr'), locale: 'tr', lists: {} }, records },
      table: { view, isClosed: false, whenRead },
      ...{ projectId: 'p', person: 'me', onOtherPerson: () => Promise.resolve() },
      writes: {
        ...{ store, view: VIEW },
        over: (one: GridRow) => {
          const now = over(one)
          return now === null ? null : { row: now }
        },
      } as unknown as CellWrites,
      ...{ onSignInAgain: vi.fn(), onOutdated: vi.fn() },
    })
    actOf = change.actOf
    return <>{change.window}</>
  }
  const root = createRoot(document.body.appendChild(document.createElement('div')))
  act(() => {
    root.render(<Page />)
  })
  await act(() => vi.dynamicImportSettled())
  const begin = async (...ids: readonly string[]): Promise<void> => {
    await act(async () => {
      for (const id of ids) actOf(row(id))?.run()
      await Promise.resolve()
    })
    await act(() => new Promise((resolve) => setTimeout(resolve, 5)))
  }
  return {
    begin,
    actOf: (one) => actOf(one),
    leave: () => {
      act(() => {
        root.unmount()
      })
    },
  }
}

it('is called as the record is called now, not as the row on screen still has it', async () => {
  const { begin, leave } = await table((one) => ({ ...one, key: 'T-new' }))
  await begin('r1')
  expect(titles()).toEqual(['T-new: değiştir'])
  leave()
})

it('the second window has nothing of the first', async () => {
  const { begin, actOf, leave } = await table()
  await begin('r1', 'r2')
  expect([titles(), texts()]).toEqual([['T-r1: değiştir'], ['note of r1']])
  const note = document.querySelector<HTMLTextAreaElement>('dialog textarea')
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(
      note,
      'typed',
    )
    note?.dispatchEvent(new Event('input', { bubbles: true }))
  })
  // closed, and at once the next one: drawn only after both
  const cancel = [...document.querySelectorAll('dialog button')].find(
    (one) => one.textContent === 'Vazgeç',
  ) as HTMLElement
  act(() => {
    cancel.click()
  })
  const yes = [...document.querySelectorAll('dialog dialog button')].find(
    (one) => one.textContent === 'Kaydetmeden kapat',
  ) as HTMLElement
  await act(async () => {
    yes.click()
    actOf(row('r2'))?.run()
    await Promise.resolve()
  })
  await act(() => new Promise((resolve) => setTimeout(resolve, 5)))
  expect([titles(), texts()]).toEqual([['T-r2: değiştir'], ['note of r2']])
  leave()
})

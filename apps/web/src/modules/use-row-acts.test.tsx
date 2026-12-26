import { act, type ReactElement } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import type { ApiResult } from '../api/contract.ts'
import type { RecordsClient, WroteRecord } from '../api/records-client.ts'
import type { TableView } from '../api/views-client.ts'
import type { RowActs } from '../grid/row-acts.ts'
import type { GridRow } from '../grid/types.ts'
import type { CellWrites } from '../grid/write/cell-writes.ts'
import { held } from '../grid/write/test-held.ts'
import { VIEW } from '../grid/write/test-writes.ts'
import { translator } from '../messages.ts'
import { installDialogDouble } from '../test/dialog-double.ts'
import { useRowActs } from './use-row-acts.tsx'

// One question at a time, and each about its own row: the name that is read is that of the record that is deleted
// (decision 0023, NK-3 §2). The whole page is in table-deleting.test.tsx.

globalThis.IS_REACT_ACT_ENVIRONMENT = true
installDialogDouble()

const row = (id: string): GridRow => ({
  ...{ id, version: 1, key: id.toUpperCase(), values: {}, closed: [] },
  can: { delete: true, assign: false, writable: [] },
})
const title = (): string | undefined =>
  document.querySelector('dialog[open] h2')?.textContent ?? undefined

it('another question is about another row, whatever becomes of the one before', async () => {
  const { store } = await held()
  let answer: (result: ApiResult<WroteRecord>) => void = () => undefined
  const deleteRecord = vi.fn<RecordsClient['deleteRecord']>(
    () => new Promise((resolve) => (answer = resolve)),
  )
  const view = {
    ...{ id: VIEW.id, recordType: 'thing', columns: [], form: null, waits: null },
    ...{ edit: 'inline', bin: true },
  } as unknown as TableView
  let acts: RowActs = () => []
  function Table(): ReactElement {
    const around = useRowActs({
      ...{
        context: { t: translator('tr'), locale: 'tr', lists: {} },
        projectId: 'p',
        person: 'me',
      },
      ...{ view, standing: null, records: { deleteRecord } as unknown as RecordsClient },
      writes: { store, view: VIEW, over: () => null } as unknown as CellWrites,
      ...{ onOtherPerson: () => Promise.resolve(), onSignInAgain: vi.fn() },
      ...{ onOutdated: vi.fn(), onUnsure: vi.fn(), changeOf: () => null },
    })
    acts = around.acts
    return <>{around.window}</>
  }
  const root = createRoot(document.body.appendChild(document.createElement('div')))
  act(() => {
    root.render(<Table />)
  })
  await act(() => vi.dynamicImportSettled())
  const ask = (id: string): void => {
    acts(row(id))[0]?.run()
  }
  const leave = (): boolean | undefined =>
    document.querySelector('dialog')?.dispatchEvent(new Event('cancel', { cancelable: true }))
  const press = async (name: string): Promise<void> => {
    const all = [...document.querySelectorAll('button')]
    await act(async () => {
      all.find((one) => one.textContent === name)?.click()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }

  act(() => {
    ask('r1')
  })
  expect(title()).toBe('R1 silinsin mi?')
  // Before anything is drawn anew.
  act(() => {
    leave()
    ask('r2')
  })
  expect(title()).toBe('R2 silinsin mi?')
  expect(document.activeElement?.textContent).toBe('Vazgeç')

  await act(() => new Promise((resolve) => setTimeout(resolve, 850)))
  await press('Kaydı sil')
  expect(deleteRecord.mock.calls.map(([, , id]) => id)).toEqual(['r2'])
  // One that is on its way is not left for another one.
  act(() => {
    ask('r3')
  })
  expect(title()).toBe('R2 silinsin mi?')
  await act(async () => {
    answer({ ok: true, data: { operationId: 'op', record: null, warnings: [] } })
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
  expect(title()).toBeUndefined()
  act(() => {
    ask('r3')
  })
  expect(title()).toBe('R3 silinsin mi?')
  act(() => {
    root.unmount()
  })
})

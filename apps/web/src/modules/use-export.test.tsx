import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { layOutGrids } from '../grid/test-support.tsx'
import * as port from '../export/port.ts'
import { ExportSheet } from '../export/sheet.ts'
import { ENTRY } from '../import/test-import.ts'
import { setupDom, type Handler } from '../test/harness.tsx'
import { onScreen } from '../test/screen.ts'
import { liftServer, openLifts, settle, under, VIEW } from './test-lifts.ts'

// "Excel'e aktar" over a table, in the whole site (decision 0035 §7).

const getContainer = setupDom()
layOutGrids()
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const answer = (data: object): Response =>
  new Response(JSON.stringify({ success: true, data, error: null }))
const named = (text: string): HTMLButtonElement | undefined =>
  [...getContainer().querySelectorAll('button')].find(({ textContent }) => textContent === text)
const press = async (text: string): Promise<void> => {
  const button = named(text)
  if (button === undefined) throw new Error(`no ${text}`)
  act(() => {
    button.click()
  })
  await settle()
}
const dialog = (): string => getContainer().querySelector('dialog')?.textContent ?? ''

async function openWith(
  more: object,
  ids: object = { ok: true, ids: ['a'], fileMark: 'M' },
): Promise<{ readonly sent: unknown[] }> {
  const server = liftServer()
  const own = server.routes[VIEW]
  if (own === undefined) throw new Error('no table')
  const sent: unknown[] = []
  let stamp = ''
  const view: Handler = async (body) => {
    const { data, ...rest } = (await (await own(body)).json()) as { data: { stamp: string } }
    stamp = data.stamp
    return new Response(JSON.stringify({ ...rest, data: { ...data, ...more } }))
  }
  await openLifts(server, undefined, {
    [VIEW]: view,
    [`POST ${under}/records/lift/export`]: (body) => {
      sent.push(body)
      return Promise.resolve(answer({ ...ids, stamp }))
    },
    [`POST ${under}/records/lift/export/rows`]: () =>
      Promise.resolve(
        answer({
          stamp,
          rows: [
            {
              ...{ id: 'a', key: 'L-1', values: {}, closed: [], mark: 'X' },
              cellKey: 'AAECAwQFBgcICQoLDA0ODw',
            },
          ],
        }),
      ),
  })
  return { sent }
}
const exports = { columns: ['note'] }

describe('"Excel’e aktar"', () => {
  it('is not there where the server gives no columns for it, nor on a phone', async () => {
    await openWith({ exports: null })
    expect(named('Excel’e aktar')).toBeUndefined()
  })
  it('is not drawn on a phone', async () => {
    onScreen(390)
    await openWith({ exports })
    expect(named('Excel’e aktar')).toBeUndefined()
  })

  it('offers the columns of the screen first, and says that no upload reads the file', async () => {
    await openWith({ exports, imports: null })
    expect(named('Excel’e aktar')?.className).toBe('button-secondary gives-word-first')
    expect(named('Excel’e aktar')?.title).toBe('Excel’e aktar')
    await press('Excel’e aktar')
    expect(dialog()).toContain('5 kayıt aktarılacak')
    expect(dialog()).toContain('Ekranda gördüğüm sütunlar (1)')
    expect(dialog()).toContain('Tablonun bütün sütunları (1)')
    expect(getContainer().querySelector<HTMLInputElement>('dialog input')?.checked).toBe(true)
    expect(dialog()).toContain('Bu dosya geri yüklenemez')
    expect(dialog()).not.toContain('süzgeç')
  })

  it('makes the file, gives it to the person, and says what is in it', async () => {
    vi.spyOn(port, 'connectSheet').mockImplementation((plan) => {
      const sheet = new ExportSheet(plan)
      return {
        add: (rows) => {
          sheet.add(rows)
          return Promise.resolve()
        },
        end: () => Promise.resolve(sheet.end()),
        close: () => undefined,
      }
    })
    const names: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      names.push(this.download)
    })
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined }),
    )
    const imports = {
      entries: [{ ...ENTRY, match: ['note'], columns: {} }],
      ...{ rights: { canCreate: true, canUpdate: true }, others: [] },
    }
    const { sent } = await openWith({ exports, imports })
    await press('Excel’e aktar')
    expect(dialog()).toContain('geri yükleyebilirsiniz')
    await press('Aktar')
    await settle()
    expect(dialog()).toContain('Dosya indi: 1 kayıt.')
    expect(names).toHaveLength(1)
    expect(names[0]).toMatch(/\d{4}-\d{2}-\d{2}\.xlsx$/u)
    expect(JSON.stringify(sent)).toContain('"columns":["note"]')
    await press('Kapat')
    expect(getContainer().querySelector('dialog')).toBeNull()
  })

  it('tells how many there are when there are too many, and gives no file', async () => {
    await openWith({ exports }, { ok: false, code: 'too_many', count: 120_000, max: 100_000 })
    await press('Excel’e aktar')
    await press('Aktar')
    expect(dialog()).toContain('120.000 kayıt var, bir dosyaya en çok 100.000 kayıt sığar')
  })
})

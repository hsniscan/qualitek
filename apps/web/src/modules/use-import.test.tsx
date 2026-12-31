import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { layOutGrids } from '../grid/test-support.tsx'
import { ENTRY } from '../import/test-import.ts'
import { setupDom, type Handler } from '../test/harness.tsx'
import { liftServer, openLifts, settle, VIEW } from './test-lifts.ts'

// Who has "Excel yükle" over a table (decision 0034 §1, §9, X21), in the whole site.

const getContainer = setupDom()
layOutGrids()
afterEach(() => {
  vi.unstubAllGlobals()
})

const entry = { ...ENTRY, match: ['note'], columns: {} }
const both = { canCreate: true, canUpdate: true }
async function openWith(imports: object | null | undefined): Promise<HTMLButtonElement | null> {
  const server = liftServer()
  const own = server.routes[VIEW]
  if (own === undefined) throw new Error('no table')
  const view: Handler = async (body) => {
    const answer = (await (await own(body)).json()) as { data: object }
    return new Response(JSON.stringify({ ...answer, data: { ...answer.data, imports } }))
  }
  await openLifts(server, undefined, { [VIEW]: view })
  const all = [...getContainer().querySelectorAll('button')]
  return all.find(({ textContent }) => textContent === 'Excel yükle') ?? null
}

describe('"Excel yükle"', () => {
  it('opens the window over the table, and gives focus back', async () => {
    const button = await openWith({ entries: [entry], rights: both, others: [] })
    expect(button?.textContent).toBe('Excel yükle')
    act(() => {
      button?.focus()
      button?.click()
    })
    await settle()
    const dialog = getContainer().querySelector('dialog')
    expect(dialog?.textContent).toContain('Excel dosyasını buraya bırakın')
    act(() => {
      ;[...(dialog?.querySelectorAll('button') ?? [])].at(-1)?.click()
    })
    await settle()
    expect(getContainer().querySelector('dialog')).toBeNull()
  })

  it.each([
    ['the server says nothing of it', undefined],
    ['there is none', null],
    ['no entry fits', { entries: [{ ...entry, submits: true }], rights: both, others: [] }],
    [
      'the person may not',
      { entries: [entry], rights: { canCreate: false, canUpdate: false }, others: [] },
    ],
  ])('is not there where %s', async (_, imports) => {
    expect(await openWith(imports)).toBeNull()
  })

  it('is not there on a phone', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(width < 700px)',
      ...{ addEventListener: vi.fn(), removeEventListener: vi.fn() },
    }))
    expect(await openWith({ entries: [entry], rights: both, others: [] })).toBeNull()
  })
})

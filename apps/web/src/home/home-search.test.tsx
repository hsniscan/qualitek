import { describe, expect, it } from 'vitest'
import { messages } from '../messages.ts'
import { ACCOUNT_B, account, projectSummary, type AccountFixture } from '../test/fixtures.ts'
import {
  fakeApi,
  flush,
  gate,
  input,
  mountApp,
  ok,
  setupDom,
  type,
  user,
} from '../test/harness.tsx'
import { rowsOf, section } from './test-support.ts'

const tr = messages.tr
const getContainer = setupDom()

const project = (n: number, name: string, archived = false): ReturnType<typeof projectSummary> =>
  projectSummary({
    id: `aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, '0')}`,
    name,
    code: `P-${String(n)}`,
    status: archived ? 'archived' : 'active',
  })
const own = (count: number): AccountFixture =>
  account({
    name: 'Örnek Montaj',
    projects: Array.from({ length: count }, (_, n) => project(n, `Saha ${String(n)}`)),
  })
const shared = account({
  id: ACCOUNT_B,
  name: 'Deneme Endüstri',
  role: null,
  canCreateProject: false,
  projects: [project(100, 'Çizim Ofisi'), project(101, 'Eski Liman', true)],
})

async function openHome(accounts: readonly AccountFixture[]): Promise<void> {
  const api = fakeApi({
    'GET /api/auth/me': ok({ user }),
    'GET /api/projects': ok({ canCreateAccount: false, accounts }),
  })
  await mountApp(api, { path: '/' })
}

const field = (): HTMLInputElement | null =>
  getContainer().querySelector<HTMLInputElement>('input[type="search"]')
const said = (): string =>
  getContainer().querySelector('[role="search"] [role="status"]')?.textContent ?? ''
async function search(words: string): Promise<void> {
  type(input(tr.selection_search_label), words)
  await flush()
}

describe('finding a project', () => {
  it.each([
    [10, false],
    [11, true],
  ])('with %d projects, own, invited and archived together: %s', async (count, offered) => {
    await openHome([own(count - shared.projects.length), shared])
    expect(field() !== null).toBe(offered)
  })

  it('does not count what is not shown', async () => {
    await openHome([{ ...own(20), status: 'suspended', canCreateProject: false }, shared])
    expect(field()).toBeNull()
  })

  it.each([
    ['the name', 'cizim', ['Çizim Ofisi Deneme Endüstri Etkin']],
    ['the code', 'p-7', ['Saha 7 P-7 Etkin']],
    ['the company account', 'ENDÜSTRİ', ['Çizim Ofisi', 'Eski Liman']],
    ['words in any order', 'montaj saha 3', ['Saha 3 P-3 Etkin']],
  ])('goes by %s', async (_what, words, expected) => {
    await openHome([own(9), shared])
    await search(words)
    const rows = rowsOf(getContainer())
    expect(rows).toHaveLength(expected.length)
    for (const [index, row] of rows.entries()) expect(row).toContain(expected[index])
    expect(said()).toBe(`Bulunan proje: ${String(expected.length)}`)
  })

  it('shows an archived project that matches at once, and leaves out empty parts', async () => {
    await openHome([own(9), shared])
    await search('liman')
    expect(rowsOf(section(tr.selection_shared_heading))).toEqual([
      'Eski Liman Deneme Endüstri Arşivlendi',
    ])
    expect(getContainer().querySelector('details.collapsed')).toBeNull()
    expect(getContainer().textContent).not.toContain(tr.selection_own_heading)
  })

  it('says when nothing matches, and gives everything back when it is cleared', async () => {
    await openHome([own(9), shared])
    await search('yok böyle')
    expect(said()).toBe(tr.selection_search_nothing)
    expect(rowsOf(getContainer())).toEqual([])
    // The field and the way out stay.
    expect(field()?.value).toBe('yok böyle')

    await search('  ')
    expect(said()).toBe('')
    expect(rowsOf(getContainer())).toHaveLength(10)
    expect(getContainer().querySelectorAll('details.collapsed')).toHaveLength(1)
  })
})

// Far above the caps (1 account and 10 projects a person can create): the list also holds what
// other company accounts share. How long it takes is measured in Chrome (decision 0017, "2-3").
describe('a list of thousands', () => {
  const many = Array.from({ length: 20 }, (_, a) =>
    account({
      id: `${String(a).padStart(8, '0')}-0000-4000-8000-000000000000`,
      name: `Hesap ${String(a)}`,
      role: a % 2 === 0 ? 'owner' : null,
      projects: Array.from({ length: 200 }, (_unused, p) =>
        projectSummary({
          id: `${String(a).padStart(8, '0')}-0000-4000-8000-${String(p).padStart(12, '0')}`,
          name: `Proje ${String(a)}-${String(p)}`,
          setupPending: p % 2 === 0,
        }),
      ),
    }),
  )

  it('is drawn and searched', async () => {
    const held = gate()
    const api = fakeApi({ 'GET /api/auth/me': ok({ user }), 'GET /api/projects': held.handler })
    await mountApp(api, { path: '/' })
    await held.release(ok({ canCreateAccount: false, accounts: many }))
    expect(rowsOf(getContainer())).toHaveLength(4000)
    await search('proje 19-199')
    expect(rowsOf(getContainer())).toHaveLength(1)
  }, 60_000)
})

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ACCOUNT_A, ACCOUNT_B, account } from '../test/fixtures.ts'
import { useAccount } from './use-account.ts'
import type { AccountsState } from './use-accounts.ts'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: Root
const ensure = vi.fn()

beforeEach(() => {
  ensure.mockClear()
  container = document.createElement('div')
  root = createRoot(container)
})
afterEach(() => {
  act(() => {
    root.unmount()
  })
})

const ready = (...names: readonly string[]): AccountsState => ({
  kind: 'ready',
  canCreateAccount: true,
  closedAccounts: [],
  deletedProjects: [],
  accounts: names.map((name) => ({ ...account({ name }), projects: [] })),
})

function Shown({ state, id }: { readonly state: AccountsState; readonly id: string }): string {
  const found = useAccount({ state, ensure }, id)
  if (found === undefined) return 'not known'
  return found?.name ?? 'not there'
}

function show(state: AccountsState, id = ACCOUNT_A): string {
  act(() => {
    root.render(<Shown state={state} id={id} />)
  })
  return container.textContent
}

describe('one account of the list', () => {
  it('is not known before the list is there, and asks for the list', () => {
    expect(show({ kind: 'idle' })).toBe('not known')
    expect(ensure).toHaveBeenCalledTimes(1)
    expect(show({ kind: 'loading' })).toBe('not known')
    expect(show(ready('Örnek'))).toBe('Örnek')
  })

  it('is null when the list does not have it', () => {
    expect(show(ready())).toBe('not there')
  })

  it('stays while the list is read again, and then follows it', () => {
    show(ready('Örnek'))
    expect(show({ kind: 'idle' })).toBe('Örnek')
    expect(show({ kind: 'loading' })).toBe('Örnek')
    const error = { code: 'network_error', fields: [], retryAfterSeconds: null } as const
    expect(show({ kind: 'error', error })).toBe('Örnek')
    expect(show(ready('Yeni ad'))).toBe('Yeni ad')
    expect(show(ready())).toBe('not there')
  })

  it('never stands in for another account', () => {
    show(ready('Örnek'))
    expect(show({ kind: 'loading' }, ACCOUNT_B)).toBe('not known')
  })
})

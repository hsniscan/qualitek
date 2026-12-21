import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApiError } from '../api/contract.ts'
import type { HealthState } from '../health-client.ts'
import { translator } from '../messages.ts'
import { HomePage } from './HomePage.tsx'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  container.remove()
  vi.restoreAllMocks()
})

const longName = 'A'.repeat(100)
const longEmail = `${'b'.repeat(60)}@${'c'.repeat(40)}.test`
const user = {
  id: '0b7c2f7e-1a7b-4d0e-9a51-6a1d1f3c2b10',
  email: longEmail,
  displayName: longName,
  locale: 'tr',
} as const

const neverHealth = (): Promise<HealthState> => new Promise<HealthState>(() => undefined)

function renderHome(onSignOut: () => Promise<ApiError | null>): void {
  act(() => {
    root.render(
      <HomePage t={translator('tr')} user={user} onSignOut={onSignOut} loadHealth={neverHealth} />,
    )
  })
}

describe('HomePage top bar', () => {
  it('keeps the full name and email in title attributes so truncated text stays readable', () => {
    renderHome(() => Promise.resolve(null))

    const name = container.querySelector('.account-name')
    const email = container.querySelector('.account-email')
    expect(name?.getAttribute('title')).toBe(longName)
    expect(name?.textContent).toBe(longName)
    expect(email?.getAttribute('title')).toBe(longEmail)
    expect(email?.textContent).toBe(longEmail)
  })

  it('does not update state when sign-out fails after the page has gone', async () => {
    const consoleError = vi.spyOn(console, 'error')
    let finish: (error: ApiError | null) => void = () => undefined
    renderHome(
      () =>
        new Promise<ApiError | null>((resolve) => {
          finish = resolve
        }),
    )
    const signOut = container.querySelector<HTMLButtonElement>('.button-secondary')
    act(() => {
      signOut?.click()
    })
    act(() => {
      root.unmount()
    })
    root = createRoot(container)

    await act(async () => {
      finish({ code: 'network_error', fields: [], retryAfterSeconds: null })
      await Promise.resolve()
    })
    expect(consoleError).not.toHaveBeenCalled()
  })
})

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApiError } from '../api/contract.ts'
import { translator } from '../messages.ts'
import { navigate } from '../routing/routing.ts'
import { AppShell } from './AppShell.tsx'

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
  window.history.replaceState(null, '', '/')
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

function renderHome(onSignOut: () => Promise<ApiError | null>): void {
  act(() => {
    root.render(<AppShell t={translator('tr')} user={user} onSignOut={onSignOut} />)
  })
}

describe('AppShell frame', () => {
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
    const signOut = container.querySelector<HTMLButtonElement>('.account button')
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

  it('locks sign-out while it runs, then says what went wrong as the first thing in the page', async () => {
    let finish: (error: ApiError | null) => void = () => undefined
    const onSignOut = vi.fn(
      () =>
        new Promise<ApiError | null>((resolve) => {
          finish = resolve
        }),
    )
    renderHome(onSignOut)
    const signOut = container.querySelector<HTMLButtonElement>('.account button')
    act(() => {
      signOut?.click()
    })
    expect(signOut?.disabled).toBe(true)
    expect(signOut?.textContent).toBe('Çıkış yapılıyor…')
    act(() => {
      signOut?.click()
    })
    expect(onSignOut).toHaveBeenCalledTimes(1)

    await act(async () => {
      finish({ code: 'network_error', fields: [], retryAfterSeconds: null })
      await Promise.resolve()
    })
    expect(signOut?.disabled).toBe(false)
    // First in the page: shell.css keeps exactly this one in view on a scrolled page.
    const alert = container.querySelector('main > .alert:first-child')
    expect(alert?.textContent).toBe(translator('tr')('error_network_error'))

    // It belongs to this page: it neither follows the person to the next one nor waits here.
    act(() => {
      navigate('/accounts/new')
    })
    expect(container.querySelector('.alert')?.textContent ?? '').toBe('')
    act(() => {
      navigate('/')
    })
    expect(container.querySelector('.alert')?.textContent ?? '').toBe('')
  })

  it('moves inside the app from the menu and the product name, without loading the page', () => {
    renderHome(() => Promise.resolve(null))
    for (const selector of ['.menu a', '.brand']) {
      act(() => {
        navigate('/accounts/new')
      })
      const event = new MouseEvent('click', { bubbles: true, cancelable: true })
      act(() => {
        container.querySelector(selector)?.dispatchEvent(event)
      })
      // Not prevented would mean the browser asks the server for the page again.
      expect(event.defaultPrevented, selector).toBe(true)
      expect(window.location.pathname, selector).toBe('/')
    }
  })

  it('names the menu and marks "Projelerim" as the current page only on that page', () => {
    renderHome(() => Promise.resolve(null))
    const menu = container.querySelector('nav')
    const item = menu?.querySelector('a')
    expect(menu?.getAttribute('aria-label')).toBe('Ana menü')
    expect(item?.textContent).toBe('Projelerim')
    expect(item?.getAttribute('href')).toBe('/')
    expect(item?.getAttribute('aria-current')).toBe('page')

    act(() => {
      navigate('/accounts/new')
    })
    expect(item?.getAttribute('aria-current')).toBeNull()
    act(() => {
      navigate('/')
    })
    expect(item?.getAttribute('aria-current')).toBe('page')
  })

  it('keeps the frame outside the page: product name, menu, person, sign-out, then <main>', () => {
    renderHome(() => Promise.resolve(null))
    const header = container.querySelector('header')
    const main = container.querySelector('main')
    expect(header?.nextElementSibling).toBe(main)
    expect(main?.querySelector('nav, .account')).toBeNull()
    expect(
      [...(header?.querySelectorAll('a, button') ?? [])].map((element) => element.textContent),
    ).toEqual(['Qualitek', 'Projelerim', 'Çıkış yap'])
  })

  it('hides drawings from screen readers: sign, icon and initials', () => {
    renderHome(() => Promise.resolve(null))
    for (const selector of ['.brand-mark', '.menu svg', '.avatar']) {
      expect(container.querySelector(selector)?.getAttribute('aria-hidden'), selector).toBe('true')
    }
    expect(container.querySelector('.avatar')?.textContent).toBe('A')
  })
})

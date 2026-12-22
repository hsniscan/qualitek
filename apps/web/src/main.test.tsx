import { act } from 'react'
import type * as ReactDomClient from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeApi, flush, type FakeApi } from './test/harness.tsx'
import { open, PREVIEW, storedKey } from './test/invite-support.ts'
import { INVITE_TOKEN } from './test/people-fixtures.ts'

// The entry itself, run the way the browser runs it: the key must be out of the address before the
// first request (its Referer could name the address) and before anything is drawn.

const roots: ReactDomClient.Root[] = []
vi.mock('react-dom/client', async (load) => {
  const actual = await load<typeof ReactDomClient>()
  return {
    ...actual,
    createRoot: (...args: Parameters<typeof actual.createRoot>) => {
      const root = actual.createRoot(...args)
      roots.push(root)
      return root
    },
  }
})

let api: FakeApi
/** The address at the moment of each request. */
let addresses: string[] = []

beforeEach(() => {
  addresses = []
  window.sessionStorage.clear()
  document.body.innerHTML = '<div id="root"></div>'
  api = fakeApi({ [PREVIEW]: open() })
  const watched: typeof fetch = (input, init) => {
    addresses.push(window.location.href)
    return api.fetchFn(input, init)
  }
  vi.stubGlobal('fetch', watched)
  vi.resetModules()
})

afterEach(() => {
  act(() => {
    for (const root of roots.splice(0)) root.unmount()
  })
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
  window.sessionStorage.clear()
  window.history.replaceState(null, '', '/')
})

async function start(address: string): Promise<void> {
  window.history.replaceState(null, '', address)
  await act(async () => {
    await import('./main.tsx')
  })
  await flush()
}

describe('main', () => {
  it.each([`/invite#${INVITE_TOKEN}`, `/invite%23${INVITE_TOKEN}`])(
    'cleans the address before the first request, and shows the invitation: %s',
    async (address) => {
      await start(address)
      expect(addresses.length).toBeGreaterThanOrEqual(3)
      expect(new Set(addresses)).toEqual(new Set([`${window.location.origin}/invite`]))
      expect(window.location.href).toBe(`${window.location.origin}/invite`)
      expect(storedKey()).toBe(INVITE_TOKEN)
      expect(document.querySelectorAll('.invite-facts dd')).toHaveLength(6)
      expect(api.calledWith(PREVIEW).at(-1)?.body).toEqual({ token: INVITE_TOKEN })
    },
  )

  it('starts any other page as before', async () => {
    await start('/')
    expect(window.location.pathname).toBe('/login')
    expect(storedKey()).toBeNull()
    expect(api.calledWith(PREVIEW)).toHaveLength(0)
  })
})

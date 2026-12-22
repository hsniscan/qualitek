import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { INVITE_TOKEN } from '../test/people-fixtures.ts'
import {
  address,
  openOver,
  OTHER_TOKEN,
  setupInviteLink,
  startAt,
  storedKey,
  STORAGE_KEY,
} from '../test/invite-support.ts'
import { forgetInviteKey, useInviteLink, type InviteLink } from './invite-link.ts'

setupInviteLink()

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

/** What a page would read now. */
function current(): InviteLink {
  let seen: InviteLink | undefined
  const Probe = (): null => {
    seen = useInviteLink()
    return null
  }
  const root = createRoot(document.createElement('div'))
  act(() => {
    root.render(<Probe />)
  })
  act(() => {
    root.unmount()
  })
  if (seen === undefined) throw new Error('nothing was rendered')
  return seen
}

describe('taking the key out of the address', () => {
  it.each([
    ['/invite#KEY'],
    ['/invite/#KEY'],
    ['/invite?utm_source=mail#KEY'],
    ['/invite%23KEY'],
    ['/invite/%23KEY'],
    ['/invite%2523KEY'],
    ['/invite%252523KEY'],
    ['/invite%23KEY?utm_source=mail'],
  ])('%s', (shape) => {
    const replaced = vi.spyOn(window.history, 'replaceState')
    const length = window.history.length
    startAt(shape.replace('KEY', INVITE_TOKEN))

    expect(address()).toBe('/invite')
    expect(replaced).toHaveBeenLastCalledWith(null, '', '/invite')
    expect(window.history).toHaveLength(length)
    expect(storedKey()).toBe(INVITE_TOKEN)
    expect(current().token).toBe(INVITE_TOKEN)
  })

  it.each([
    ['too short', INVITE_TOKEN.slice(0, 42)],
    ['too long', `${INVITE_TOKEN}x`],
    ['a full stop from the sentence', `${INVITE_TOKEN}.`],
    ['a sign outside base64url', `${INVITE_TOKEN.slice(0, 42)}+`],
    ['an encoded sign', `${INVITE_TOKEN.slice(0, 40)}%2F`],
    ['a line break', `${INVITE_TOKEN}%0A`],
  ])('cleans the address but keeps nothing of a key that is %s', (_what, broken) => {
    for (const link of [`/invite#${broken}`, `/invite%23${broken}`]) {
      startAt(link)
      expect(address(), link).toBe('/invite')
      expect(storedKey(), link).toBeNull()
      expect(current().token, link).toBeNull()
      expect(current().broken, link).toBe(true)
    }
  })

  it('drops an earlier key when a broken link is opened after it', () => {
    startAt(`/invite#${INVITE_TOKEN}`)
    startAt('/invite#kopuk')
    expect(storedKey()).toBeNull()
    expect(current().token).toBeNull()
  })

  it('does not call a page opened without a link broken', () => {
    startAt('/invite')
    expect(current()).toMatchObject({ token: null, broken: false })
    startAt(`/invite#${INVITE_TOKEN}`)
    expect(current().broken).toBe(false)
  })

  it.each(['/invite', '/invite#', '/', '/login?next=%2Finvite'])(
    'keeps the key it has when %s says nothing new',
    (path) => {
      startAt(`/invite#${INVITE_TOKEN}`)
      startAt(path)
      expect(current().token).toBe(INVITE_TOKEN)
      expect(storedKey()).toBe(INVITE_TOKEN)
    },
  )

  it.each([
    `/#${INVITE_TOKEN}`,
    `/projects/1#${INVITE_TOKEN}`,
    `/invites#${INVITE_TOKEN}`,
    `/invite/x#${INVITE_TOKEN}`,
    `/inviteX%23${INVITE_TOKEN}`,
    `/invite%24${INVITE_TOKEN}`,
  ])('leaves another page alone: %s', (path) => {
    startAt(path)
    expect(address()).toBe(path)
    expect(current().token).toBeNull()
  })
})

describe('a link opened over the page in the same tab', () => {
  it('replaces the key and is another opening', async () => {
    startAt(`/invite#${INVITE_TOKEN}`)
    const first = current()
    await openOver(`/invite#${OTHER_TOKEN}`)

    expect(address()).toBe('/invite')
    expect(storedKey()).toBe(OTHER_TOKEN)
    expect(current().token).toBe(OTHER_TOKEN)
    expect(current().opened).not.toBe(first.opened)
  })

  it('counts the same link again as another opening, so it is read again', async () => {
    startAt(`/invite#${INVITE_TOKEN}`)
    const first = current()
    await openOver(`/invite#${INVITE_TOKEN}`)
    expect(current().token).toBe(INVITE_TOKEN)
    expect(current().opened).not.toBe(first.opened)
  })
})

describe('forgetting the key', () => {
  it('removes it from the tab, and stays with the same opening', () => {
    startAt(`/invite#${INVITE_TOKEN}`)
    const { opened } = current()
    act(() => {
      forgetInviteKey(INVITE_TOKEN)
    })
    expect(storedKey()).toBeNull()
    expect(current()).toEqual({ opened, token: null, broken: false })
  })

  it('leaves a newer link alone', () => {
    startAt(`/invite#${OTHER_TOKEN}`)
    act(() => {
      forgetInviteKey(INVITE_TOKEN)
    })
    expect(storedKey()).toBe(OTHER_TOKEN)
    expect(current().token).toBe(OTHER_TOKEN)
  })
})

describe('storage of the tab', () => {
  it('is not trusted: what is not a key is no key', () => {
    window.sessionStorage.setItem(STORAGE_KEY, '<b>başka bir şey</b>')
    startAt('/invite')
    expect(current().token).toBeNull()
  })

  it('may be blocked: the key is kept in memory', async () => {
    vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError')
    })
    startAt(`/invite#${INVITE_TOKEN}`)
    expect(address()).toBe('/invite')
    expect(current().token).toBe(INVITE_TOKEN)

    await openOver(`/invite#${OTHER_TOKEN}`)
    expect(current().token).toBe(OTHER_TOKEN)
    act(() => {
      forgetInviteKey(OTHER_TOKEN)
    })
    expect(current().token).toBeNull()
  })

  it('may be full: the new key is in memory, and a reload does not find the old one', async () => {
    startAt(`/invite#${INVITE_TOKEN}`)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    await openOver(`/invite#${OTHER_TOKEN}`)
    expect(current().token).toBe(OTHER_TOKEN)
    expect(storedKey()).toBeNull()
  })

  it('uses nothing that outlives the tab', () => {
    const before = [JSON.stringify(window.localStorage), document.cookie]
    startAt(`/invite#${INVITE_TOKEN}`)
    expect([JSON.stringify(window.localStorage), document.cookie]).toEqual(before)
    expect(window.name).toBe('')
  })
})

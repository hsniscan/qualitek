import { act } from 'react'
import { afterEach, beforeEach } from 'vitest'
import type { InvitationDetails, InvitationPreview } from '../api/invitations-client.ts'
import { startInviteLink } from '../invite/invite-link.ts'
import { messages } from '../messages.ts'
import { installedAnswer, PROJECT_1 } from './fixtures.ts'
import {
  click,
  fakeApi,
  flush,
  form,
  input,
  link,
  mountApp,
  ok,
  submit,
  type,
  user,
  type FakeApi,
  type Handler,
} from './harness.tsx'
import { INVITE_TOKEN, openPreview } from './people-fixtures.ts'

// Opening an invitation link the way main.tsx does: the key is taken before the app is mounted.

export const PREVIEW = 'POST /api/invitations/preview'
export const ACCEPT = 'POST /api/invitations/accept'
export const STORAGE_KEY = 'qk_invite'
export const OTHER_TOKEN = 'baska-bir-uydurma_'.padEnd(43, 'y')

export const userB = {
  id: '0b7c2f7e-1a7b-4d0e-9a51-6a1d1f3c2b20',
  email: 'ikinci@ornek.test',
  displayName: 'İkinci Kullanıcı',
  locale: 'tr',
} as const

export const details = (overrides: Partial<InvitationDetails> = {}): InvitationDetails => {
  const { invitation } = openPreview()
  if (invitation === null) throw new Error('the fixture is an open invitation')
  return { ...invitation, ...overrides }
}

export const open = (overrides: Partial<InvitationDetails> = {}): Handler => {
  const answer: InvitationPreview = { state: 'open', invitation: details(overrides) }
  return ok(answer)
}

export const closed = (state: string): Handler => ok({ state, invitation: null })

/** The server takes the invitation, and the project can be opened. */
export const accepted = {
  [ACCEPT]: ok({ projectId: PROJECT_1 }, 201),
  [`GET /api/projects/${PROJECT_1}`]: ok(installedAnswer()),
} as const

export const visitorApi = (extra: Readonly<Record<string, Handler>> = {}): FakeApi =>
  fakeApi({ [PREVIEW]: open(), 'POST /api/auth/login': ok({ user }), ...extra })

export const memberApi = (extra: Readonly<Record<string, Handler>> = {}): FakeApi =>
  visitorApi({
    'GET /api/auth/me': ok({ user }),
    'POST /api/auth/logout': ok(null),
    ...extra,
  })

let stop: () => void = () => undefined

/** What main.tsx does first; also a reload, when the address has nothing new. */
export function startAt(address: string): void {
  stop()
  window.history.replaceState(null, '', address)
  act(() => {
    stop = startInviteLink()
  })
}

/** Every test starts and ends without a key. */
export function setupInviteLink(): void {
  beforeEach(() => {
    window.sessionStorage.clear()
    startAt('/')
  })
  afterEach(() => {
    window.sessionStorage.clear()
    startAt('/')
    stop()
  })
}

export async function openLink(
  api: FakeApi,
  options: { readonly token?: string; readonly languages?: readonly string[] } = {},
): Promise<void> {
  startAt(`/invite#${options.token ?? INVITE_TOKEN}`)
  await mountApp(api, { path: '/invite', languages: options.languages })
}

/** The way a browser announces a link opened over the page it is on. */
export async function openOver(address: string): Promise<void> {
  window.history.pushState(null, '', address)
  act(() => {
    window.dispatchEvent(new Event('hashchange'))
  })
  await flush()
}

export async function follow(name: string): Promise<void> {
  const found = link(name)
  if (found === undefined) throw new Error(`no link "${name}"`)
  await click(found)
}

export async function signIn(email: string): Promise<void> {
  type(input(messages.tr.email_label), email)
  type(input(messages.tr.password_label), 'uzun-bir-deneme-parolasi')
  await submit(form())
}

export const storedKey = (): string | null => window.sessionStorage.getItem(STORAGE_KEY)
export const address = (): string => window.location.href.slice(window.location.origin.length)

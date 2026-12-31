import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach } from 'vitest'
import { createApiClient } from '../api/api-client.ts'
import { createAuthClient } from '../api/auth-client.ts'
import { createInvitationsClient } from '../api/invitations-client.ts'
import { createPeopleClient } from '../api/people-client.ts'
import { createProjectsClient } from '../api/projects-client.ts'
import { createRecordsClient } from '../api/records-client.ts'
import { createRolesClient } from '../api/roles-client.ts'
import { createViewsClient } from '../api/views-client.ts'
import { App } from '../App.tsx'
// Loaded before it is asked for, as in a browser that has it already.
import '../grid/write/kit.ts'
import { fetchHealth } from '../health-client.ts'
import { pickLocale } from '../messages.ts'
import { startSession } from '../session/use-auth-session.ts'
import { installDialogDouble } from './dialog-double.ts'
import { CATALOG } from './fixtures.ts'

// Small DOM harness: React's act() plus a scripted fetch. No extra test library needed.

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true
installDialogDouble()
// There is one tab in a test: signing out asks no other ones, and waits for no answer of theirs.
Reflect.deleteProperty(globalThis, 'BroadcastChannel')

export type Handler = (body: unknown) => Response | Promise<Response>

export const ok =
  (data: unknown, status = 200): Handler =>
  () =>
    new Response(JSON.stringify({ success: true, data, error: null }), { status })

export const fail =
  (status: number, code: string, details?: unknown): Handler =>
  () =>
    new Response(
      JSON.stringify({
        success: false,
        data: null,
        error: details === undefined ? { code } : { code, details },
      }),
      { status },
    )

export const networkDown: Handler = () => Promise.reject(new TypeError('Failed to fetch'))

/** Never settles: keeps a request in flight. */
export const hang: Handler = () => new Promise<Response>(() => undefined)

export interface Gate {
  readonly handler: Handler
  /** Answers every request held so far with the given handler. */
  readonly release: (answer: Handler) => Promise<void>
}

/** Holds requests until the test releases them: for double clicks and loading states. */
export function gate(): Gate {
  const waiting: { body: unknown; resolve: (response: Response | Promise<Response>) => void }[] = []
  return {
    handler: (body) =>
      new Promise<Response>((resolve) => {
        waiting.push({ body, resolve })
      }),
    release: async (answer) => {
      for (const { body, resolve } of waiting.splice(0)) resolve(answer(body))
      await flush()
    },
  }
}

export const user = {
  id: '0b7c2f7e-1a7b-4d0e-9a51-6a1d1f3c2b10',
  email: 'deneme@ornek.test',
  displayName: 'Deneme Kullanıcı',
  locale: 'tr',
} as const

export interface Call {
  readonly key: string
  readonly body: unknown
}

export interface FakeApi {
  readonly fetchFn: typeof fetch
  readonly calls: Call[]
  readonly routes: Map<string, Handler>
  readonly calledWith: (key: string) => readonly Call[]
}

const healthReport = {
  status: 'ok',
  api: 'up',
  database: 'up',
  checked_at: '2026-01-02T03:04:05.000Z',
}

/** Routes keyed "METHOD /path". Defaults: registration on, not signed in, health ok, no accounts,
 * the made-up package catalogue. */
export function fakeApi(overrides: Readonly<Record<string, Handler>> = {}): FakeApi {
  const routes = new Map<string, Handler>(
    Object.entries({
      'GET /api/auth/options': ok({ registrationEnabled: true }),
      'GET /api/auth/me': fail(401, 'not_authenticated'),
      'GET /api/health': ok(healthReport),
      'GET /api/projects': ok({
        canCreateAccount: true,
        closedAccounts: [],
        deletedProjects: [],
        accounts: [],
      }),
      'GET /api/packages': ok({ packages: CATALOG }),
      ...overrides,
    }),
  )
  const calls: Call[] = []
  const fetchFn: typeof fetch = (input, init) => {
    const method = init?.method ?? 'GET'
    const path =
      typeof input === 'string' ? input : input instanceof URL ? input.pathname : input.url
    const key = `${method} ${path}`
    const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
    calls.push({ key, body })
    // No company account has a template, unless the test gives it one.
    const none = /^GET \/api\/(projects|accounts)\/[^/]+\/templates$/.test(key)
    const handler = routes.get(key) ?? (none ? ok({ templates: [] }) : fail(404, 'not_found'))
    return Promise.resolve(handler(body))
  }
  return { fetchFn, calls, routes, calledWith: (key) => calls.filter((c) => c.key === key) }
}

let container: HTMLDivElement
let root: Root

export function setupDom(): () => HTMLDivElement {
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
  })
  return () => container
}

export async function flush(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

export interface MountOptions {
  readonly path?: string
  readonly languages?: readonly string[] | undefined
  /** What the entry of the history holds, as after a reload. */
  readonly state?: unknown
}

export async function mountApp(api: FakeApi, options: MountOptions = {}): Promise<void> {
  window.history.replaceState(options.state ?? null, '', options.path ?? '/')
  const apiClient = createApiClient({ fetchFn: api.fetchFn })
  const client = createAuthClient(apiClient)
  const boot = startSession(client)
  await act(async () => {
    root.render(
      <App
        client={client}
        projects={createProjectsClient(apiClient)}
        people={createPeopleClient(apiClient)}
        roles={createRolesClient(apiClient)}
        views={createViewsClient(apiClient)}
        records={createRecordsClient(apiClient)}
        invitations={createInvitationsClient(apiClient)}
        boot={boot}
        initialLocale={pickLocale(options.languages ?? ['tr-TR'])}
        loadHealth={() => fetchHealth(api.fetchFn)}
      />,
    )
    await Promise.resolve()
  })
  await flush()
}

export function input(label: string): HTMLInputElement {
  const labelElement = [...container.querySelectorAll('label')].find(
    (element) => element.textContent.trim() === label,
  )
  const target = labelElement?.control
  if (!(target instanceof HTMLInputElement)) throw new Error(`no input labelled "${label}"`)
  return target
}

export function button(name: string): HTMLButtonElement {
  const found = [...container.querySelectorAll('button')].find(
    (element) => element.textContent.trim() === name || element.getAttribute('aria-label') === name,
  )
  if (found === undefined) throw new Error(`no button "${name}"`)
  return found
}

export function link(name: string): HTMLAnchorElement | undefined {
  return [...container.querySelectorAll('a')].find((a) => a.textContent.trim() === name)
}

export function select(label: string): HTMLSelectElement {
  const labelElement = [...container.querySelectorAll('label')].find(
    (element) => element.textContent.trim() === label,
  )
  const target = labelElement?.control
  if (!(target instanceof HTMLSelectElement)) throw new Error(`no select labelled "${label}"`)
  return target
}

export function choose(element: HTMLSelectElement, value: string): void {
  act(() => {
    element.value = value
    element.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

/** Leaves a field the way a user does: React's onBlur listens to focusout. */
export function blur(element: HTMLElement): void {
  act(() => {
    element.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
  })
}

/** Text of the first alert that says something; '' when every alert is empty. */
export function alertText(): string {
  const texts = [...container.querySelectorAll('[role="alert"]')].map((element) =>
    element.textContent.trim(),
  )
  return texts.find((text) => text !== '') ?? ''
}

/** Text of the focused element when it is an alert; null when focus is elsewhere. */
export function focusedAlertText(): string | null {
  const active = document.activeElement
  return active?.getAttribute('role') === 'alert' ? active.textContent.trim() : null
}

/** Text of every element the control points to with aria-describedby: what is read out with it. */
export function describedBy(control: HTMLElement): string {
  const ids = (control.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean)
  return ids.map((id) => document.getElementById(id)?.textContent.trim() ?? '').join(' ')
}

export function heading(): string {
  return container.querySelector('h1')?.textContent.trim() ?? ''
}

/** The project the menu names, whatever page is open in it; '' outside a project. */
export const menuProject = (): string =>
  container.querySelector('.frame .pick-name')?.textContent.trim() ?? ''

const valueDescriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')

export function type(element: HTMLInputElement, value: string): void {
  act(() => {
    valueDescriptor?.set?.call(element, value)
    element.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

export async function click(element: HTMLElement): Promise<void> {
  act(() => {
    element.click()
  })
  await flush()
}

export async function submit(form: HTMLFormElement | null): Promise<void> {
  if (form === null) throw new Error('no form')
  act(() => {
    form.requestSubmit()
  })
  await flush()
}

export function form(): HTMLFormElement | null {
  return container.querySelector('form')
}

export async function goBack(): Promise<void> {
  await new Promise<void>((resolve) => {
    window.addEventListener(
      'popstate',
      () => {
        resolve()
      },
      { once: true },
    )
    window.history.back()
  })
  await flush()
}

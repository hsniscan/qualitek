import { act } from 'react'
import type { Locale } from '../messages.ts'
import { navigate, projectPath, projectSettingsPath } from '../routing/routing.ts'
import {
  installedAnswer,
  menuModule,
  named,
  PROJECT_1,
  type MenuFixture,
  type ProjectAnswer,
} from '../test/fixtures.ts'
import { fakeApi, flush, mountApp, ok, user, type FakeApi, type Handler } from '../test/harness.tsx'

// A made-up project for the tests of its shell: two lines of work the program has never heard of.

export const PROJECT = `GET /api/projects/${PROJECT_1}`
export const HOME = 'GET /api/projects'
export const SETTINGS = projectSettingsPath(PROJECT_1)
export const at = (rest: string): string => `${projectPath(PROJECT_1)}/${rest}`

/** "Kule" has a module of two views; "Köprü" one of a type the program does not know. */
export const TWO_LINES: MenuFixture = {
  disciplines: [
    { id: 'tower', label: named('Kule') },
    { id: 'bridge', label: named('Köprü') },
  ],
  modules: [
    menuModule('floors', 'Katlar', 'tower', [
      { id: 'floor_list', type: 'queue', label: named('Kat listesi') },
      { id: 'floor_plan', type: 'hologram', label: named('Kat planı') },
    ]),
    menuModule('lifts', 'Asansörler', 'tower'),
    menuModule('piers', 'Ayaklar', 'bridge', [
      { id: 'pier_view', type: 'hologram', label: named('Ayak görünümü') },
    ]),
    // The names of pages of the program, as module ids.
    menuModule('people', 'Ekipler', null),
    menuModule('settings', 'Ayarlanan aletler', null),
  ],
}

export const withMenu = (menu: MenuFixture): ProjectAnswer => ({ ...installedAnswer(), menu })

export interface OpenShellOptions {
  readonly path?: string
  readonly locale?: Locale
  readonly name?: string
  readonly routes?: Readonly<Record<string, Handler>>
  readonly state?: unknown
}

export async function openShell(
  answer: ProjectAnswer | Handler,
  {
    path = SETTINGS,
    locale = 'tr',
    name = user.displayName,
    routes = {},
    state,
  }: OpenShellOptions = {},
): Promise<FakeApi> {
  const api = fakeApi({
    'GET /api/auth/me': ok({ user: { ...user, locale, displayName: name } }),
    [PROJECT]: typeof answer === 'function' ? answer : ok(answer),
    ...routes,
  })
  await mountApp(api, { path, state })
  return api
}

export async function go(path: string): Promise<void> {
  act(() => {
    navigate(path)
  })
  await flush()
}

export async function comeBackToTheTab(): Promise<void> {
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await flush()
}

const frame = (): Element => {
  const found = document.querySelector('.frame')
  if (found === null) throw new Error('no menu')
  return found
}

/** What stands in the menu between the switchers and the person, line by line. */
export const menuLines = (): readonly string[] =>
  [...frame().querySelectorAll('nav a, nav p')].map((element) => element.textContent.trim())

export function menuLink(name: string): HTMLAnchorElement {
  const found = [...frame().querySelectorAll<HTMLAnchorElement>('nav a')].find(
    (a) => a.textContent.trim() === name,
  )
  if (found === undefined) throw new Error(`no "${name}" in the menu`)
  return found
}

export const currentInMenu = (): readonly string[] =>
  [...frame().querySelectorAll('nav [aria-current]')].map((one) => one.textContent.trim())

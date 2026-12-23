import { act } from 'react'
import type { ProjectRoles, RoleChangeInput } from '../api/roles-client.ts'
import { messages, type Locale } from '../messages.ts'
import { bodies, buttonIn, openDialog } from '../people/test-support.ts'
import { projectRolesPath } from '../routing/routing.ts'
import { PROJECT_1, installedAnswer } from '../test/fixtures.ts'
import { click, fakeApi, mountApp, ok, user, type FakeApi, type Handler } from '../test/harness.tsx'
import { CHECKER_ROLE, projectRoles } from '../test/roles-fixtures.ts'

// What the tests of the "Roles" page share. All made up (rule 9).

export const ROLES = `GET /api/projects/${PROJECT_1}/roles`
export const CHANGE = `POST /api/projects/${PROJECT_1}/roles/change`
export const REVERT = `POST /api/projects/${PROJECT_1}/roles/revert`

export interface OpenOptions {
  readonly roles?: ProjectRoles
  readonly routes?: Readonly<Record<string, Handler>>
  readonly locale?: Locale
}

export async function openRoles(options: OpenOptions = {}): Promise<FakeApi> {
  const api = fakeApi({
    'GET /api/auth/me': ok({ user: { ...user, locale: options.locale ?? 'tr' } }),
    [`GET /api/projects/${PROJECT_1}`]: ok(installedAnswer()),
    [ROLES]: ok(options.roles ?? projectRoles()),
    ...options.routes,
  })
  await mountApp(api, { path: projectRolesPath(PROJECT_1) })
  return api
}

/** The answers in turn; the last one stays. */
export const inTurn = (...answers: readonly [Handler, ...Handler[]]): Handler => {
  let at = 0
  return (body) => {
    const answer = answers[Math.min(at, answers.length - 1)] ?? answers[0]
    at += 1
    return answer(body)
  }
}

export const items = (): readonly HTMLButtonElement[] => [
  ...document.querySelectorAll<HTMLButtonElement>('.role-item'),
]
export const item = (name: string): HTMLButtonElement => {
  const found = items().find(
    (one) => one.querySelector('.role-item-name')?.textContent.trim() === name,
  )
  if (found === undefined) throw new Error(`no role "${name}"`)
  return found
}
export const openRole = (name: string): Promise<void> => click(item(name))
export const panel = (): HTMLElement => {
  const found = document.querySelector<HTMLElement>('.role-panel')
  if (found === null) throw new Error('no role is open')
  return found
}
export const press = (name: string): Promise<void> => click(buttonIn(panel(), name))

/** The box with these words on it, or this name, inside the group with that heading. */
export function box(name: string, group?: string): HTMLInputElement {
  const scope =
    group === undefined
      ? panel()
      : [...panel().querySelectorAll('[role="group"]')].find(
          (one) =>
            document
              .getElementById(one.getAttribute('aria-labelledby') ?? '')
              ?.textContent.trim() === group,
        )
  const found = [...(scope?.querySelectorAll('input') ?? [])].find(
    (input) =>
      input.getAttribute('aria-label') === name ||
      input.closest('label')?.querySelector('span')?.firstChild?.textContent?.trim() === name,
  )
  if (found === undefined) throw new Error(`no box "${name}" in "${group ?? 'the role'}"`)
  return found
}
export const isClosed = (control: HTMLElement): boolean =>
  control.getAttribute('aria-disabled') === 'true'

/** Opens the tables of a module, or the fields of a table, by the words read out for its button. */
export async function unfold(about: string): Promise<void> {
  const found = [...panel().querySelectorAll<HTMLElement>('.disclosure')].find(
    (one) => one.querySelector('.visually-hidden')?.textContent.trim() === about,
  )
  if (found === undefined) throw new Error(`nothing to open for "${about}"`)
  await click(found)
}

export const sent = (api: FakeApi, key = CHANGE): readonly RoleChangeInput[] =>
  bodies(api, key) as unknown as readonly RoleChangeInput[]

/** Every id of the made-up project: none of them may ever be read on the page. */
export const IDS =
  /\b(?:doc|item|note|area|store|screens|\w+_role|\w+_(?:no|flow|state|on|at|by|edit|text)|sides\.\w+|sample_package|main_contractor|grants)\b/

export const choose = (select: HTMLSelectElement, value: string): void => {
  act(() => {
    select.value = value
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

const tr = messages.tr
export const save = tr.roles_save
export const agree = (): Promise<void> =>
  click(buttonIn(openDialog(), tr.roles_effect_confirm_save))
/** Everything the open question says. */
export const words = (): string => openDialog().textContent
/** The box for files is taken from the documents. */
export async function closeFiles(): Promise<void> {
  await unfold('Saha: tablolar')
  await click(box(tr.roles_action_export, 'Belge'))
}
export const withoutFiles = {
  ...CHECKER_ROLE.grants.records,
  doc: ['read', 'create', 'update'],
}

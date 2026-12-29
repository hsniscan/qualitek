import { act } from 'react'
import { afterEach, beforeEach, vi } from 'vitest'
import type { CardDesign, CardEffect } from '../api/card-design-client.ts'
import { layOutGrids } from '../grid/test-support.tsx'
import {
  cardOf,
  liftServer,
  openLifts,
  settle,
  under,
  type LiftServer,
} from '../modules/test-lifts.ts'
import { named } from '../test/fixtures.ts'
import {
  click,
  fail,
  input,
  ok,
  setupDom,
  type,
  user,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'
import { onScreen, WIDE } from '../test/screen.ts'
import './arranging.ts'
import { applied, DESIGN, EFFECT, type Asked } from './test-card-design.ts'

// "Kartı düzenle" over the card of a lift, as a part of the site, with a server that keeps the card it is given.

export const getContainer = setupDom()
layOutGrids()

export const LIFT = cardOf('lift')
export const DESIGNS = `${LIFT}/design?person=${user.id}`
export const ARRANGE = `POST ${under}/cards/lift/layout`
export const REVERT = `POST ${under}/cards/lift/layout/revert`

export interface Site {
  readonly api: FakeApi
  readonly server: LiftServer
  /** What the server has by now. */
  readonly now: {
    design: CardDesign
    effect: Partial<CardEffect>
    /** The tabs of the card between the first one and the history. */
    tabs: { id: string; label: ReturnType<typeof named> }[]
    mayDesign: boolean
  }
  /** What was asked for, the unconfirmed ones too. */
  readonly asked: () => readonly Asked[]
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  onScreen(WIDE)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const NDT = { id: 'checks', label: named('Kontrol') }
/** The site at the card of the first lift. */
export async function openSite(
  given: Partial<Site['now']> = {},
  routes: Readonly<Record<string, Handler>> = {},
): Promise<Site> {
  const server = liftServer()
  const now: Site['now'] = { design: DESIGN, effect: {}, tabs: [NDT], mayDesign: true, ...given }
  let versions = 1
  const own: Record<string, Handler> = {
    [LIFT]: async (body) => {
      const answer = await server.routes[LIFT]?.(body)
      const { data } = (await answer?.json()) as { data: { tabs: object[] } & object }
      const [general = {}, ...last] = data.tabs
      const more = now.tabs.map(({ id, label }) => ({
        ...{ id, label },
        boxes: [
          {
            ...{ kind: 'facts', id: `in ${id}`, label: null },
            fields: [{ path: `of_${id}`, label: named(`Alan ${id}`), type: 'text' }],
          },
        ],
      }))
      const may = now.mayDesign ? { design: true } : {}
      return ok({ ...data, tabs: [general, ...more, ...last], ...may })(body)
    },
    [DESIGNS]: (body) => ok(now.design)(body),
    [ARRANGE]: (body) => {
      const { id, confirmed, baseVersionId, tabs } = body as Asked
      if (baseVersionId !== now.design.baseVersionId)
        return fail(409, 'definition_changed')(undefined)
      if (!confirmed)
        return ok({ result: 'effect', effect: { ...EFFECT, ...now.effect } })(undefined)
      versions += 1
      server.stamp = `after ${String(versions)}`
      const change = { ...applied(id), versionId: `version-${String(versions)}` }
      now.design = {
        ...{ ...now.design, baseVersionId: change.versionId },
        undo: { patchId: id, at: change.at },
      }
      now.tabs = [
        ...now.tabs.map((tab) => ({ ...tab, id: `${tab.id}+` })),
        ...tabs.flatMap((tab) =>
          tab.id === null ? [{ id: 'saved-tab', label: named(tab.label ?? '') }] : [],
        ),
      ]
      return ok({ result: 'applied', change })(undefined)
    },
    [REVERT]: (body) => {
      const { id } = body as { id: string }
      versions += 1
      server.stamp = `after ${String(versions)}`
      now.design = { ...DESIGN, baseVersionId: `version-${String(versions)}` }
      now.tabs = [NDT]
      const change = { ...applied(id), versionId: now.design.baseVersionId }
      return ok({ result: 'applied', change })(undefined)
    },
  }
  const api = await openLifts(server, undefined, { ...own, ...routes })
  // With a press: closing it is a step back in the history.
  await click(document.querySelector<HTMLElement>('.grid-card-open') ?? document.body)
  await later()
  return { api, server, now, asked: () => api.calledWith(ARRANGE).map(({ body }) => body as Asked) }
}

/** What waits a moment has waited, and what comes of it is drawn. */
export async function later(ms = 800): Promise<void> {
  await settle()
  await act(() => vi.advanceTimersByTimeAsync(ms))
  await settle()
}

export const card = (): HTMLElement | null => document.querySelector('.record-card')
export const panel = (): HTMLDialogElement | null => document.querySelector('.filter-panel')
export const words = (element: Element | null): string =>
  (element?.textContent ?? '').replace(/\s+/g, ' ')
export const pageTitle = (): string => words(panel()?.querySelector('h2') ?? null)
export const alerts = (): string =>
  [...(panel()?.querySelectorAll('[role="alert"]') ?? [])].map(words).join(' ').trim()
export const tabNow = (): string =>
  words(card()?.querySelector('[role="tab"][aria-selected="true"]') ?? null)

const within = (root: Element | null, name: string): HTMLElement | undefined =>
  [...(root?.querySelectorAll<HTMLElement>('button') ?? [])].find((one) =>
    [one.getAttribute('aria-label'), words(one)].includes(name),
  )
export const has = (name: string, root: Element | null = panel()): boolean =>
  within(root, name) !== undefined
export const buttonIn = (name: string, root: Element | null = panel()): HTMLElement => {
  const found = within(root, name)
  if (found === undefined) throw new Error(`no ${name} in: ${words(root)}`)
  return found
}
/** Presses it, and waits until the next press is taken. */
export async function press(name: string, root: Element | null = panel()): Promise<void> {
  await click(buttonIn(name, root))
  await later()
}
export const openPanel = (): Promise<void> => press('Kartı düzenle', card())
export const check = (name: string): HTMLInputElement => {
  const found = [...(panel()?.querySelectorAll('label.card-field') ?? [])].find(
    (one) => words(one) === `Alan ${name}`,
  )
  const box = found?.querySelector('input')
  if (box == null) throw new Error(`no field ${name}`)
  return box
}
export async function choose(...names: readonly string[]): Promise<void> {
  for (const name of names) await click(check(name))
}
/** A choice in the list of where they go: by its name, without what stands beside it. */
export const item = (name: string): HTMLElement => {
  const all = [...(panel()?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])]
  const found = all.find((one) => words(one.querySelector('span') ?? one) === name)
  if (found === undefined) throw new Error(`no ${name} among: ${all.map(words).join('; ')}`)
  return found
}
export async function goTo(name: string): Promise<void> {
  await press('Taşı')
  await click(item(name))
  await later()
}
export const write = (label: string, text: string): void => {
  type(input(label), text)
}
/** The headings with what stands under each. */
export const boxes = (): readonly string[] =>
  [...(panel()?.querySelectorAll('.card-box') ?? [])].map((box) => {
    const fields = [...box.querySelectorAll('label.card-field')].map((one) =>
      words(one).replace('Alan ', ''),
    )
    return `${words(box.querySelector('h4'))}: ${fields.join(' ')}`
  })
export const escape = (on: Element | null = panel()): void => {
  act(() => {
    on?.dispatchEvent(new Event('cancel', { cancelable: true }))
  })
}
/** Load and speed in a new tab "Ölçü" with the box "Ölçüler"; `paint` is hidden. */
export async function arrangeAll(): Promise<void> {
  await choose('load', 'speed')
  await goTo('Yeni sekme…')
  write('Sekmenin adı', 'Ölçü')
  write('İlk başlığın adı', 'Ölçüler')
  await press('Tamam')
  await choose('paint')
  await press('Gizle')
}

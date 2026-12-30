import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { messages } from '../messages.ts'
import { projectPath } from '../routing/routing.ts'
import { installedAnswer, PROJECT_1, projectDetail } from '../test/fixtures.ts'
import { button, click, fail, gate, goBack, networkDown, ok, setupDom } from '../test/harness.tsx'
import {
  at,
  go,
  HOME,
  menuLines,
  openShell,
  SETTINGS,
  TWO_LINES,
  withMenu,
} from './test-support.ts'

// The menu on a phone (decision 0017, section 11): a row on top, and a panel over the whole screen.
// Which of the two menus is seen is a matter of the style sheet; both are in the document here.

const tr = messages.tr
const getContainer = setupDom()
const panel = (): HTMLDialogElement | null => getContainer().querySelector('dialog.menu-panel')
const inPanel = (name: string): HTMLElement => {
  const found = [...(panel()?.querySelectorAll<HTMLElement>('a, button') ?? [])].find(
    (one) => one.textContent.trim() === name || one.getAttribute('aria-label') === name,
  )
  if (found === undefined) throw new Error(`no "${name}" in the panel`)
  return found
}
const opener = (): HTMLButtonElement => button(tr.menu_open)
async function openPanel(): Promise<void> {
  opener().focus()
  await click(opener())
}

describe('the row on top', () => {
  it('says where one is: the project, its company account, the line of work', async () => {
    await openShell(withMenu(TWO_LINES), { path: at('m/piers') })
    const where = getContainer().querySelector('.bar .bar-where')
    expect(where?.textContent).toBe(`${projectDetail().name} Örnek Yapı, Köprü`)
    expect(where?.getAttribute('title')).toBe(`${projectDetail().name}, Örnek Yapı, Köprü`)
    expect(opener().getAttribute('aria-haspopup')).toBe('dialog')
  })

  it('leaves the line of work out where there is none, and has the button before the project is read', async () => {
    await openShell(withMenu({ ...TWO_LINES, disciplines: [], modules: [] }))
    expect(getContainer().querySelector('.bar .pick-small')?.textContent).toBe('Örnek Yapı')
    await openShell(networkDown)
    expect(opener()).toBeTruthy()
  })
})

describe('the panel', () => {
  it('has the same menu in the same order, and the way out', async () => {
    await openShell(withMenu(TWO_LINES))
    expect(panel()).toBeNull()
    await openPanel()
    const lines = [...(panel()?.querySelectorAll('nav a, nav p') ?? [])].map((one) =>
      one.textContent.trim(),
    )
    expect(lines).toEqual(menuLines())
    expect(panel()?.getAttribute('aria-label')).toBe(tr.menu_open)
    expect(document.activeElement).toBe(inPanel(tr.menu_close))
    expect(inPanel(tr.sign_out)).toBeTruthy()
  })

  it.each(['the button', 'Escape'])('gives the focus back when closed with %s', async (way) => {
    await openShell(installedAnswer())
    await openPanel()
    if (way === 'Escape') {
      act(() => {
        panel()?.dispatchEvent(new Event('cancel', { cancelable: true }))
      })
    } else await click(inPanel(tr.menu_close))
    expect(panel()).toBeNull()
    expect(document.activeElement).toBe(opener())
  })

  it('can be opened again after the browser closed it by itself', async () => {
    await openShell(installedAnswer())
    await openPanel()
    act(() => {
      panel()?.close()
      panel()?.dispatchEvent(new Event('close'))
    })
    expect(panel()).toBeNull()
    await openPanel()
    expect(panel()?.open).toBe(true)
  })

  it('closes on the way to another page, whose heading takes the focus', async () => {
    await openShell(installedAnswer())
    await openPanel()
    await click(inPanel('Kiremitler'))
    expect(panel()).toBeNull()
    expect(window.location.pathname).toBe(at('m/tiles'))
    expect(document.activeElement?.tagName).toBe('H1')
    expect(document.activeElement?.textContent).toBe('Kiremitler')
  })

  it('closes on the item of the page that is open, and leaves the focus at the button', async () => {
    await openShell(installedAnswer())
    await openPanel()
    await click(inPanel(tr.settings_heading))
    expect(panel()).toBeNull()
    expect(window.location.pathname).toBe(SETTINGS)
    expect(document.activeElement).toBe(opener())
  })

  it('is not a step of its own for the back button, which leads to the page before', async () => {
    await openShell(installedAnswer())
    await go(at('m/tiles'))
    const steps = window.history.length
    await openPanel()
    expect(window.history.length).toBe(steps)
    await goBack()
    expect(window.location.pathname).toBe(SETTINGS)
    expect(panel()).toBeNull()
  })

  it('keeps open while a list in it is closed with Escape', async () => {
    await openShell(withMenu(TWO_LINES), { path: at('m/lifts') })
    await openPanel()
    const list = inPanel('İş kolu: Kule')
    await click(list)
    expect(list.getAttribute('aria-expanded')).toBe('true')
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    act(() => {
      list.dispatchEvent(escape)
    })
    // Taken: the browser asks the dialog to close only for a key nobody has taken.
    expect(escape.defaultPrevented).toBe(true)
    expect(list.getAttribute('aria-expanded')).toBe('false')
    expect(panel()?.open).toBe(true)
  })

  it('keeps the list of projects open, and the focus in the panel, when it is read again', async () => {
    const held = gate()
    const api = await openShell(installedAnswer(), {
      routes: { [HOME]: fail(503, 'service_busy') },
    })
    await openPanel()
    const list = inPanel(`Proje değiştir: ${projectDetail().name}, Örnek Yapı`)
    await click(list)
    api.routes.set(HOME, held.handler)
    const retry = inPanel(tr.retry)
    retry.focus()
    await click(retry)
    expect(list.getAttribute('aria-expanded')).toBe('true')
    expect(document.activeElement).toBe(list)
    await held.release(
      ok({ canCreateAccount: false, closedAccounts: [], deletedProjects: [], accounts: [] }),
    )
    expect(list.getAttribute('aria-expanded')).toBe('true')
  })

  // A tablet turned on its side: the panel would be out of sight and still hold the page.
  it('closes when the window becomes wide enough for the menu beside the page', async () => {
    const watchers = new Set<() => void>()
    const wide = {
      matches: false,
      addEventListener: (_type: string, watcher: () => void) => watchers.add(watcher),
      removeEventListener: (_type: string, watcher: () => void) => watchers.delete(watcher),
    }
    vi.stubGlobal('matchMedia', () => wide)
    try {
      await openShell(installedAnswer())
      await openPanel()
      const change = (matches: boolean): void => {
        wide.matches = matches
        act(() => {
          for (const watcher of [...watchers]) watcher()
        })
      }
      change(false)
      expect(panel()?.open).toBe(true)
      change(true)
      expect(panel()).toBeNull()
      expect(watchers.size).toBe(0)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('says in the panel why signing out did not work', async () => {
    await openShell(installedAnswer(), { routes: { 'POST /api/auth/logout': networkDown } })
    await openPanel()
    await click(inPanel(tr.sign_out))
    expect(panel()?.querySelector('[role="alert"]')?.textContent).toBe(tr.error_network_error)
  })
})

it('has the ways out while the project cannot be read', async () => {
  await openShell(networkDown, { path: projectPath(PROJECT_1) })
  await openPanel()
  expect(inPanel(tr.menu_all_projects).getAttribute('href')).toBe('/')
  expect(inPanel(tr.sign_out)).toBeTruthy()
})

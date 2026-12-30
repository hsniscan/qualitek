import { act } from 'react'
import { describe, expect, it } from 'vitest'
import { format, messages } from '../messages.ts'
import { projectPath } from '../routing/routing.ts'
import {
  ACCOUNT_A,
  ACCOUNT_B,
  account,
  installedAnswer,
  PROJECT_1,
  PROJECT_2,
  projectDetail,
  projectSummary,
  type AccountFixture,
} from '../test/fixtures.ts'
import {
  alertText,
  button,
  click,
  gate,
  heading,
  link,
  networkDown,
  ok,
  setupDom,
  type,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'
import { HOME, menuLines, openShell, PROJECT } from './test-support.ts'

// The project switcher (decision 0017, section 5): a button that opens a list of links.

const tr = messages.tr
const getContainer = setupDom()

const idOf = (n: number): string => `aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, '0')}`
const here = projectSummary()
const own = account({
  id: ACCOUNT_A,
  name: 'Örnek Yapı',
  projects: [
    projectSummary({ id: idOf(11), name: 'Eski Saha', status: 'archived' }),
    here,
    projectSummary({ id: idOf(12), name: 'Yeni Saha', setupPending: true }),
  ],
})
const shared = account({
  id: ACCOUNT_B,
  name: 'Deneme Endüstri',
  role: null,
  canCreateProject: false,
  projects: [projectSummary({ id: PROJECT_2, name: 'Numune Sahası', code: null })],
})
const list = (...accounts: readonly AccountFixture[]): Handler =>
  ok({ canCreateAccount: false, closedAccounts: [], deletedProjects: [], accounts })

const opener = (): HTMLButtonElement =>
  button(format('tr', 'menu_project_button', { project: here.name, account: own.name }))
const popover = (): Element | null => getContainer().querySelector('.popover')
const words = (selector: string): readonly string[] =>
  [...(popover()?.querySelectorAll(selector) ?? [])].map((one) =>
    one.textContent.replace(/\s+/g, ' ').trim(),
  )

async function openList(projects: Handler): Promise<FakeApi> {
  const api = await openShell(installedAnswer(), { routes: { [HOME]: projects } })
  await click(opener())
  return api
}

describe('the button', () => {
  it('names the project and its company account, in full where they are cut', async () => {
    const name = 'Uzun Proje Adı '.repeat(8).trim()
    await openShell(installedAnswer({}, { name }))
    const full = `Proje değiştir: ${name}, ${projectDetail().accountName}`
    expect(button(full).title).toBe(full)
    expect(button(full).textContent).toBe(`${name}${projectDetail().accountName}`)
    expect(button(full).getAttribute('aria-expanded')).toBe('false')
  })

  it('reads the list only when it is opened, and once', async () => {
    const api = await openShell(installedAnswer(), { routes: { [HOME]: list(own) } })
    expect(api.calledWith(HOME)).toHaveLength(0)
    for (let presses = 0; presses < 3; presses += 1) await click(opener())
    expect(popover()).not.toBeNull()
    expect(api.calledWith(HOME)).toHaveLength(1)
  })
})

describe('the list', () => {
  it('has the projects of one’s own accounts, then those of others with their account', async () => {
    await openList(list(shared, own))
    expect(words('.popover-group')).toEqual(['Örnek Yapı', tr.selection_shared_heading])
    // Archived ones last. "Etkin" is not said: only what is unusual is.
    expect(words('li')).toEqual([
      'Deneme Sahası',
      `Yeni Saha ${tr.project_setup_pending}`,
      `Eski Saha ${tr.project_status_archived}`,
      'Numune Sahası Deneme Endüstri',
    ])
    expect(popover()?.querySelector('[aria-current="true"]')?.textContent).toBe(here.name)
    expect(link(tr.menu_all_projects)?.getAttribute('href')).toBe('/')
  })

  it('is there at once with the way out, also before the projects are', async () => {
    const held = gate()
    await openList(held.handler)
    expect(popover()?.querySelector('[aria-busy="true"]')).not.toBeNull()
    expect(link(tr.menu_all_projects)).toBeDefined()
    await held.release(list(own))
    expect(popover()?.querySelector('[aria-busy="true"]')).toBeNull()
    expect(words('li')).toHaveLength(3)
  })

  it('says why it could not be read, and reads it again', async () => {
    const api = await openList(networkDown)
    expect(alertText()).toBe(tr.error_network_error)
    expect(link(tr.menu_all_projects)).toBeDefined()
    api.routes.set(HOME, list(own))
    await click(button(tr.retry))
    expect(words('li')).toHaveLength(3)
  })

  it.each(['the mouse', 'the keyboard'])(
    'stays open, with the focus on its button, when it is read again with %s',
    async (way) => {
      const api = await openList(networkDown)
      const held = gate()
      api.routes.set(HOME, held.handler)
      const retry = button(tr.retry)
      retry.focus()
      // The keyboard presses it with a click alone; the button is gone before that has ended.
      if (way === 'the mouse') {
        act(() => {
          retry.dispatchEvent(new Event('pointerdown', { bubbles: true }))
        })
      }
      await click(retry)
      expect(popover()?.querySelector('[aria-busy="true"]')).not.toBeNull()
      expect(document.activeElement).toBe(opener())
      await held.release(list(own))
      expect(words('li')).toHaveLength(3)
      expect(document.activeElement).toBe(opener())
    },
  )

  it('shows nothing of an account whose projects are closed', async () => {
    await openList(list(own, { ...shared, status: 'suspended' }))
    expect(words('.popover-group')).toEqual(['Örnek Yapı'])
  })
})

describe('the search', () => {
  const many = (count: number): AccountFixture =>
    account({
      projects: Array.from({ length: count }, (_, n) =>
        projectSummary({ id: idOf(n), name: `Çizim ${String(n + 1)}`, code: null }),
      ),
    })
  const field = (): HTMLInputElement | null =>
    getContainer().querySelector('.popover input[type="search"]')

  it('comes with more than ten projects', async () => {
    await openList(list(many(10)))
    expect(field()).toBeNull()
  })

  it('finds a project by its name or company account, and says how many', async () => {
    await openList(list(many(11), shared))
    const box = field()
    if (box === null) throw new Error('no search')
    expect(box.getAttribute('aria-label')).toBe(tr.selection_search_label)
    type(box, 'cizim 11')
    expect(words('li')).toEqual(['Çizim 11'])
    expect(words('[role="status"]')).toEqual(['Bulunan proje: 1'])
    type(box, 'endüstri')
    expect(words('li')).toEqual(['Numune Sahası Deneme Endüstri'])
    type(box, 'yok böyle')
    expect(words('li')).toEqual([])
    expect(words('[role="status"]')).toEqual([tr.selection_search_nothing])
    expect(link(tr.menu_all_projects)).toBeDefined()
  })
})

describe('going to another project', () => {
  it('opens it anew, with a menu of its own', async () => {
    const other = {
      ...installedAnswer({}, { id: PROJECT_2, name: 'Numune Sahası' }),
      menu: { disciplines: [], modules: [] },
    }
    const api = await openShell(installedAnswer(), {
      routes: { [HOME]: list(own, shared), [`GET /api/projects/${PROJECT_2}`]: ok(other) },
    })
    expect(menuLines()).toContain('Kiremitler')
    await click(opener())
    const target = link('Numune Sahası Deneme Endüstri')
    if (target === undefined) throw new Error('no such project')
    await click(target)

    expect(window.location.pathname).toBe(`${projectPath(PROJECT_2)}/settings`)
    expect(popover()).toBeNull()
    expect(menuLines()[0]).toBe(tr.menu_empty)
    expect(document.activeElement?.textContent).toBe(tr.settings_heading)
    expect(api.calledWith(PROJECT)).toHaveLength(1)
  })

  it('or to all of them', async () => {
    await openList(list(own))
    const all = link(tr.menu_all_projects)
    if (all === undefined) throw new Error('no way out')
    await click(all)
    expect(window.location.pathname).toBe('/')
    expect(heading()).toBe(tr.projects_heading)
  })

  it('stays where it is for the project that is open', async () => {
    await openShell(installedAnswer(), {
      path: `${projectPath(PROJECT_1)}/settings`,
      routes: { [HOME]: list(own) },
    })
    await click(opener())
    const same = link(here.name)
    if (same === undefined) throw new Error('not in the list')
    await click(same)
    expect(popover()).toBeNull()
    expect(window.location.pathname).toBe(`${projectPath(PROJECT_1)}/settings`)
  })
})

describe('closing it', () => {
  const press = (key: string, target: Element = document.body): void => {
    act(() => {
      target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
    })
  }

  it('gives the focus back to the button on Escape', async () => {
    await openList(list(own))
    const row = link(here.name)
    row?.focus()
    press('Escape', row)
    expect(popover()).toBeNull()
    expect(document.activeElement).toBe(opener())
    expect(opener().getAttribute('aria-expanded')).toBe('false')
  })

  it('happens when the keyboard leaves it, and not on the way through it', async () => {
    await openList(list(own))
    act(() => {
      link(here.name)?.focus()
    })
    act(() => {
      link(tr.menu_all_projects)?.focus()
    })
    expect(popover()).not.toBeNull()
    const outside = link(tr.settings_heading)
    act(() => {
      outside?.focus()
    })
    expect(popover()).toBeNull()
    expect(document.activeElement).toBe(outside)
  })

  // Were it closed when the press begins, the list on a phone would move what is under the finger.
  it('happens at the end of a press outside, and not on one inside', async () => {
    await openList(list(own))
    const send = (target: Element | null | undefined, ...types: readonly string[]): void => {
      for (const type of types) {
        act(() => {
          target?.dispatchEvent(new Event(type, { bubbles: true }))
        })
      }
    }
    send(popover(), 'pointerdown', 'click')
    expect(popover()).not.toBeNull()

    const outside = link(tr.settings_heading)
    act(() => {
      link(here.name)?.focus()
    })
    send(outside, 'pointerdown')
    act(() => {
      outside?.focus()
    })
    expect(popover()).not.toBeNull()
    send(getContainer().querySelector('main'), 'click')
    expect(popover()).toBeNull()
  })

  it('leaves it open for a link that opens in another tab', async () => {
    await openList(list(own))
    const row = link(here.name)
    act(() => {
      // jsdom would follow it; the page must not.
      window.addEventListener(
        'click',
        (event) => {
          event.preventDefault()
        },
        { once: true },
      )
      row?.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }),
      )
    })
    expect(popover()).not.toBeNull()
  })
})

import { describe, expect, it } from 'vitest'
import { messages } from '../messages.ts'
import { projectPath } from '../routing/routing.ts'
import {
  PROJECT_1,
  installedAnswer,
  memberAccess,
  menuModule,
  pendingAnswer,
  permissions,
} from '../test/fixtures.ts'
import {
  alertText,
  button,
  click,
  gate,
  goBack,
  heading,
  link,
  networkDown,
  ok,
  setupDom,
  user,
} from '../test/harness.tsx'
import {
  at,
  currentInMenu,
  go,
  menuLines,
  menuLink,
  openShell,
  SETTINGS,
  TWO_LINES,
  withMenu,
} from './test-support.ts'

// The menu of a project (decision 0017, section 5), from made-up answers: the program knows none of
// these names.

const tr = messages.tr
const en = messages.en
const getContainer = setupDom()
// Whoever reads records has the list of what was done with many of them.
const DONE = tr.operations_heading
const PAGES = [DONE, tr.project_people_heading, tr.roles_heading, tr.settings_heading]
const switcher = (): HTMLButtonElement => button('İş kolu: Kule')
const focusedText = (): string => document.activeElement?.textContent.trim() ?? ''
const popover = (): Element | null => getContainer().querySelector('.frame .popover')

describe('the menu', () => {
  it('has the modules of the line of work, the shared ones, then the pages of the program', async () => {
    await openShell(withMenu(TWO_LINES))
    expect(menuLines()).toEqual([
      ...['Katlar', 'Asansörler', tr.menu_shared, 'Ekipler', 'Ayarlanan aletler'],
      ...PAGES,
    ])
    const menu = getContainer().querySelector('.frame nav')
    expect(menu?.getAttribute('aria-label')).toBe(tr.main_menu_label)
    const shared = menuLink('Ekipler').closest('ul')
    const headingId = shared?.getAttribute('aria-labelledby') ?? ''
    expect(document.getElementById(headingId)?.textContent).toBe('Ortak')
  })

  it('speaks the language of the person', async () => {
    await openShell(withMenu(TWO_LINES), { locale: 'en' })
    expect(menuLines().slice(0, 3)).toEqual(['Katlar (en)', 'Asansörler (en)', en.menu_shared])
    expect(button('Discipline: Kule (en)')).toBeTruthy()
  })

  it('draws a sign beside the pages of the program, none beside a module', async () => {
    await openShell(withMenu(TWO_LINES))
    for (const name of PAGES) expect(menuLink(name).querySelector('svg'), name).not.toBeNull()
    expect(menuLink('Katlar').querySelector('svg')).toBeNull()
  })

  it('opens a module at an address of its own, also one called like a page of the program', async () => {
    await openShell(withMenu(TWO_LINES))
    for (const [name, path] of [
      ['Ekipler', at('m/people')],
      ['Ayarlanan aletler', at('m/settings')],
      [tr.settings_heading, SETTINGS],
    ] as const) {
      await click(menuLink(name))
      expect(window.location.pathname, name).toBe(path)
      expect(heading(), name).toBe(name)
      expect(focusedText(), name).toBe(name)
      expect(document.title, name).toBe(`${name} – Qualitek`)
      expect(currentInMenu(), name).toEqual([name])
    }
  })

  it('asks the server for nothing on the way from module to module', async () => {
    const api = await openShell(withMenu(TWO_LINES))
    const before = api.calls.length
    for (const name of ['Katlar', 'Asansörler', 'Ekipler']) await click(menuLink(name))
    expect(api.calls).toHaveLength(before)
  })

  it.each([
    ['edit', 'manager', PAGES],
    ['view', null, [DONE, tr.roles_heading, tr.settings_heading]],
    ['none', 'manager', [DONE, tr.project_people_heading, tr.settings_heading]],
    ['none', null, [DONE, tr.settings_heading]],
  ])(
    'offers the pages the answer opens: roles %s, people %s',
    async (definition, peopleLevel, pages) => {
      const access = { ...memberAccess, peopleLevel, permissions: { ...permissions, definition } }
      await openShell(ok({ ...withMenu(TWO_LINES), access }))
      expect(menuLines().slice(5)).toEqual(pages)
    },
  )

  it('has a long name in full behind the cut one', async () => {
    const long = 'Uzun Ad '.repeat(15).trim()
    await openShell(withMenu({ disciplines: [], modules: [menuModule('long', long, null)] }))
    expect(menuLink(long).title).toBe(long)
  })
})

describe('without anything to open', () => {
  it('says so in place of the modules, and first on the page the person lands on', async () => {
    await openShell(ok({ ...withMenu({ disciplines: [], modules: [] }), access: memberAccess }), {
      path: projectPath(PROJECT_1),
    })
    expect(menuLines()).toEqual([tr.menu_empty, tr.settings_heading])
    expect(window.location.pathname).toBe(SETTINGS)
    expect(getContainer().querySelector('main .people-blocked')?.textContent).toBe(tr.menu_empty)
    expect(getContainer().textContent).not.toContain(tr.menu_discipline)
  })

  it('says that the modules come with the packages while there are none', async () => {
    const answer = { ...pendingAnswer(), access: { ...memberAccess, permissions: undefined } }
    await openShell(ok(answer))
    expect(menuLines()).toEqual([
      'Projenin bölümleri, hazır paket kurulunca gelir.',
      tr.settings_heading,
    ])
  })
})

describe('the line of work', () => {
  it('has no row where the project has only shared modules', async () => {
    const shared = TWO_LINES.modules.filter(({ discipline }) => discipline === null)
    await openShell(withMenu({ disciplines: [], modules: shared }))
    expect(getContainer().textContent).not.toContain(tr.menu_discipline)
    expect(menuLines().slice(0, 3)).toEqual([tr.menu_shared, 'Ekipler', 'Ayarlanan aletler'])
  })

  it('is only named when there is one, and nothing to press', async () => {
    await openShell(installedAnswer())
    const row = getContainer().querySelector('.frame .pick-only')
    expect(row?.textContent).toBe('İş kolu Çatı')
    expect(row?.closest('button, a')).toBeNull()
    expect(getContainer().querySelectorAll('.frame [aria-expanded]')).toHaveLength(1)
  })

  it('has no heading for shared modules where none is open', async () => {
    const own = TWO_LINES.modules.filter(({ discipline }) => discipline !== null)
    await openShell(withMenu({ ...TWO_LINES, modules: own }))
    expect(menuLines()).not.toContain(tr.menu_shared)
  })

  it('is chosen from a list, which opens its first module; the back button undoes that', async () => {
    await openShell(withMenu(TWO_LINES), { path: at('m/lifts') })
    await click(switcher())
    expect([...(popover()?.querySelectorAll('a') ?? [])].map((a) => a.textContent)).toEqual([
      'Kule',
      'Köprü',
    ])
    expect(popover()?.querySelector('[aria-current]')?.textContent).toBe('Kule')
    const bridge = link('Köprü')
    if (bridge === undefined) throw new Error('no second line of work')
    await click(bridge)

    expect(popover()).toBeNull()
    expect(window.location.pathname).toBe(at('m/piers'))
    expect(focusedText()).toBe('Ayaklar')
    expect(menuLines().slice(0, 4)).toEqual([
      'Ayaklar',
      tr.menu_shared,
      'Ekipler',
      'Ayarlanan aletler',
    ])

    await goBack()
    expect(window.location.pathname).toBe(at('m/lifts'))
    expect(button('İş kolu: Kule')).toBeTruthy()
    expect(menuLines().slice(0, 2)).toEqual(['Katlar', 'Asansörler'])
  })

  it('stays the last one on shared modules and pages, and is the first after a reload', async () => {
    await openShell(withMenu(TWO_LINES), { path: at('m/piers') })
    for (const name of ['Ekipler', tr.settings_heading, 'Ayarlanan aletler']) {
      await click(menuLink(name))
      expect(button('İş kolu: Köprü'), name).toBeTruthy()
      expect(menuLines()[0], name).toBe('Ayaklar')
    }
    await openShell(withMenu(TWO_LINES), { path: at('m/floors') })
    expect(switcher()).toBeTruthy()
  })
})

describe('after a reload on a shared module', () => {
  it('the menu shows the first line of work', async () => {
    await openShell(withMenu(TWO_LINES), { path: at('m/people') })
    expect(switcher()).toBeTruthy()
    expect(currentInMenu()).toEqual(['Ekipler'])
  })
})

describe('an archived project', () => {
  it.each([SETTINGS, at('m/tiles')])(
    'says so over the page at %s, with the same menu',
    async (path) => {
      await openShell(installedAnswer({}, { status: 'archived' }), { path })
      const strip = getContainer().querySelector('main .archived-strip')
      expect(strip?.textContent).toBe(tr.menu_project_archived)
      const title = getContainer().querySelector('h1')
      if (title === null) throw new Error('no heading')
      expect(strip?.compareDocumentPosition(title)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
      expect(menuLines()).toContain('Kiremitler')
    },
  )

  it('has no such line while it is in use', async () => {
    await openShell(installedAnswer())
    expect(getContainer().querySelector('.archived-strip')).toBeNull()
  })
})

describe('the person', () => {
  it('stands last, with the email behind the name and sign-out by its name', async () => {
    await openShell(installedAnswer())
    const group = getContainer().querySelector('.frame [role="group"]')
    expect(group?.getAttribute('aria-label')).toBe(tr.account_label)
    expect(group?.querySelector('.account-name')?.textContent).toBe(user.displayName)
    expect(group?.querySelector('.account-name')?.getAttribute('title')).toBe(
      `${user.displayName}, ${user.email}`,
    )
    const out = button(tr.sign_out)
    expect(group?.contains(out)).toBe(true)
    expect([out.title, out.textContent]).toEqual([tr.sign_out, ''])
    for (const drawing of ['.brand-mark', '.avatar', '.account svg']) {
      const hidden = getContainer().querySelector(`.frame ${drawing}`)?.getAttribute('aria-hidden')
      expect(hidden, drawing).toBe('true')
    }
  })

  it('signs out once, and reads what went wrong first on the page, which does not follow', async () => {
    const held = gate()
    const api = await openShell(installedAnswer(), {
      routes: { 'POST /api/auth/logout': held.handler },
    })
    await click(button(tr.sign_out))
    expect(button(tr.sign_out_pending).disabled).toBe(true)
    await click(button(tr.sign_out_pending))
    expect(api.calledWith('POST /api/auth/logout')).toHaveLength(1)

    await held.release(networkDown)
    expect(button(tr.sign_out).disabled).toBe(false)
    // First in the page: shell.css keeps exactly this one in view on a scrolled page.
    expect(getContainer().querySelector('main > .alert:first-child')?.textContent).toBe(
      tr.error_network_error,
    )
    await go(at('m/tiles'))
    expect(alertText()).toBe('')
  })
})

describe('the shell', () => {
  it('stands outside the page: the row for a phone, the menu, then <main>', async () => {
    await openShell(installedAnswer())
    const parts = [...(getContainer().querySelector('.app-shell')?.children ?? [])]
    expect(parts.map((one) => one.className)).toEqual(['bar', 'frame', 'content'])
    expect(parts[2]?.querySelector('nav[aria-label="Ana menü"], .account')).toBeNull()
  })

  it('leads to "Projelerim" from the product name without loading the page', async () => {
    await openShell(installedAnswer())
    const brand = link(tr.app_title)
    if (brand === undefined) throw new Error('no product name')
    await click(brand)
    expect(window.location.pathname).toBe('/')
    expect(focusedText()).toBe(tr.welcome_heading)
  })
})

it('names a missing English label by the one there is', async () => {
  const only = { ...menuModule('solo', 'Tek', null), label: { tr: 'Tek' } }
  await openShell(withMenu({ disciplines: [], modules: [only] }), { locale: 'en' })
  expect(menuLink('Tek')).toBeTruthy()
})

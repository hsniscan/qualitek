import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { format, messages } from '../messages.ts'
import { menuModule, named } from '../test/fixtures.ts'
import { alertText, click, goBack, heading, link, ok, setupDom } from '../test/harness.tsx'
import {
  at,
  comeBackToTheTab,
  currentInMenu,
  go,
  menuLines,
  openShell,
  PROJECT,
  TWO_LINES,
  withMenu,
} from '../shell/test-support.ts'

// The page of a module and its tabs (decision 0017, sections 2 and 7), from made-up answers.

const tr = messages.tr
const en = messages.en
const getContainer = setupDom()
const main = (): Element => {
  const found = getContainer().querySelector('main')
  if (found === null) throw new Error('no page')
  return found
}
const tabs = (): readonly HTMLAnchorElement[] => [
  ...getContainer().querySelectorAll<HTMLAnchorElement>('.tabs > ul .tab:not(.tab-out) a'),
]
const names = (): readonly string[] => tabs().map((one) => one.textContent)
const openTab = (): string | undefined =>
  tabs().find((one) => one.getAttribute('aria-current') === 'page')?.textContent
const tab = (name: string): HTMLAnchorElement => {
  const found = tabs().find((one) => one.textContent === name)
  if (found === undefined) throw new Error(`no tab "${name}"`)
  return found
}

describe('a screen that is not there yet', () => {
  it.each([
    ['a list', 'm/lifts', 'Asansörler'],
    ['a type the program does not know', 'm/piers', 'Ayak görünümü'],
  ])('is said to be on its way, and looks like nothing else: %s', async (_name, path, view) => {
    await openShell(withMenu(TWO_LINES), { path: at(path) })
    expect(main().textContent).toContain(tr.module_waiting_title)
    expect(main().textContent).toContain(
      `“${view}” projenizin kurulumunda var, ama programda ekranı henüz yok. Şimdilik burada kayıt görülemez ve girilemez.`,
    )
    expect(main().querySelector('table, [role="grid"], button, input, li')).toBeNull()
  })

  it('is said in the language of the person', async () => {
    await openShell(withMenu(TWO_LINES), { path: at('m/lifts'), locale: 'en' })
    expect(heading()).toBe('Asansörler (en)')
    expect(main().textContent).toContain(
      format('en', 'module_waiting_text', { name: 'Asansörler (en)' }),
    )
    expect(main().textContent).toContain(en.module_waiting_title)
  })
})

describe('what the section is for', () => {
  const ABOUT = {
    tr: 'Binadaki asansörlerin listesi. Her satırda bir asansör vardır.',
    en: 'The list of the lifts in the building. Each row is one lift.',
  }
  const lifts = {
    ...TWO_LINES,
    modules: [
      menuModule('lifts', 'Asansörler', 'tower', [
        { id: 'lift_list', type: 'queue', label: named('Asansör listesi'), description: ABOUT },
        { id: 'lift_log', type: 'queue', label: named('Asansör kaydı') },
      ]),
    ],
  }

  it('is read first, and the word that the screen is on its way stays as it was', async () => {
    await openShell(withMenu(lifts), { path: at('m/lifts') })
    const paragraphs = [...main().querySelectorAll('p')].map((one) => one.textContent)
    expect(paragraphs).toEqual([
      ABOUT.tr,
      format('tr', 'module_waiting_text', { name: 'Asansör listesi' }),
    ])
    expect(main().textContent).toContain(tr.module_waiting_title)
    // open, with nothing to press for it
    expect(main().querySelector('button, details, [hidden]')).toBeNull()
  })

  it('is told in the language of the person', async () => {
    await openShell(withMenu(lifts), { path: at('m/lifts'), locale: 'en' })
    expect(main().textContent).toContain(ABOUT.en)
    expect(main().textContent).not.toContain(ABOUT.tr)
  })

  it('belongs to its tab: one that does not say it has only the word it had', async () => {
    await openShell(withMenu(lifts), { path: at('m/lifts/lift_log') })
    expect([...main().querySelectorAll('p')].map((one) => one.textContent)).toEqual([
      format('tr', 'module_waiting_text', { name: 'Asansör kaydı' }),
    ])
  })
})

describe('the tabs', () => {
  it('are the views of the module by name, the first one open', async () => {
    await openShell(withMenu(TWO_LINES), { path: at('m/floors') })
    expect(heading()).toBe('Katlar')
    expect(names()).toEqual(['Kat listesi', 'Kat planı'])
    expect(openTab()).toBe('Kat listesi')
    expect(getContainer().querySelector('.tabs')?.getAttribute('aria-label')).toBe(
      '“Katlar” sekmeleri',
    )
    // The open one leads to where one is: pressing it leaves no step behind.
    expect(tab('Kat listesi').getAttribute('href')).toBe(at('m/floors'))
  })

  it('are left out where there is one view: it would repeat the heading', async () => {
    await openShell(withMenu(TWO_LINES), { path: at('m/lifts') })
    expect(getContainer().querySelector('.tabs')).toBeNull()
  })

  it('have an address each; the focus stays on the one that was pressed', async () => {
    const api = await openShell(withMenu(TWO_LINES), { path: at('m/floors') })
    const before = api.calls.length
    const title = getContainer().querySelector('h1')
    const plan = tab('Kat planı')
    plan.focus()
    await click(plan)

    expect(window.location.pathname).toBe(at('m/floors/floor_plan'))
    expect(openTab()).toBe('Kat planı')
    expect(main().textContent).toContain('“Kat planı” projenizin')
    expect(document.activeElement).toBe(tab('Kat planı'))
    // The same page: only the view has changed.
    expect(getContainer().querySelector('h1')).toBe(title)
    expect(currentInMenu()).toEqual(['Katlar'])
    expect(api.calls).toHaveLength(before)

    await goBack()
    expect(window.location.pathname).toBe(at('m/floors'))
    expect(openTab()).toBe('Kat listesi')
  })
})

describe('what is not there, or closed to the person', () => {
  it.each(['m/nowhere', 'm/floors/nowhere', 'm/nowhere/floor_list', 'm/toString'])(
    'gets one answer, with the menu in its place: /%s',
    async (path) => {
      await openShell(withMenu(TWO_LINES), { path: at(path) })
      expect(window.location.pathname).toBe(at(path))
      expect(heading()).toBe(tr.module_label)
      expect(document.title).toBe(`${tr.module_label} – Qualitek`)
      expect(alertText()).toBe(tr.module_not_found)
      expect(menuLines()).toContain('Katlar')
      expect(main().textContent).not.toContain('Katlar')
      expect(currentInMenu().filter((name) => name !== 'Katlar')).toEqual([])
    },
  )
})

describe('tabs that do not fit', () => {
  const views = ['Bir', 'İki', 'Üç', 'Dört'].map((name, n) => ({
    id: `v${String(n + 1)}`,
    type: 'queue',
    label: named(name),
  }))
  const module = menuModule('wide', 'Geniş', null, views)
  let measure: (() => void) | null = null

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    measure = null
  })

  /** jsdom has no layout: every tab is 100 wide, the row as wide as said. */
  async function openIn(width: number, path = 'm/wide'): Promise<void> {
    class Observer {
      readonly tell: () => void
      constructor(callback: () => void) {
        this.tell = callback
      }
      observe(): void {
        measure = this.tell
      }
      disconnect(): void {
        measure = null
      }
    }
    vi.stubGlobal('ResizeObserver', Observer)
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(100)
    vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockReturnValue(100)
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(width)
    await openShell(withMenu({ disciplines: [], modules: [module] }), { path: at(path) })
    act(() => {
      measure?.()
    })
  }
  const more = (): HTMLButtonElement | null =>
    getContainer().querySelector<HTMLButtonElement>('.tabs-more-button')

  it('stand behind "Diğer"; one that is chosen there moves into the row and takes the focus', async () => {
    await openIn(300)
    expect(names()).toEqual(['Bir', 'İki'])
    const button = more()
    if (button === null) throw new Error('no "Diğer"')
    expect(button.textContent).toBe('Diğer')
    await click(button)
    const rest = [...getContainer().querySelectorAll<HTMLAnchorElement>('.tabs-more .popover a')]
    expect(rest.map((one) => one.textContent)).toEqual(['Üç', 'Dört'])
    const last = rest.at(-1)
    if (last === undefined) throw new Error('nothing behind it')
    await click(last)

    expect(window.location.pathname).toBe(at('m/wide/v4'))
    expect(names()).toEqual(['Bir', 'Dört'])
    expect(openTab()).toBe('Dört')
    expect(document.activeElement).toBe(tab('Dört'))
    expect(getContainer().querySelector('.tabs-more .popover')).toBeNull()
  })

  it('shows the open one in the row also when the page opens with it', async () => {
    await openIn(300, 'm/wide/v3')
    expect(names()).toEqual(['Bir', 'Üç'])
    expect(openTab()).toBe('Üç')
  })

  it('has no "Diğer" where all of them fit', async () => {
    await openIn(400)
    expect(names()).toHaveLength(4)
    expect(more()).toBeNull()
  })
})

it('stays on the module when its answer comes again, and says so when it is gone', async () => {
  const api = await openShell(withMenu(TWO_LINES), { path: at('m/floors') })
  expect(link('Katlar')).toBeDefined()
  const fewer = withMenu({ ...TWO_LINES, modules: TWO_LINES.modules.slice(1) })
  await comeBackToTheTab()
  expect(heading()).toBe('Katlar')
  api.routes.set(PROJECT, ok(fewer))
  await comeBackToTheTab()
  expect(alertText()).toBe(tr.module_not_found)
  expect(menuLines()).not.toContain('Katlar')
  await go(at('m/lifts'))
  expect(heading()).toBe('Asansörler')
})

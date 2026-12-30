import { act } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { named } from '../test/fixtures.ts'
import { click } from '../test/harness.tsx'
import { box, CHECKS, HEAT, MOTOR, nth, PAPERS, POWER, TABS } from './test-card-design.ts'
import {
  alerts,
  boxes,
  buttonIn,
  choose,
  escape,
  has,
  item,
  later,
  openPanel,
  openSite,
  pageTitle,
  panel,
  press,
  words,
  type Site,
} from './test-card-pages.tsx'

// A box put elsewhere where it stands (decision 0032, 7c, Parça D): dragged by its grip, with the keys, with the two
// buttons under it. As a part of the site: D12.

vi.setConfig({ testTimeout: 30_000 })

const GRIP = (name: string): string => `${name} başlığını taşı`
const TAB_GRIP = (name: string): string => `${name} sekmesini taşı`
const NOT_PUT = (name: string, tab: string): string =>
  `“${name}” ${tab} sekmesine konmadı: orada bu adda bir başlık var. Önce birinin adını değiştirin.`
const MAKING = nth('box', 2)
const foot = (): string => words(panel()?.querySelector('.filter-panel-foot') ?? null)
const opened = async (given: Partial<Site['now']> = {}): Promise<Site> => {
  const site = await openSite({ design: TABS, ...given })
  await openPanel()
  return site
}
const isShut = (name: string): boolean => buttonIn(name).getAttribute('aria-disabled') === 'true'
/** What stands in each tab, by the names on the page. */
const tabs = (): readonly string[] =>
  [...(panel()?.querySelectorAll('.card-tab') ?? [])].map((tab) =>
    [...tab.querySelectorAll('h3, h4')]
      .map((one) => words(one).replace(' sekmesi', ':'))
      .join(' ')
      .replaceAll('Alan ', ''),
  )
const AS_IT_WAS = [
  ...['Genel: Yeri Yapım doors Öteki bilgiler Ek alanlar', 'Kontrol: checks'],
  ...['Motor: Güç Isı', 'Belge: Rapor'],
]
/** What was asked for: the boxes of a tab by their ids. */
const requested = async ({ asked }: Site): Promise<ReadonlyMap<string | null, unknown>> => {
  await press('Devam')
  return new Map(
    asked()
      .at(-1)
      ?.tabs.map((tab) => [tab.id, tab.boxes.map(({ id }) => id)]),
  )
}

/** Where everything is, as nothing is laid out here: each tab a heading of 40 and boxes of 100, 20 between two of them. */
const HEAD = 40
const BOX = 100
const heightOf = (tab: Element): number =>
  HEAD + tab.querySelectorAll(':scope > .card-box').length * BOX
const topOf = (one: Element): number | null => {
  const scroller = panel()?.querySelector('.filter-panel-body')
  let y = 100 - (scroller?.scrollTop ?? 0)
  for (const tab of panel()?.querySelectorAll('.card-tab') ?? []) {
    if (tab === one) return y
    y += HEAD
    for (const each of tab.querySelectorAll(':scope > .card-box')) {
      if (each === one) return y
      y += BOX
    }
    y += 20
  }
  return null
}
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    if (this.classList.contains('filter-panel-body')) return new DOMRect(0, 0, 400, 2000)
    const alone = this.closest('.card-tab-box')
    if (alone !== null && this.classList.contains('card-box') && this !== alone) {
      const all = [...alone.querySelectorAll(':scope > [data-row]')]
      return new DOMRect(0, 200 + all.indexOf(this) * BOX, 400, BOX)
    }
    const top = topOf(this)
    if (top === null) return new DOMRect()
    return new DOMRect(0, top, 400, this.classList.contains('card-box') ? BOX : heightOf(this))
  })
})
const pointer = async (type: string, target: EventTarget, clientY: number): Promise<void> => {
  await act(async () => {
    const what = { clientY, bubbles: true, cancelable: true, button: 0, pointerId: 1 }
    target.dispatchEvent(new PointerEvent(type, what))
    await Promise.resolve()
  })
}
const middle = (key: string): number =>
  (topOf(panel()?.querySelector(`[data-box="${key}"], [data-list="${key}"]`) ?? document.body) ??
    0) +
  BOX / 2
/** Takes hold of a box; it stays where it is until `pointermove`. */
const hold = async (name: string, key: string): Promise<void> => {
  await pointer('pointerdown', buttonIn(GRIP(name)), middle(key))
}
const line = (): string =>
  [...(panel()?.querySelectorAll('.is-line-before, .is-line-after') ?? [])]
    .map((one) => {
      const name = words(one.querySelector(one.matches('.card-box') ? 'h4' : 'h3'))
      return `${one.classList.contains('is-line-before') ? 'before' : 'after'} ${name}`
    })
    .join()
const key = async (what: 'ArrowUp' | 'ArrowDown'): Promise<void> => {
  await act(async () => {
    const init = { key: what, bubbles: true, cancelable: true }
    document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', init))
    await Promise.resolve()
  })
}

describe('dragging a box by its grip', () => {
  it('shows where it goes, in every tab, and puts it there once it is let go of', async () => {
    const site = await opened()
    expect(tabs()).toEqual(AS_IT_WAS)
    await hold('Yapım', MAKING)
    expect(line()).toBe('')
    const seen: string[] = []
    for (const at of [nth('box', 1), nth('box', 3), CHECKS, POWER, HEAT, nth('box', 7)]) {
      await pointer('pointermove', document, middle(at) + 1)
      seen.push(line())
    }
    // In its own tab, over and under the others; over the only one of a tab from its heading on; under the last one.
    expect(seen).toEqual([
      ...['', 'before Öteki bilgiler', 'before Alan checks'],
      ...['before Isı', 'after Isı', 'after Rapor'],
    ])
    // Nothing is another one yet.
    expect(tabs()).toEqual(AS_IT_WAS)
    await pointer('pointermove', document, middle(HEAT) - 1)
    await pointer('pointerup', document, middle(HEAT) - 1)
    expect(line()).toBe('')
    expect(panel()?.querySelectorAll('.is-dragged, .is-dragging')).toHaveLength(0)
    expect(tabs()).toEqual([
      ...['Genel: Yeri doors Öteki bilgiler Ek alanlar', 'Kontrol: checks'],
      ...['Motor: Güç Yapım Isı', 'Belge: Rapor'],
    ])
    expect(foot()).toContain('Yapım, Motor sekmesinde 2 / 3.')
    expect(document.activeElement).toBe(buttonIn(GRIP('Yapım')))
    const asked = await requested(site)
    expect(asked.get(MOTOR)).toEqual([POWER, MAKING, HEAT])
    expect(asked.get('general')).not.toContain(MAKING)
  })
  it('is the same from the page of the box, with "Hangi sekmede" and "Sırası" (D12)', async () => {
    const site = await opened()
    await hold('Yapım', MAKING)
    await pointer('pointerup', document, middle(HEAT) - 1)
    await press('Devam')
    await press('Geri dön')
    await press('Düzenle: Yapım')
    const chosen = [...(panel()?.querySelectorAll('select') ?? [])].map(
      (one) => one.selectedOptions[0]?.text,
    )
    expect(chosen).toEqual(['Motor', 'Güç başlığının altında'])
    await press('Tamam')
    await press('Devam')
    const [dragged, again] = site.asked().map((one) => JSON.stringify([one.tabs, one.hidden]))
    expect(again).toBe(dragged)
  })
  it('shows the place under a pointer that is still while the wheel moves the page', async () => {
    await opened()
    await hold('Yapım', MAKING)
    const at = middle(nth('box', 1)) + 1
    await pointer('pointermove', document, at)
    expect(line()).toBe('')
    const scroller = panel()?.querySelector('.filter-panel-body')
    if (scroller == null) throw new Error('no page')
    act(() => {
      scroller.scrollTop = middle(HEAT) - 1 - at
      scroller.dispatchEvent(new Event('scroll'))
    })
    expect(line()).toBe('before Isı')
    await pointer('pointerup', document, at)
    expect(tabs()[2]).toBe('Motor: Güç Yapım Isı')
  })
  it('keeps "Öteki bilgiler" and "Ek alanlar" in the first tab: no line comes in another', async () => {
    await opened()
    await hold('Öteki bilgiler', 'rest')
    await pointer('pointermove', document, middle(HEAT))
    expect(line()).toBe('after Ek alanlar')
    await pointer('pointerup', document, middle(HEAT))
    expect(tabs()[0]).toBe('Genel: Yeri Yapım doors Ek alanlar Öteki bilgiler')
    expect(tabs().slice(1)).toEqual(AS_IT_WAS.slice(1))
  })
  it('puts it into a tab with nothing in it, under the name of that', async () => {
    await opened()
    await hold('Rapor', nth('box', 7))
    await pointer('pointerup', document, middle(CHECKS) - 40)
    expect(tabs().slice(1)).toEqual(['Kontrol: Rapor checks', 'Motor: Güç Isı', 'Belge:'])
    await hold('Rapor', nth('box', 7))
    await pointer('pointermove', document, middle(PAPERS))
    expect(line()).toBe('after Belge sekmesi')
    await pointer('pointerup', document, middle(PAPERS))
    expect(tabs()).toEqual(AS_IT_WAS)
    await press('Devam')
    expect(alerts()).toContain('değişen bir şey yok')
  })
  it('leaves it where it is beside one of its name, and says so there', async () => {
    const [general, checks, ...others] = TABS.tabs
    if (general === undefined || checks === undefined) throw new Error('no tabs')
    const met = { ...checks, boxes: [...checks.boxes, box(nth('box', 8), 'Yapım', ['tested'])] }
    await opened({ design: { ...TABS, tabs: [general, met, ...others] } })
    const before = tabs()
    await hold('Yapım', MAKING)
    await pointer('pointerup', document, middle(CHECKS))
    expect(tabs()).toEqual(before)
    expect(alerts()).toBe(NOT_PUT('Yapım', 'Kontrol'))
    expect(foot()).not.toContain('sekmesinde 1 /')
    // Another tab takes it, and nothing is said of the other one any more.
    await hold('Yapım', MAKING)
    await pointer('pointerup', document, middle(PAPERS))
    expect(tabs().at(-1)).toBe('Belge: Yapım Rapor')
    expect(alerts()).toBe('')
  })
  it('Escape lets go of it and closes nothing; so does a touch that becomes something else', async () => {
    await opened()
    await hold('Yapım', MAKING)
    await pointer('pointermove', document, middle(HEAT))
    const escaped = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    act(() => {
      buttonIn('Devam').dispatchEvent(escaped)
    })
    expect(escaped.defaultPrevented).toBe(true)
    await pointer('pointerup', document, middle(HEAT))
    expect(tabs()).toEqual(AS_IT_WAS)
    await hold('Yapım', MAKING)
    await pointer('pointermove', document, middle(HEAT))
    await pointer('pointercancel', document, middle(HEAT))
    expect(tabs()).toEqual(AS_IT_WAS)
    expect(pageTitle()).toBe('Kartı düzenle')
    escape()
    expect(panel()).toBeNull()
  })
  it('is dragged by the grip alone, and the end of a drag is no press on it', async () => {
    await opened()
    await pointer('pointerdown', panel()?.querySelector('h4') ?? document, middle(MAKING))
    await pointer('pointermove', document, middle(HEAT))
    expect(panel()?.querySelectorAll('.is-dragged')).toHaveLength(0)
    await pointer('pointerup', document, middle(HEAT))
    const grip = buttonIn(GRIP('Yapım'))
    await hold('Yapım', MAKING)
    const press = async (clientY: number): Promise<void> => {
      await act(async () => {
        grip.dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true, clientY }))
        await Promise.resolve()
      })
    }
    await pointer('pointerup', document, middle(MAKING) + 30)
    await press(middle(MAKING) + 30)
    expect(has('Bir yukarı')).toBe(false)
    await press(middle(MAKING) + 2)
    expect(has('Bir yukarı')).toBe(true)
  })
})

describe('the arrow keys on the grip', () => {
  it('move it one place, on into the next tab and back, and the focus stays on the grip', async () => {
    const site = await opened()
    buttonIn(GRIP('Rapor')).focus()
    const seen: string[] = []
    for (let i = 0; i < 6; i += 1) {
      await key('ArrowUp')
      seen.push(/Rapor, (.*?)\./u.exec(foot())?.[1] ?? '')
      expect(document.activeElement).toBe(buttonIn(GRIP('Rapor')))
    }
    expect(seen).toEqual([
      ...['Motor sekmesinde 3 / 3', 'Motor sekmesinde 2 / 3', 'Motor sekmesinde 1 / 3'],
      ...['Kontrol sekmesinde 2 / 2', 'Kontrol sekmesinde 1 / 2', 'Genel sekmesinde 6 / 6'],
    ])
    await key('ArrowDown')
    expect(foot()).toContain('Rapor, Kontrol sekmesinde 1 / 2.')
    // There is nothing over the first place of all.
    buttonIn(GRIP('Yeri')).focus()
    await key('ArrowUp')
    expect(tabs()[0]).toBe(AS_IT_WAS[0])
    expect((await requested(site)).get(CHECKS)).toEqual([nth('box', 7), nth('box', 4)])
  })
  it('keep the two that are always there in the first tab', async () => {
    await opened()
    buttonIn(GRIP('Ek alanlar')).focus()
    await key('ArrowDown')
    expect(tabs()).toEqual(AS_IT_WAS)
    await key('ArrowUp')
    expect(foot()).toContain('Ek alanlar, Genel sekmesinde 4 / 5.')
  })
  it('stop before a tab with one of its name, which is said', async () => {
    const [general, checks, ...others] = TABS.tabs
    if (general === undefined || checks === undefined) throw new Error('no tabs')
    const met = { ...checks, label: named('Kontrol'), boxes: [box(nth('box', 8), 'Güç', ['x'])] }
    await opened({ design: { ...TABS, tabs: [general, met, ...others] } })
    const before = tabs()
    const grip = buttonIn(GRIP('Güç'), panel()?.querySelector(`[data-list="${MOTOR}"]`) ?? null)
    grip.focus()
    await key('ArrowUp')
    expect(tabs()).toEqual(before)
    expect(alerts()).toBe(NOT_PUT('Güç', 'Kontrol'))
    expect(document.activeElement).toBe(grip)
  })
})

describe('the two buttons under a box', () => {
  it('come and go with a press on the grip, one box at a time, and lead into the next tab', async () => {
    await opened()
    expect(has('Bir yukarı')).toBe(false)
    const grip = buttonIn(GRIP('Isı'))
    expect(grip.getAttribute('aria-expanded')).toBe('false')
    await click(grip)
    expect(grip.getAttribute('aria-expanded')).toBe('true')
    buttonIn('Bir aşağı').focus()
    await click(buttonIn('Bir aşağı'))
    expect(tabs().slice(2)).toEqual(['Motor: Güç', 'Belge: Isı Rapor'])
    // The button is another one there, and they are still on it.
    expect(document.activeElement).toBe(buttonIn('Bir aşağı'))
    await click(buttonIn('Bir aşağı'))
    expect(isShut('Bir aşağı')).toBe(true)
    expect(isShut('Bir yukarı')).toBe(false)
    await click(buttonIn(GRIP('Güç')))
    expect(panel()?.querySelectorAll('.layout-steps')).toHaveLength(1)
    await click(buttonIn(GRIP('Güç')))
    expect(has('Bir yukarı')).toBe(false)
  })
  it('do nothing while it is asked where the fields go', async () => {
    await opened()
    await choose('power')
    await press('Taşı')
    await click(buttonIn(GRIP('Isı')))
    expect(has('Bir yukarı')).toBe(false)
    await click(item('Rapor'))
    expect(boxes().at(-2)).toBe('Rapor: report power')
  })
})

/** The middle of a tab. */
const inside = (key: string): number => {
  const tab = panel()?.querySelector(`.card-tab[data-list="${key}"]`) ?? document.body
  return (topOf(tab) ?? 0) + heightOf(tab) / 2
}
const holdTab = async (name: string, key: string): Promise<void> => {
  const tab = panel()?.querySelector(`.card-tab[data-list="${key}"]`) ?? document.body
  await pointer('pointerdown', buttonIn(TAB_GRIP(name)), (topOf(tab) ?? 0) + 5)
}
const order = (): string =>
  tabs()
    .map((tab) => tab.split(':')[0])
    .join(' ')

describe('a tab with all its boxes', () => {
  it('is dragged by its grip, never before the first one, and is where the line was', async () => {
    const site = await opened()
    // The first one has nothing to be held by.
    expect(has(TAB_GRIP('Genel'))).toBe(false)
    await holdTab('Belge', PAPERS)
    const seen: string[] = []
    for (const [at, by] of [
      ...([
        [PAPERS, 1],
        [MOTOR, 1],
        [MOTOR, -1],
        [CHECKS, 1],
        [CHECKS, -1],
      ] as const),
      ...([
        ['general', 1],
        ['general', -200],
        ['general', -900],
      ] as const),
    ]) {
      await pointer('pointermove', document, inside(at) + by)
      seen.push(line())
    }
    const FIRST = 'before Kontrol sekmesi'
    expect(seen).toEqual([
      ...['', '', 'before Motor sekmesi', 'before Motor sekmesi', FIRST, FIRST, FIRST, FIRST],
    ])
    expect([...(panel()?.querySelectorAll('.is-dragged') ?? [])].map((one) => one.tagName)).toEqual(
      ['SECTION'],
    )
    expect(tabs()).toEqual(AS_IT_WAS)
    await pointer('pointerup', document, inside('general'))
    expect(tabs()).toEqual([AS_IT_WAS[0], AS_IT_WAS[3], AS_IT_WAS[1], AS_IT_WAS[2]])
    expect(foot()).toContain('Belge sekmesi, 2 / 4.')
    expect(document.activeElement).toBe(buttonIn(TAB_GRIP('Belge')))
    expect(panel()?.querySelectorAll('.is-dragged, .is-dragging')).toHaveLength(0)
    expect([...(await requested(site)).keys()]).toEqual(['general', PAPERS, CHECKS, MOTOR])
  })
  it('is the same from its own page, with "Sekmenin sırası" (D12)', async () => {
    const site = await opened()
    await holdTab('Kontrol', CHECKS)
    await pointer('pointermove', document, inside(PAPERS) + 1)
    expect(line()).toBe('after Belge sekmesi')
    await pointer('pointerup', document, inside(PAPERS) + 1)
    expect(order()).toBe('Genel Motor Belge Kontrol')
    await press('Devam')
    await press('Geri dön')
    await press('Düzenle: Kontrol sekmesi')
    const place = panel()?.querySelector('select')
    expect(place?.selectedOptions[0]?.text).toBe('Belge sekmesinin yanında')
    await press('Tamam')
    await press('Devam')
    const [dragged, again] = site.asked().map((one) => JSON.stringify([one.tabs, one.hidden]))
    expect(again).toBe(dragged)
  })
  it('goes one place with an arrow key on the grip, and the focus stays there', async () => {
    await opened()
    const grip = buttonIn(TAB_GRIP('Motor'))
    grip.focus()
    const seen: string[] = []
    for (const what of ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowDown'] as const) {
      await key(what)
      seen.push(`${order()}, ${/Motor sekmesi, (.*?)\./u.exec(foot())?.[1] ?? ''}`)
      expect(document.activeElement).toBe(buttonIn(TAB_GRIP('Motor')))
    }
    expect(seen).toEqual([
      ...['Genel Motor Kontrol Belge, 2 / 4', 'Genel Motor Kontrol Belge, 2 / 4'],
      ...['Genel Kontrol Motor Belge, 3 / 4', 'Genel Kontrol Belge Motor, 4 / 4'],
      'Genel Kontrol Belge Motor, 4 / 4',
    ])
  })
  it('has the two buttons after a press on the grip, and no box has them then', async () => {
    await opened()
    await click(buttonIn(GRIP('Isı')))
    const grip = buttonIn(TAB_GRIP('Belge'))
    await click(grip)
    expect(panel()?.querySelectorAll('.layout-steps')).toHaveLength(1)
    expect([grip, buttonIn(GRIP('Isı'))].map((one) => one.getAttribute('aria-expanded'))).toEqual([
      ...['true', 'false'],
    ])
    expect(isShut('Bir aşağı')).toBe(true)
    buttonIn('Bir yukarı').focus()
    await click(buttonIn('Bir yukarı'))
    expect(document.activeElement).toBe(buttonIn('Bir yukarı'))
    await click(buttonIn('Bir yukarı'))
    expect(order()).toBe('Genel Belge Kontrol Motor')
    expect(isShut('Bir yukarı')).toBe(true)
    await click(buttonIn(TAB_GRIP('Belge')))
    expect(has('Bir yukarı')).toBe(false)
  })
  it('is let go of with Escape, and with it under one finger no box goes with another', async () => {
    await opened()
    await holdTab('Belge', PAPERS)
    await pointer('pointermove', document, inside(CHECKS) - 1)
    await hold('Yapım', MAKING)
    await pointer('pointermove', document, inside(CHECKS) - 2)
    expect(panel()?.querySelectorAll('.is-dragged')).toHaveLength(1)
    act(() => {
      const init = { key: 'Escape', bubbles: true, cancelable: true }
      document.body.dispatchEvent(new KeyboardEvent('keydown', init))
    })
    expect(panel()?.querySelectorAll('.is-dragged')).toHaveLength(0)
    await pointer('pointerup', document, inside(CHECKS) - 1)
    expect(tabs()).toEqual(AS_IT_WAS)
    expect(pageTitle()).toBe('Kartı düzenle')
  })
  it('is told from a box that has the same id', async () => {
    const [general, , ...others] = TABS.tabs
    if (general === undefined) throw new Error('no tabs')
    const same = { id: 'same', label: named('Aynı') }
    const twin = { ...same, boxes: [box('same', 'Aynı', ['a']), box(nth('box', 9), 'Alt', ['b'])] }
    await opened({ design: { ...TABS, tabs: [general, twin, ...others] } })
    buttonIn(GRIP('Aynı')).focus()
    await key('ArrowDown')
    expect(tabs()[1]).toBe('Aynı: Alt Aynı')
    expect(document.activeElement).toBe(buttonIn(GRIP('Aynı')))
    buttonIn(TAB_GRIP('Aynı')).focus()
    await key('ArrowDown')
    expect(order()).toBe('Genel Motor Aynı Belge')
    expect(document.activeElement).toBe(buttonIn(TAB_GRIP('Aynı')))
  })
  it('stays where it is for the moment after the page has come', async () => {
    await opened()
    await press('Düzenle: Belge sekmesi')
    await click(buttonIn('Vazgeç'))
    expect(pageTitle()).toBe('Kartı düzenle')
    buttonIn(TAB_GRIP('Belge')).focus()
    await key('ArrowUp')
    expect(tabs()).toEqual(AS_IT_WAS)
    await later()
    await key('ArrowUp')
    expect(order()).toBe('Genel Kontrol Belge Motor')
  })
  it('stays where it is while it is asked where the fields go', async () => {
    await opened()
    await choose('power')
    await press('Taşı')
    await holdTab('Belge', PAPERS)
    expect(panel()?.querySelectorAll('.is-dragged')).toHaveLength(0)
    buttonIn(TAB_GRIP('Belge')).focus()
    await key('ArrowUp')
    expect(tabs()).toEqual(AS_IT_WAS)
  })
})

describe('on the page of a tab', () => {
  it('its boxes are put elsewhere within it, and "Vazgeç" takes that back', async () => {
    const site = await opened()
    await press('Düzenle: Motor sekmesi')
    const names = (): readonly string[] =>
      [...(panel()?.querySelectorAll('h4') ?? [])].map((one) => words(one))
    expect(names()).toEqual(['Güç', 'Isı'])
    expect(has(TAB_GRIP('Motor'))).toBe(false)
    await pointer('pointerdown', buttonIn(GRIP('Güç')), 250)
    await pointer('pointermove', document, 900)
    expect(line()).toBe('after Isı')
    await pointer('pointerup', document, 900)
    expect(names()).toEqual(['Isı', 'Güç'])
    expect(foot()).toContain('Güç, Motor sekmesinde 2 / 2.')
    // No other tab is on this page.
    await key('ArrowDown')
    expect(names()).toEqual(['Isı', 'Güç'])
    await click(buttonIn('Vazgeç'))
    await press('Sil ve dön', document.querySelector('dialog:not(.filter-panel)'))
    expect(tabs()).toEqual(AS_IT_WAS)
    await press('Düzenle: Motor sekmesi')
    buttonIn(GRIP('Isı')).focus()
    await key('ArrowUp')
    await press('Tamam')
    expect((await requested(site)).get(MOTOR)).toEqual([HEAT, POWER])
  })
})

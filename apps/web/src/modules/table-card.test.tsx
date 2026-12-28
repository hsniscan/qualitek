import { act } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { layOutGrids } from '../grid/test-support.tsx'
import { typeInto } from '../grid/write/test-table.tsx'
import { cellsTr } from '../grid/write/messages-cells.ts'
import { at } from '../shell/test-support.ts'
import {
  button,
  click,
  fail,
  gate,
  goBack,
  setupDom,
  type,
  user,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'
import { onScreen, WIDE } from '../test/screen.ts'
import { HOLD_MS } from '../ui/hold.ts'
import {
  cardAddress,
  cardOf,
  COUNT,
  HALL,
  historyOf,
  liftId,
  liftServer,
  openLifts,
  recordOf,
  ROWS,
  settle,
  TABLE,
  VIEW,
  type LiftServer,
} from './test-lifts.ts'

// The card beside a table, as a part of the site (decision 0032, part B, K2, K5 to K7): the table goes on being used and
// is what it was, whatever becomes of the card, and nothing stays in the card that this person may not see any more.

// They wait as long as the card does before it reads the next record, and on a busy computer longer.
vi.setConfig({ testTimeout: 30_000 })
const getContainer = setupDom()
layOutGrids()
let server: LiftServer
beforeEach(() => {
  onScreen(WIDE)
  server = liftServer()
})

const query = (selector: string): HTMLElement => {
  const found = getContainer().querySelector<HTMLElement>(selector)
  if (found === null) throw new Error(`no ${selector}`)
  return found
}
const card = (): HTMLElement | null => getContainer().querySelector('.record-card')
const title = (): string | undefined => card()?.querySelector('h2')?.textContent
const said = (): string => card()?.textContent ?? ''
const inCard = (name: string): HTMLElement => {
  const found = [...(card()?.querySelectorAll<HTMLElement>('button, a') ?? [])].find((one) =>
    [one.getAttribute('aria-label'), one.textContent].includes(name),
  )
  if (found === undefined) throw new Error(`no ${name} in the card`)
  return found
}
const tab = (): string | undefined =>
  card()?.querySelector('[role="tab"][aria-selected="true"]')?.textContent
const path = (): string => window.location.pathname
const cell = (row: number, column = 1): HTMLElement =>
  query(`.grid-body [data-row="${String(row)}"] [data-column="${String(column)}"]`)
/** The rows told from the others because the card is about them. */
const marked = (): readonly (string | undefined)[] =>
  [...document.querySelectorAll<HTMLElement>('.grid-row.is-in-card')].map(
    (row) => row.dataset['row'],
  )
const opener = (row: number): HTMLElement =>
  query(`.grid-body [data-row="${String(row)}"] .grid-card-open`)
const press = async (key: string, held: KeyboardEventInit = {}): Promise<void> => {
  act(() => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...held }),
    )
  })
  await later()
}
/** The card waits a moment before it reads another record (use-card.ts). */
const later = async (): Promise<void> => {
  await act(() => new Promise((resolve) => setTimeout(resolve, 160)))
  await settle()
}
const leads = async (element: HTMLElement): Promise<void> => {
  await click(element)
  await later()
}
const back = (): Promise<void> => steps(goBack)
/** A step of the browser comes a moment after what has made it. */
const steps = async (made: () => Promise<void>): Promise<void> => {
  await act(async () => {
    const step = new Promise((resolve) => {
      window.addEventListener('popstate', resolve, { once: true })
    })
    await made()
    await step
  })
  await later()
}
const close = (): Promise<void> => steps(() => click(inCard('Kartı kapat')))
const asked = (api: FakeApi, route: string): number => api.calledWith(route).length
const search = (): HTMLInputElement => query('.grid-tools input') as HTMLInputElement

describe('beside the table (K5)', () => {
  it('the card goes with the row, and its tab stays; the focus is where they are', async () => {
    await openLifts(server)
    await click(cell(4))
    expect(marked()).toEqual([])
    await leads(opener(1))
    expect([title(), tab(), path()]).toEqual(['A1', 'Genel', cardAddress('lift', liftId(1))])
    expect(marked()).toEqual(['1'])
    expect(card()?.nodeName).toBe('ASIDE')
    expect(document.activeElement).toBe(cell(1, 0))
    await click(inCard('Geçmiş'))
    act(() => {
      cell(1, 0).focus()
    })
    await press('ArrowDown')
    expect([title(), tab(), marked()]).toEqual(['A2', 'Geçmiş', ['2']])
    expect(said()).toContain('eski 2')
    act(() => {
      inCard('Sonraki kayıt').focus()
    })
    await leads(inCard('Sonraki kayıt'))
    expect([title(), document.activeElement]).toEqual(['A3', inCard('Sonraki kayıt')])
    expect(said()).toContain('4 / 5')
    expect(cell(3, 0).tabIndex).toBe(0)
  })

  it('opened by the key it has the focus, and Escape leads back into the cell', async () => {
    await openLifts(server)
    await click(cell(1))
    await press('Enter', { ctrlKey: true })
    expect(document.activeElement).toBe(card()?.querySelector('h2'))
    await steps(() => press('Escape'))
    expect([card(), document.activeElement, path()]).toEqual([null, cell(1), TABLE])
    // By its button alone they go on in the table, also after that.
    await leads(opener(2))
    expect([title(), document.activeElement]).toEqual(['A2', cell(2, 0)])
  })

  it('of the rows they only go by nothing is read', async () => {
    const api = await openLifts(server)
    await leads(opener(0))
    for (let row = 1; row < 5; row += 1) {
      act(() => {
        document.activeElement?.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
        )
      })
      // Long enough for a question to be on its way, and no time by the clock.
      await act(async () => {
        for (let i = 0; i < 40; i += 1) await Promise.resolve()
      })
    }
    await later()
    expect(title()).toBe('A4')
    const read = [0, 1, 2, 3, 4].map((n) => asked(api, recordOf('lift', liftId(n))))
    expect(read).toEqual([1, 0, 0, 0, 1])
  })

  it('a value that is written in the table is in it as soon as it is saved', async () => {
    const api = await openLifts(server)
    await click(cell(1))
    await leads(opener(1))
    expect(said()).toContain('not 1')
    await click(cell(1))
    await press('y')
    typeInto('yeni')
    await press('Enter')
    expect(title()).toBe('A1')
    expect(said()).toContain('yeni')
    expect(said()).not.toContain('not 1')
    expect(asked(api, ROWS)).toBe(1)
    // The cell under it is open to be typed in, and only that keeps the card.
    await press('Escape')
    expect(title()).toBe('A2')
  })

  it('a row that is deleted beside it is there no more, and is again once that is undone', async () => {
    await openLifts(server)
    await click(cell(1))
    await leads(opener(1))
    await click(button('Satır işlemleri'))
    await click(button('Sil'))
    await act(() => new Promise((resolve) => setTimeout(resolve, HOLD_MS)))
    await click(button('Kaydı sil'))
    await later()
    expect(card()?.querySelector('[role="alert"]')?.textContent).toBe(
      'Bu kayıt bulunamadı ya da görme yetkiniz yok.',
    )
    expect(said()).not.toContain('not 1')
    expect(cell(1, 0).textContent).toContain('Silindi')
    await click(button('Geri al, Ctrl+Z'))
    await later()
    expect(title()).toBe('A1')
    expect(said()).toContain('not 1')
  })

  it('neither the search nor the order, the place or the cell is another one, whatever is done with it', async () => {
    const api = await openLifts(server)
    type(search(), 'A')
    await act(() => new Promise((resolve) => setTimeout(resolve, 500)))
    await settle()
    query('.grid-scroller').scrollTop = 30
    act(() => {
      query('.grid-scroller').dispatchEvent(new Event('scroll'))
    })
    await click(cell(2, 0))
    const read = asked(api, ROWS)
    const stands = (): void => {
      expect(search().value).toBe('A')
      expect(query('.grid-scroller').scrollTop).toBe(30)
      expect(cell(2, 0).tabIndex).toBe(0)
      expect(asked(api, ROWS)).toBe(read)
    }
    await leads(opener(2))
    stands()
    await leads(inCard('H1'))
    expect(title()).toBe('H1')
    stands()
    await back()
    expect(title()).toBe('A2')
    stands()
    await close()
    expect(card()).toBeNull()
    stands()
    await steps(() => {
      window.history.forward()
      return Promise.resolve()
    })
    expect(title()).toBe('A2')
    stands()
  })

  it('a value that could not be saved is not asked about, and stays', async () => {
    const api = await openLifts(server)
    api.routes.set(
      `POST ${recordOf('lift', liftId(1)).slice(4)}/update`,
      fail(422, 'validation_failed', { fields: [] }),
    )
    await click(cell(1))
    await press('y')
    typeInto('yeni')
    await press('Enter')
    await press('Escape')
    await leads(opener(1))
    await leads(inCard('H1'))
    await close()
    expect(document.querySelector('dialog[open]')).toBeNull()
    expect(cell(1).textContent).toContain('yeni')
  })

  it('has the whole screen where there is no room for both, and the focus', async () => {
    onScreen(1_100)
    await openLifts(server)
    await click(cell(1))
    await leads(opener(1))
    expect(card()?.nodeName).toBe('DIALOG')
    expect(card()?.contains(document.activeElement)).toBe(true)
    await back()
    expect([card(), document.activeElement]).toEqual([null, cell(1, 0)])
  })
})

describe('a link to a card (K6)', () => {
  it('has the table and the card, and closing it leaves the table there', async () => {
    const api = await openLifts(server, cardAddress('lift', liftId(3)))
    await later()
    expect(title()).toBe('A3')
    expect(said()).toContain('4 / 5')
    expect(cell(0).textContent).toBe('not 0')
    await click(inCard('Kartı kapat'))
    expect([card(), path(), asked(api, ROWS)]).toEqual([null, TABLE, 1])
  })

  it.each<[string, string, Handler | null]>([
    ['is not there, or is not for them', liftId(77), null],
    ['is closed to them', liftId(78), fail(403, 'forbidden')],
    ['cannot be', 'boyle-bir-numara-yok', null],
  ])(
    'of a record that %s says one and the same, and the table is read once',
    async (_name, id, answer) => {
      const routes = answer === null ? {} : { [recordOf('lift', id)]: answer }
      const api = await openLifts(server, cardAddress('lift', id), routes)
      await later()
      await later()
      expect(card()?.querySelector('[role="alert"]')?.textContent).toBe(
        'Bu kayıt bulunamadı ya da görme yetkiniz yok.',
      )
      expect(said()).not.toContain(id)
      expect(card()?.querySelector('.record-place')).toBeNull()
      expect([VIEW, ROWS, COUNT].map((route) => asked(api, route))).toEqual([1, 1, 1])
      expect(asked(api, recordOf('lift', id))).toBe(id.length === liftId(1).length ? 1 : 0)
      expect(cell(1).textContent).toBe('not 1')
    },
  )

  it('of a row that is there no more has it go from the table, once, and nothing else is read', async () => {
    const api = await openLifts(server)
    server.gone.add(2)
    await click(cell(2))
    await leads(opener(2))
    await later()
    expect(said()).toContain('görme yetkiniz yok')
    expect(asked(api, VIEW)).toBe(1)
    expect(asked(api, ROWS)).toBe(2)
    expect(asked(api, recordOf('lift', liftId(2)))).toBe(1)
    expect(cell(2).textContent).toBe('not 3')
  })
})

describe('a record it is linked to (K7)', () => {
  it('is opened in the same card, and both ways back lead to the one before', async () => {
    await openLifts(server)
    await click(cell(1))
    await leads(opener(1))
    for (const way of [() => leads(inCard('Geri dön: A1')).then(later), back]) {
      await leads(inCard('H1'))
      expect([title(), path()]).toEqual(['H1', cardAddress('hall', HALL)])
      // It is no row of the table: nothing leads up or down, and what the table writes is not written here.
      expect(card()?.querySelector('.record-place')).toBeNull()
      expect(cell(1, 0).tabIndex).toBe(0)
      // Their row is the one it was opened from.
      expect(marked()).toEqual(['1'])
      await way()
      expect([title(), path()]).toEqual(['A1', cardAddress('lift', liftId(1))])
    }
  })

  it('has nothing written into it from its history, also where it is a row of the table', async () => {
    await openLifts(server)
    await leads(opener(0))
    await leads(inCard('Geçmiş'))
    expect(card()?.querySelector('.history-write')).not.toBeNull()
    await leads(inCard('Genel'))
    await leads(inCard('H1'))
    const lifts = [...(card()?.querySelectorAll<HTMLElement>('[role="tab"]') ?? [])]
    await leads(lifts.find(({ textContent }) => textContent.startsWith('Asansör')) as HTMLElement)
    await leads(inCard('A1'))
    await leads(inCard('Geçmiş'))
    expect(title()).toBe('A1')
    expect(said()).toContain('eski 1')
    expect(card()?.querySelector('.history-write')).toBeNull()
    expect(card()?.querySelector('.record-place')).toBeNull()
  })

  it('is left by another row, and by another value in the same one it is not', async () => {
    await openLifts(server)
    await click(cell(1))
    await leads(opener(1))
    await leads(inCard('H1'))
    await click(cell(1, 0))
    await later()
    expect(title()).toBe('H1')
    await click(cell(3))
    await later()
    expect(title()).toBe('A3')
    expect(card()?.querySelector('.record-back')).toBeNull()
  })

  it('a card that has gone back without them comes to the row they press again', async () => {
    await openLifts(server)
    await click(cell(1))
    await leads(opener(1))
    await leads(inCard('H1'))
    await click(cell(3))
    await later()
    await back()
    expect(title()).toBe('A1')
    await click(cell(3))
    await later()
    expect(title()).toBe('A3')
  })

  it('from it the cross leads to the table and not away, also when the search was used meanwhile', async () => {
    await openLifts(server)
    await click(cell(1))
    await leads(opener(1))
    await leads(inCard('H1'))
    for (const text of ['A', '']) {
      type(search(), text)
      await act(() => new Promise((resolve) => setTimeout(resolve, 500)))
      await settle()
      expect(title()).toBe('H1')
    }
    await close()
    expect([card(), path(), window.history.state]).toEqual([null, TABLE, null])
  })
})

describe('nothing that was read stays (K2)', () => {
  /** The rights are others from now on, and the table hears of it when they come back to the tab. */
  const narrows = async (api: FakeApi, view: Handler): Promise<void> => {
    server.stamp = 'second'
    server.hasSecret = false
    api.routes.set(VIEW, view)
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await settle()
  }

  it('when the rights are narrower: at once, and only the shell and its tab are there until it is read', async () => {
    const api = await openLifts(server)
    await click(cell(1))
    await leads(opener(1))
    await leads(inCard('H1'))
    await leads(inCard('Geri dön: A1'))
    expect(said()).toContain('gizli 1')
    const shell = card()
    const wait = gate()
    await narrows(api, wait.handler)
    expect(card()).toBe(shell)
    expect(getContainer().querySelector('[role="grid"]')).toBeNull()
    for (const gone of ['gizli', 'A1', 'not 1', 'Sır']) expect(said()).not.toContain(gone)
    await wait.release(server.routes[VIEW] as Handler)
    await later()
    expect(card()).toBe(shell)
    expect(title()).toBe('A1')
    expect(said()).toContain('not 1')
    for (const gone of ['gizli', 'Sır']) expect(said()).not.toContain(gone)
  })

  it('the name on the way back neither', async () => {
    const api = await openLifts(server)
    await click(cell(1))
    await leads(opener(1))
    await leads(inCard('H1'))
    const wait = gate()
    await narrows(api, wait.handler)
    expect(card()?.querySelector('.record-back')?.textContent).toBe('Geri dön')
    await wait.release(server.routes[VIEW] as Handler)
    await later()
    expect(title()).toBe('H1')
    expect(card()?.querySelector('.record-back')?.textContent).toBe('Geri dön')
  })

  it('a card that is read with other rights has the table read again, and shows nothing of it before', async () => {
    const api = await openLifts(server)
    await click(cell(1))
    server.stamp = 'second'
    server.hasSecret = false
    await leads(opener(1))
    await later()
    expect(asked(api, VIEW)).toBe(2)
    expect(title()).toBe('A1')
    expect(said()).not.toContain('gizli')
  })

  it('what never agrees is not asked for without end, and the table stays', async () => {
    const api = await openLifts(server)
    api.routes.set(cardOf('lift'), () => {
      const { stamp } = server
      server.stamp = 'never the same'
      const answer = (server.routes[cardOf('lift')] as Handler)(undefined)
      server.stamp = stamp
      return answer
    })
    await click(cell(1))
    await leads(opener(1))
    for (let i = 0; i < 8; i += 1) await later()
    // Once more than the table: that tells of its row after the first question.
    expect(asked(api, cardOf('lift'))).toBe(5)
    expect(asked(api, VIEW)).toBe(4)
    expect(said()).toContain('Kart okunamadı.')
    expect(cell(1).textContent).toBe('not 1')
  })

  it.each<[string, Handler, string]>([
    ['is closed to them', fail(404, 'not_found'), 'bölüm'],
    ['could not be read', fail(500, 'internal_error'), ''],
  ])('a table that %s has no card', async (_name, view, text) => {
    const api = await openLifts(server)
    await click(cell(1))
    await leads(opener(1))
    await click(inCard('Geçmiş'))
    await narrows(api, view)
    await later()
    expect(card()).toBeNull()
    expect(query('.content').textContent.toLowerCase()).toContain(text)
    expect(query('.content').textContent).not.toContain('gizli')
    if (text !== '') return
    // Read after all, it is beside it again as it was.
    api.routes.set(VIEW, server.routes[VIEW] as Handler)
    await click(button('Yeniden dene'))
    await later()
    expect([title(), tab()]).toEqual(['A1', 'Geçmiş'])
  })

  it('when the session is somebody else’s: the card goes with the table', async () => {
    const api = await openLifts(server)
    await click(cell(1))
    await leads(opener(1))
    api.routes.set(
      `POST ${recordOf('lift', liftId(1)).slice(4)}/update`,
      fail(409, 'person_changed'),
    )
    await click(cell(1))
    await press('y')
    typeInto('yeni')
    await press('Enter')
    expect(button(cellsTr.sign_in_again)).toBeDefined()
    expect(card()).toBeNull()
    expect(query('.content').textContent).not.toContain('gizli')
  })

  it('and a card whose answers are for somebody else is nothing at all', async () => {
    const other = { ...user, id: '0b7c2f7e-1a7b-4d0e-9a51-6a1d1f3c2b99' }
    const api = await openLifts(server)
    api.routes.set(cardOf('lift'), async () => {
      const answer = await (server.routes[cardOf('lift')] as Handler)(undefined)
      const { data } = (await answer.json()) as { readonly data: object }
      return new Response(
        JSON.stringify({ success: true, data: { ...data, person: other.id }, error: null }),
      )
    })
    const [me] = [api.calledWith('GET /api/auth/me').length]
    await click(cell(1))
    await leads(opener(1))
    expect(said()).not.toContain('gizli')
    expect(asked(api, recordOf('lift', liftId(1)))).toBe(0)
    expect(asked(api, 'GET /api/auth/me')).toBeGreaterThan(me)
  })
})

it('another tab of the section, and the menu, leave the card behind', async () => {
  await openLifts(server)
  await click(cell(1))
  await leads(opener(1))
  const plan = [...getContainer().querySelectorAll<HTMLElement>('.tabs a')].find(
    (one) => one.textContent === 'Asansör planı',
  )
  await leads(plan ?? document.body)
  expect([path(), card()]).toEqual([at('m/lifts/lift_plan'), null])
})

it('its history is asked for once somebody opens it, of the record alone', async () => {
  const api = await openLifts(server)
  await click(cell(1))
  await leads(opener(1))
  expect(asked(api, historyOf(liftId(1)))).toBe(0)
  await leads(button('Geçmiş'))
  expect(tab()).toBe('Geçmiş')
  expect(vi.isFakeTimers()).toBe(false)
  expect(asked(api, historyOf(liftId(1)))).toBe(1)
})

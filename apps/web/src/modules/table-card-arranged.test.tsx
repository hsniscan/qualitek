import { act } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { layOutGrids } from '../grid/test-support.tsx'
import { typeInto } from '../grid/write/test-table.tsx'
import { applied, DESIGN, EFFECT, field } from '../card-design/test-card-design.ts'
import '../card-design/arranging.ts'
import { installDialogDouble } from '../test/dialog-double.ts'
import {
  click,
  fail,
  gate,
  networkDown,
  ok,
  setupDom,
  user,
  type Handler,
} from '../test/harness.tsx'
import { onScreen, WIDE } from '../test/screen.ts'
import {
  ArrangedCard,
  buttonIn,
  GENERAL,
  hasIn,
  heard,
  isAllSaved,
  listed,
  REVERT,
  tabNow,
  toTab,
  UPDATE,
  write,
  type Tab,
} from './test-arranged-card.ts'
import { asked, card, later, opened, press, value } from './test-card-writes.ts'
import { cardOf, liftServer, type LiftServer } from './test-lifts.ts'

// What is typed on a card while the card is arranged anew, by this person or by somebody else (decision 0032, 7c, "Yazışla
// birlikte": D9): nothing of it is lost, though the value has no place on the card any more. In the whole site.

vi.setConfig({ testTimeout: 30_000 })
setupDom()
installDialogDouble()
layOutGrids()
let server: LiftServer
beforeEach(() => {
  window.localStorage.clear()
  onScreen(WIDE)
  server = liftServer()
})

const REFUSED = fail(400, 'party_not_allowed')
const NOT_SHOWN = 'Bu bilgi kartta gösterilmiyor.'
const [COPY, DROP, SHOW, SEEK] = ['Metni kopyala', 'Vazgeç', 'Kartta göster', 'Yeniden ara']
const refusedOnCard = (): string => card().querySelector('.record-refused')?.textContent ?? ''
const why = (): string => card().querySelector('.record-why')?.textContent ?? ''
/** The secret has gone from the card, and nothing on it is about it. */
const isOffCard = (): boolean => value('secret') === null && !card().textContent.includes('Sır')

describe('pressing "Kartı düzenle"', () => {
  const DESIGNS: Record<string, Handler> = {
    [`${cardOf('lift')}/design?person=${user.id}`]: ok(DESIGN),
  }
  const design = async (): Promise<void> => {
    await click(buttonIn('Kartı düzenle'))
    await later()
  }

  it('writes what is in the open box, as going to another tab does', async () => {
    const lift = new ArrangedCard(server, [GENERAL('note', 'secret')])
    await lift.open(DESIGNS)
    await opened('secret')
    typeInto('yeni')
    act(() => {
      buttonIn('Kartı düzenle').click()
    })
    // With the press: the panel, which takes the focus from the box, is still on its way.
    expect(document.querySelector('.filter-panel')).toBeNull()
    expect(card().querySelector('.record-edit')).toBeNull()
    await later()
    expect(document.querySelector('.filter-panel h2')?.textContent).toBe('Kartı düzenle')
    expect(lift.sent.map(({ changes }) => changes)).toEqual([{ secret: 'yeni' }])
    expect(card().querySelector('.record-edit')).toBeNull()
    expect(isAllSaved()).toBe(true)
  })

  it.each([
    [
      'going to another tab',
      async () => {
        await toTab('Geçmiş')
        await toTab('Genel')
      },
    ],
    ['it', design],
  ])('does the same with a text that is no value: %s', async (_, leave) => {
    const lift = new ArrangedCard(server, [GENERAL('note', 'load')])
    await lift.open(DESIGNS)
    await opened('load')
    typeInto('ağır')
    await leave()
    expect(lift.sent).toEqual([])
    expect(card().querySelector('.record-edit')).toBeNull()
    expect(refusedOnCard()).toBe('ağır')
    expect(why()).toContain('Bu bir sayı değil')
    expect((await listed()).textContent).toContain('ağır')
  })
})

describe('the person hides a value themselves', () => {
  const CARD = cardOf('lift')
  const ARRANGE = `POST ${CARD.slice('GET '.length)}/layout`
  const panel = (): HTMLElement => {
    const found = document.querySelector<HTMLElement>('.filter-panel')
    if (found === null) throw new Error('no panel')
    return found
  }
  /** Some of the buttons take no press at first. */
  const go = async (label: string): Promise<void> => {
    await act(() => new Promise((resolve) => setTimeout(resolve, 900)))
    await click(buttonIn(label, panel()))
    await later()
  }

  it('in which one text was refused and the next is in its box: both are told of', async () => {
    const lift = new ArrangedCard(server, [GENERAL('note', 'secret')])
    const fields = [field('note'), field('secret')]
    const boxes = [{ id: 'rest', label: null, fields }]
    const design = { ...DESIGN, tabs: [{ id: 'general', label: null, boxes }], hidden: [] }
    await lift.open({
      [UPDATE]: REFUSED,
      [`${CARD}/design?person=${user.id}`]: ok(design),
      [ARRANGE]: (body) => {
        const { id, confirmed } = body as { readonly id: string; readonly confirmed: boolean }
        if (!confirmed) return ok({ result: 'effect', effect: EFFECT })(undefined)
        lift.arrange(GENERAL('note'))
        return ok({ result: 'applied', change: applied(id) })(undefined)
      },
    })
    await write('secret', 'reddedilen')
    await opened('note')
    typeInto('kutudaki')
    await click(buttonIn('Kartı düzenle'))
    await later()
    const choice = [...panel().querySelectorAll('label.card-field')].find(
      ({ textContent }) => textContent === 'Alan secret',
    )
    await click(choice?.querySelector('input') as HTMLElement)
    for (const label of ['Gizle', 'Devam', 'Herkes için kaydet']) await go(label)
    for (let i = 0; i < 3; i += 1) await later()
    expect(document.querySelector('.filter-panel')).toBeNull()
    expect(isOffCard()).toBe(true)
    expect(refusedOnCard()).toBe('kutudaki')
    const list = await listed()
    expect(list.querySelectorAll('.problem-line')).toHaveLength(2)
    expect(list.textContent).toContain('reddedilen')
    expect(list.textContent).toContain('kutudaki')
  })
})

describe('the person closes the box of a value themselves, or removes it', () => {
  const CARD = cardOf('lift')
  const ARRANGE = `POST ${CARD.slice('GET '.length)}/layout`
  const named = (tr: string): { tr: string; en: string } => ({ tr, en: tr })
  const panel = (): HTMLElement => {
    const found = document.querySelector<HTMLElement>('.filter-panel')
    if (found === null) throw new Error('no panel')
    return found
  }
  const go = async (label: string): Promise<void> => {
    await act(() => new Promise((resolve) => setTimeout(resolve, 900)))
    await click(buttonIn(label, panel()))
    await later()
  }
  const [SWITCH, EDIT] = ['Gizliler başlığı kartta görünsün', 'Düzenle: Gizliler']
  const SECRETS: Tab = {
    id: 'general',
    boxes: [
      { id: 'own', label: 'Gizliler', fields: ['secret'] },
      { id: 'rest', label: 'Öteki bilgiler', fields: ['note'] },
    ],
  }
  /** What they press, and what the card is by then. */
  const WAYS = [
    ['closes it', [SWITCH], GENERAL('note')],
    [
      'removes it, with "Öteki bilgiler" closed',
      ['Öteki bilgiler başlığı kartta görünsün', EDIT, 'Başlığı kaldır'],
      { id: 'general', boxes: [] },
    ],
  ] as const satisfies readonly (readonly [string, readonly string[], Tab])[]
  const REMOVED: Tab = GENERAL('note', 'secret')

  interface Asked {
    readonly id: string
    readonly confirmed: boolean
    readonly tabs: readonly { readonly boxes: readonly { readonly id: string; off?: true }[] }[]
  }
  /** The card with the secret in a box of its own, and a server that arranges it as they ask. */
  const site = async (
    then: Tab,
    more:
      Readonly<Record<string, Handler>> | ((lift: ArrangedCard) => Record<string, Handler>) = {},
  ): Promise<{ readonly lift: ArrangedCard; readonly asked: Asked[] }> => {
    const lift = new ArrangedCard(server, [SECRETS])
    const own = { id: 'own', label: named('Gizliler'), fields: [field('secret')] }
    const boxes = [own, { id: 'rest', label: null, fields: [field('note')] }]
    const design = { ...DESIGN, tabs: [{ id: 'general', label: null, boxes }], hidden: [] }
    const asked: Asked[] = []
    await lift.open({
      [`${CARD}/design?person=${user.id}`]: ok(design),
      [ARRANGE]: (body) => {
        const one = body as Asked
        asked.push(one)
        if (!one.confirmed) return ok({ result: 'effect', effect: EFFECT })(undefined)
        lift.arrange(then)
        return ok({ result: 'applied', change: applied(one.id) })(undefined)
      },
      ...(typeof more === 'function' ? more(lift) : more),
    })
    return { lift, asked }
  }
  const arrange = async (presses: readonly string[]): Promise<void> => {
    await click(buttonIn('Kartı düzenle'))
    await later()
    for (const label of [...presses, 'Devam', 'Herkes için kaydet']) await go(label)
    for (let i = 0; i < 3; i += 1) await later()
    expect(document.querySelector('.filter-panel')).toBeNull()
  }

  it.each(WAYS)(
    '%s with its box open: what is typed is written first',
    async (_, presses, then) => {
      const { lift, asked } = await site(then)
      await opened('secret')
      typeInto('yeni')
      await arrange(presses)
      expect(asked).toHaveLength(2)
      expect(isOffCard()).toBe(true)
      expect(lift.values['secret']).toBe('yeni')
      expect(isAllSaved()).toBe(true)
    },
  )

  it.each(WAYS)(
    '%s while it is on its way: it is written all the same',
    async (_, presses, then) => {
      const { handler, release } = gate()
      let isHeld = true
      const { lift } = await site(then, (one) => ({
        [UPDATE]: (body) => (isHeld ? handler(body) : one.update(body)),
      }))
      await write('secret', 'yolda')
      await arrange(presses)
      expect(isOffCard()).toBe(true)
      expect(lift.values['secret']).toBe('gizli 0')
      isHeld = false
      await release(lift.update)
      await later()
      expect(lift.values['secret']).toBe('yolda')
      expect(isAllSaved()).toBe(true)
    },
  )

  it.each(WAYS)('%s after it was refused: it stays in the list', async (_, presses, then) => {
    const { asked } = await site(then, { [UPDATE]: REFUSED })
    await write('secret', 'reddedilen')
    await arrange(presses)
    const boxes = asked.at(-1)?.tabs[0]?.boxes ?? []
    expect(boxes.some(({ off }) => off === true)).toBe(true)
    expect(isOffCard()).toBe(true)
    const list = await listed()
    expect(list.textContent).toContain('Sır')
    expect(list.textContent).toContain('reddedilen')
    expect(hasIn(COPY, list)).toBe(true)
    await click(buttonIn(SHOW, list))
    await later()
    const said = [...card().querySelectorAll('[role="alert"]')].map((one) => one.textContent)
    expect(said).toContain(NOT_SHOWN)
  })

  it('removes it: the value goes among the rest, and a refused text stays under it there', async () => {
    const { asked } = await site(REMOVED, { [UPDATE]: REFUSED })
    await write('secret', 'reddedilen')
    await arrange([EDIT, 'Başlığı kaldır'])
    expect(asked.at(-1)?.tabs[0]?.boxes).toEqual([{ id: 'rest', fields: ['note', 'secret'] }])
    expect(value('secret')).not.toBeNull()
    expect(refusedOnCard()).toBe('reddedilen')
    expect((await listed()).textContent).toContain('reddedilen')
  })
})

describe('somebody else arranges the card', () => {
  it.each([
    ['is hidden', GENERAL('note')],
    ['stays', GENERAL('note', 'secret')],
  ])('while its box is open: the text is listed, where the value %s', async (_, then) => {
    const lift = new ArrangedCard(server, [GENERAL('note', 'secret')])
    await lift.open()
    await opened('secret')
    typeInto('yarım kalan')
    lift.arrange(then)
    await heard()
    expect(lift.sent).toEqual([])
    const list = await listed()
    expect(list.textContent).toContain('Sır')
    expect(list.textContent).toContain('yarım kalan')
    expect(hasIn(COPY, list)).toBe(true)
  })

  const other = (id: string, label: string): Tab => ({
    ...{ id, label },
    boxes: [{ id: `box ${id}`, fields: ['secret'] }],
  })
  it('stays in the tab of the same name, and opens the first one where theirs is gone (D10)', async () => {
    const lift = new ArrangedCard(server, [GENERAL('note'), other('t1', 'Gizliler')])
    await lift.open()
    await toTab('Gizliler')
    lift.arrange(GENERAL('note'), other('t2', 'Gizliler'))
    await heard()
    expect(tabNow()).toBe('Gizliler')
    expect(value('secret')).not.toBeNull()
    await opened('secret')
    typeInto('yarım')
    lift.arrange(GENERAL('note'))
    await heard()
    expect(tabNow()).toBe('Genel')
    expect((await listed()).textContent).toContain('yarım')
  })

  it('a value that was refused in a folded box is told of though every box is another one by now', async () => {
    const named = (id: string): Tab => ({
      id: 'general',
      boxes: [{ id, label: 'Ölçüler', fields: ['note', 'secret'] }],
    })
    const lift = new ArrangedCard(server, [named('b1')])
    await lift.open({ [UPDATE]: REFUSED })
    await write('secret', 'yeni')
    await click(buttonIn('Ölçüler'))
    expect(value('note')).toBeNull()
    expect(refusedOnCard()).toBe('yeni')
    lift.arrange(named('b2'))
    await heard()
    expect(refusedOnCard()).toBe('yeni')
    expect(hasIn(DROP)).toBe(true)
    // They fold it again: it is another box, and this stays of it all the same.
    await click(buttonIn('Ölçüler'))
    expect(value('note')).toBeNull()
    expect(refusedOnCard()).toBe('yeni')
  })
})

describe('a value is hidden, or its box is closed,', () => {
  it('while it is on its way: it is written, and Ctrl+Z takes it back', async () => {
    const lift = new ArrangedCard(server, [GENERAL('note', 'secret')])
    const { handler, release } = gate()
    let isHeld = true
    const undone: unknown[] = []
    await lift.open({
      [UPDATE]: (body) => (isHeld ? handler(body) : lift.update(body)),
      [REVERT]: (body) => {
        undone.push((body as { record: { columns: unknown } }).record.columns)
        lift.byOther({ secret: 'gizli 0' })
        const record = lift.record(['note', 'secret'])
        const data = { operationId: 'op-u', reverted: 1, skipped: [], record, stamp: server.stamp }
        return ok(data)(undefined)
      },
    })
    await write('secret', 'yolda')
    lift.arrange(GENERAL('note'))
    await heard()
    expect(isOffCard()).toBe(true)
    isHeld = false
    await release(lift.update)
    await later()
    expect(lift.values['secret']).toBe('yolda')
    expect(isAllSaved()).toBe(true)
    await opened('note')
    await press('Escape')
    await press('z', { ctrlKey: true })
    expect(undone).toEqual([['note', 'secret']])
    expect(lift.values['secret']).toBe('gizli 0')
    expect(document.querySelector('.grid-status')?.textContent).toContain('Sır')
  })

  it('while it waits for the connection: it goes, though somebody else has written beside it', async () => {
    const lift = new ArrangedCard(server, [GENERAL('note', 'secret')])
    let isDown = true
    await lift.open({ [UPDATE]: (body) => (isDown ? networkDown(body) : lift.update(body)) })
    await write('secret', 'bekleyen')
    lift.arrange(GENERAL('note'))
    lift.byOther({ note: 'onun notu' })
    await heard()
    isDown = false
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    await later()
    await later()
    expect(lift.values).toMatchObject({ secret: 'bekleyen', note: 'onun notu' })
    expect(isAllSaved()).toBe(true)
  })

  it('and somebody else has changed it too: the question has their value, and both answers', async () => {
    const lift = new ArrangedCard(server, [GENERAL('note', 'secret')])
    let isDown = true
    await lift.open({ [UPDATE]: (body) => (isDown ? networkDown(body) : lift.update(body)) })
    await write('secret', 'benim')
    lift.arrange(GENERAL('note'))
    lift.byOther({ secret: 'onun' })
    await heard()
    isDown = false
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    await later()
    await later()
    expect(lift.values['secret']).toBe('onun')
    const list = await listed()
    expect(list.textContent).toContain('Sır')
    expect(list.textContent).toContain('bir başkası burayı onun yaptı')
    expect(hasIn('onun kalsın', list)).toBe(true)
    await click(buttonIn('benim yazılsın', list))
    await later()
    expect(lift.values['secret']).toBe('benim')
    expect(isAllSaved()).toBe(true)
  })

  it('after it was refused: it stays in the list with its name and all its buttons, and the card says where it is not', async () => {
    const lift = new ArrangedCard(server, [GENERAL('note', 'secret')])
    const copied = vi.fn(() => Promise.resolve())
    vi.stubGlobal('navigator', Object.assign(navigator, { clipboard: { writeText: copied } }))
    await lift.open({ [UPDATE]: REFUSED })
    await write('secret', 'reddedilen')
    lift.arrange(GENERAL('note'))
    await heard()
    expect(isOffCard()).toBe(true)
    expect(card().textContent).not.toContain('reddedilen')
    await click(buttonIn('Kartı kapat'))
    await later()
    const list = await listed()
    expect(list.textContent).toContain('A0')
    expect(list.textContent).toContain('Sır')
    expect(list.textContent).toContain('reddedilen')
    await click(buttonIn(COPY, list))
    expect(copied).toHaveBeenCalledWith('reddedilen')
    await click(buttonIn(SHOW, list))
    await later()
    await later()
    const said = [...card().querySelectorAll('[role="alert"]')].map((one) => one.textContent)
    expect(said).toContain(NOT_SHOWN)
    // Of that record only.
    await click(buttonIn('Sonraki kayıt'))
    await later()
    expect(card().textContent).not.toContain(NOT_SHOWN)
    await click(buttonIn(DROP, await listed()))
    expect(isAllSaved()).toBe(true)
  })

  it('the card does not say so of a value that it shows', async () => {
    const lift = new ArrangedCard(server, [GENERAL('note', 'secret')])
    await lift.open({ [UPDATE]: REFUSED })
    await write('secret', 'reddedilen')
    await click(buttonIn(SHOW, await listed()))
    await later()
    expect(document.activeElement).toBe(value('secret'))
    expect(card().textContent).not.toContain(NOT_SHOWN)
  })

  it('a number nobody knew is looked up again from the list', async () => {
    const lift = new ArrangedCard(server, [GENERAL('note', 'plan')])
    await lift.open()
    await write('plan', 'P-9')
    expect(lift.sent).toEqual([])
    lift.arrange(GENERAL('note'))
    await heard()
    lift.numbers.add('P-9')
    const list = await listed()
    expect(list.textContent).toContain('Plan')
    expect(hasIn(COPY, list)).toBe(true)
    await click(buttonIn(SEEK, list))
    await later()
    expect(lift.sent.map(({ changes }) => changes)).toEqual([{ plan: { id: 'P-9' } }])
    expect(isAllSaved()).toBe(true)
  })

  it('and what is typed on the card does not fit it: it is named, and where it is put right', async () => {
    const lift = new ArrangedCard(server, [GENERAL('note', 'tower')], ['note', 'tower', 'shaft'])
    lift.numbers.add('T-2')
    lift.values['shaft'] = {
      ...{ items: [{ link: 'l', id: 'K-1', key: 'K-1', label: 'K-1' }], hasHidden: false },
    }
    const wrong = { fields: [{ path: 'shaft', code: 'link_mismatch' }] }
    const api = await lift.open({ [UPDATE]: fail(400, 'validation_failed', wrong) })
    await write('tower', 'T-2')
    expect(asked(api, UPDATE)).toBe(1)
    expect(refusedOnCard()).toBe('T-2')
    expect(why()).toContain('Kuyu, yazdığınız Kule ile uyuşmuyor.')
    expect(why()).toContain('Kuyu kartta gösterilmiyor; tabloda düzeltin.')
    expect(hasIn('Boşalt')).toBe(false)
  })
})

describe('the old value of a hidden one', () => {
  const OLD = 'Eski değeri yaz: Sır, eskisi'
  const history = async (inTable_: readonly ('note' | 'secret')[]): Promise<ArrangedCard> => {
    const lift = new ArrangedCard(server, [GENERAL('note')], inTable_)
    await lift.open()
    await toTab('Geçmiş')
    await later()
    expect(card().textContent).toContain('eskisi')
    return lift
  }

  it('is not to be written where the table has no column for it', async () => {
    await history(['note'])
    expect(hasIn(OLD)).toBe(false)
  })

  it('is written in the table where it has one', async () => {
    const lift = await history(['note', 'secret'])
    await click(buttonIn(OLD))
    await later()
    expect(lift.values['secret']).toBe('eskisi')
  })
})

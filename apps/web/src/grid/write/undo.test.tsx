import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installDialogDouble } from '../../test/dialog-double.ts'
import {
  all,
  cellAt,
  click,
  passHold,
  press,
  query,
  scrollBy,
  setupGrid,
} from '../test-support.tsx'
import { add, at as newAt, first, open as openRows, TOTAL, typeAt } from './test-new-rows.ts'
import {
  box,
  openWoods,
  placeOf,
  settle,
  standsAt,
  typeInto,
  type Woods,
  type WoodsOptions,
} from './test-table.tsx'

// "Undo" and "Redo" in the table (decision 0029, sections 1, 2 and 8): the keys, the two buttons, an open box, letters
// that wait for their cell, and what is said.

setupGrid()
installDialogDouble()
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
})
afterEach(() => {
  vi.useRealTimers()
})

const at = (row: number, name: string): HTMLElement => cellAt(row, placeOf(name))
const says = (row: number, name: string): string => at(row, name).textContent.trim()
const type = (value: string): void => {
  press(value.slice(0, 1))
  if (value.length > 1) typeInto(value)
}
const undo = (held: KeyboardEventInit = {}): KeyboardEvent => press('z', { ctrlKey: true, ...held })
const redo = (): KeyboardEvent => press('y', { ctrlKey: true })
const done = (): string => query('.undo-done').textContent
const failed = (): string => all('.undo-failed')[0]?.textContent ?? ''
const button = (name: 'Geri al' | 'Yinele' | 'Hücreye git'): HTMLButtonElement | undefined =>
  all('.write-status button').find((one) => one.textContent === name) as
    HTMLButtonElement | undefined
/** With the mouse, as the browser tells of it: the focus stays where it is. */
const pressButton = (name: 'Geri al' | 'Yinele' | 'Hücreye git'): void => {
  const found = button(name)
  if (found === undefined) throw new Error(`no ${name}`)
  const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
  act(() => {
    found.dispatchEvent(down)
  })
  if (!down.defaultPrevented)
    act(() => {
      found.focus()
    })
  click(found)
}
const written = async (row: number, name: string, value: string): Promise<void> => {
  click(at(row, name))
  type(value)
  press('Enter')
  await settle()
}

describe('the keys', () => {
  it('Enter has opened the next cell: untouched it is closed, and the one before is undone', async () => {
    await openWoods()
    await written(2, 'Boy', '7')
    expect(box()).not.toBeNull()
    expect(says(2, 'Boy')).toBe('7 m')
    const event = undo()
    expect(event.defaultPrevented).toBe(true)
    expect(box()).toBeNull()
    await settle()
    expect(says(2, 'Boy')).toBe('3 m')
    expect(done()).toBe('Geri alındı. 2, Boy: 7 m → 3 m')
    // nobody was moved, and the focus is in the table
    expect(standsAt()).toBe('A3 · Boy')
    redo()
    await settle()
    expect(says(2, 'Boy')).toBe('7 m')
    expect(done()).toBe('Yinelendi. 2, Boy: 3 m → 7 m')
    expect(standsAt()).toBe('A3 · Boy')
    // and typing goes on there
    type('9')
    press('Enter')
    await settle()
    expect(says(3, 'Boy')).toBe('9 m')
    expect(done()).toBe('')
  })

  it('in a box with something typed they are those of the browser, also with no letter left', async () => {
    const woods = await openWoods()
    await written(2, 'Boy', '7')
    typeInto('8')
    expect(undo().defaultPrevented).toBe(false)
    typeInto('')
    expect(undo().defaultPrevented).toBe(false)
    expect(redo().defaultPrevented).toBe(false)
    expect(box()?.value).toBe('')
    await settle()
    expect(woods.undone).toEqual([])
    press('Escape')
    undo()
    await settle()
    expect(woods.undone).toHaveLength(1)
  })

  it('E3: a text that could not be saved stays in the cell whose untouched box is closed', async () => {
    const woods = await openWoods({ values: () => ({ height: 3, planted: '2026-12-01' }) })
    click(at(3, 'Dikim tarihi'))
    type('31.31')
    press('Escape', {})
    click(at(3, 'Dikim tarihi'))
    type('31.31')
    press('Enter')
    press('Escape')
    await written(2, 'Dikim tarihi', '02.12.2026')
    expect(box()?.value).toBe('31.31')
    undo()
    await settle()
    expect(says(2, 'Dikim tarihi')).toBe('01.12.2026')
    expect(at(3, 'Dikim tarihi').textContent).toContain('31.31')
    // and so with the button
    await written(2, 'Dikim tarihi', '03.12.2026')
    pressButton('Geri al')
    await settle()
    expect(says(2, 'Dikim tarihi')).toBe('01.12.2026')
    expect(at(3, 'Dikim tarihi').textContent).toContain('31.31')
    expect(woods.undone).toHaveLength(2)
  })

  it.each([
    ['Ctrl+Shift+Z', { key: 'Z', ctrlKey: true, shiftKey: true }],
    ['Cmd+Shift+Z', { key: 'z', metaKey: true, shiftKey: true }],
  ])('%s does it again, and Cmd+Z undoes', async (_name, { key, ...keys }) => {
    await openWoods()
    await written(2, 'Boy', '7')
    press('z', { metaKey: true })
    await settle()
    expect(says(2, 'Boy')).toBe('3 m')
    press(key, keys)
    await settle()
    expect(says(2, 'Boy')).toBe('7 m')
  })

  it('held down it is one press; with Alt it is none', async () => {
    const woods = await openWoods()
    await written(2, 'Boy', '7')
    await written(3, 'Boy', '8')
    undo()
    for (let i = 0; i < 5; i += 1) undo({ repeat: true })
    undo({ altKey: true })
    await settle()
    expect(woods.undone).toHaveLength(1)
    expect([says(2, 'Boy'), says(3, 'Boy')]).toEqual(['7 m', '3 m'])
  })

  it('one press is one step, the last first, and nothing is left at the end', async () => {
    await openWoods()
    await written(2, 'Boy', '7')
    click(at(2, 'Boy'))
    press('Delete')
    await settle()
    expect(says(2, 'Boy')).toBe('')
    undo()
    await settle()
    expect(says(2, 'Boy')).toBe('7 m')
    expect(done()).toBe('Geri alındı. 2, Boy: boş → 7 m')
    undo()
    undo()
    await settle()
    expect(says(2, 'Boy')).toBe('3 m')
    undo()
    expect(failed()).toBe(
      'Bu tabloda geri alınacak değişikliğiniz yok. Eski değişiklikler satırın geçmişindedir.',
    )
    expect(button('Geri al')).toBeUndefined()
  })

  it('on a heading, and on no cell, they are heard too', async () => {
    await openWoods()
    await written(2, 'Boy', '7')
    press('Escape')
    click(query('[role="columnheader"]'))
    undo()
    await settle()
    expect(says(2, 'Boy')).toBe('3 m')
  })
})

describe('the buttons', () => {
  it('are there when there is something to do, with their keys in the name', async () => {
    await openWoods()
    expect([button('Geri al'), button('Yinele')]).toEqual([undefined, undefined])
    await written(2, 'Boy', '7')
    expect(button('Geri al')?.getAttribute('aria-label')).toBe('Geri al, Ctrl+Z')
    pressButton('Geri al')
    await settle()
    expect(says(2, 'Boy')).toBe('3 m')
    expect(document.activeElement?.closest('[role="gridcell"]')).not.toBeNull()
    expect(button('Yinele')?.getAttribute('aria-label')).toBe('Yinele, Ctrl+Y')
    pressButton('Yinele')
    await settle()
    expect(says(2, 'Boy')).toBe('7 m')
  })

  it('"Undo" with something in the box leaves that, and nothing else changes', async () => {
    const woods = await openWoods()
    await written(2, 'Boy', '7')
    typeInto('99')
    pressButton('Geri al')
    await settle()
    expect(box()).toBeNull()
    expect([says(2, 'Boy'), says(3, 'Boy')]).toEqual(['7 m', '3 m'])
    expect(woods.undone).toEqual([])
    expect(standsAt()).toBe('A3 · Boy')
    expect(button('Yinele')).toBeUndefined()
    pressButton('Geri al')
    await settle()
    expect(says(2, 'Boy')).toBe('3 m')
  })

  it('"Redo" with something in the box does nothing, and says why', async () => {
    const woods = await openWoods()
    await written(2, 'Boy', '7')
    undo()
    await settle()
    press('F2')
    typeInto('99')
    pressButton('Yinele')
    expect(box()?.value).toBe('99')
    expect(query('.write-hint').textContent).toBe(
      'Önce açık hücredeki yazınızı Enter ile bitirin ya da Esc ile bırakın.',
    )
    expect(woods.undone).toHaveLength(1)
  })

  it('with the keyboard: the focus does not go with the button', async () => {
    await openWoods()
    await written(2, 'Boy', '7')
    press('Escape')
    const found = button('Geri al')
    act(() => {
      found?.focus()
    })
    click(found as Element)
    await settle()
    expect(button('Geri al')).toBeUndefined()
    expect(standsAt()).toBe('A3 · Boy')
  })
})

describe('letters that wait for their cell', () => {
  const beforeKit = async (): Promise<Woods> => {
    const woods = await openWoods({ total: 400 })
    await written(2, 'Boy', '7')
    press('Escape')
    woods.kitGoes()
    return woods
  }
  it('are let go of as with Esc: the last cell of them, and the person stays', async () => {
    const woods = await beforeKit()
    press('1')
    expect(query('.grid-active').textContent).toContain('1')
    undo()
    expect(query('.grid-active').textContent).not.toContain('1')
    woods.kitComes()
    expect(woods.undone).toEqual([])
    // with none the table hears it
    undo()
    await settle()
    expect(woods.undone).toHaveLength(1)
  })

  it('are not lost by a redo', async () => {
    const woods = await beforeKit()
    press('1')
    redo()
    expect(woods.undone).toHaveLength(0)
    expect(query('.grid-active').textContent).toContain('1')
  })
})

describe('what is said and shown', () => {
  it('the cell is marked until something else is done, not by colour alone', async () => {
    await openWoods()
    await written(2, 'Boy', '7')
    undo()
    expect(done()).toBe('Geri alınıyor')
    await settle()
    expect(at(2, 'Boy').classList).toContain('is-undone')
    await written(5, 'Boy', '9')
    expect(at(2, 'Boy').classList).not.toContain('is-undone')
  })

  it('somebody else has changed it: theirs stays, and both are said', async () => {
    const woods = await openWoods()
    await written(2, 'Boy', '7')
    await written(4, 'Boy', '8')
    woods.byOther(4, { height: 11 })
    undo()
    undo()
    await settle()
    expect(says(4, 'Boy')).toBe('11 m')
    expect(says(2, 'Boy')).toBe('7 m')
    expect(failed()).toBe(
      'Geri alınmadı. 4, Boy: siz yazdıktan sonra değişti, şimdi 11 m. Sonraki basışınız da işlenmedi.',
    )
    expect(query('.undo-failed').getAttribute('role')).toBe('alert')
    expect(at(4, 'Boy').classList).toContain('is-undone')
  })

  it('without a connection it says that it waits', async () => {
    const woods = await openWoods()
    await written(2, 'Boy', '7')
    woods.answer = { code: 'network_error' }
    undo()
    await settle()
    expect(done()).toBe('Bağlantı yok: geri alma bekliyor')
    expect(at(2, 'Boy').classList).toContain('is-waiting')
    expect(says(2, 'Boy')).toBe('7 m')
    woods.answer = null
    await act(() => woods.clock.pass(20_000))
    expect(done()).toBe('Geri alındı. 2, Boy: 7 m → 3 m')
  })

  it('Delete on a cell that looks empty, while its value is on the way back: it is empty in the end', async () => {
    const woods = await openWoods()
    click(at(2, 'Boy'))
    press('Delete')
    await settle()
    woods.answer = { code: 'service_busy', retryAfterSeconds: 2 }
    undo()
    await settle()
    woods.answer = null
    press('Delete')
    await act(() => woods.clock.pass(5_000))
    await settle()
    expect(says(2, 'Boy')).toBe('')
    expect(woods.rowAtServer(2).values['height']).toBeNull()
    expect(woods.undone).toHaveLength(2)
  })

  // Decision 0030: with another day a rule of the server empties the height.
  const ruled = {
    values: () => ({ height: 3, planted: '2026-12-01' }),
    applied: (changes: object) =>
      'planted' in changes ? { height: null, ...changes } : { ...changes },
  }
  it('a cell that a rule has written goes back beside it, and only what was typed is named', async () => {
    await openWoods(ruled)
    await written(2, 'Dikim tarihi', '05.12.2026')
    expect(says(2, 'Boy')).toBe('')
    undo()
    await settle()
    expect([says(2, 'Dikim tarihi'), says(2, 'Boy')]).toEqual(['01.12.2026', '3 m'])
    expect(done()).toBe('Geri alındı. 2, Dikim tarihi: 05.12.2026 → 01.12.2026')
    const isMarked = (name: string): boolean => at(2, name).classList.contains('is-undone')
    expect([isMarked('Dikim tarihi'), isMarked('Boy')]).toEqual([true, false])
    redo()
    await settle()
    expect([says(2, 'Dikim tarihi'), says(2, 'Boy')]).toEqual(['05.12.2026', ''])
  })

  it('and Delete on it while that is on its way: it is empty in the end', async () => {
    const woods = await openWoods(ruled)
    await written(2, 'Dikim tarihi', '05.12.2026')
    woods.answer = { code: 'service_busy', retryAfterSeconds: 2 }
    undo()
    await settle()
    woods.answer = null
    click(at(2, 'Boy'))
    press('Delete')
    await act(() => woods.clock.pass(5_000))
    await settle()
    expect([says(2, 'Dikim tarihi'), says(2, 'Boy')]).toEqual(['01.12.2026', ''])
    expect(woods.rowAtServer(2).values['height']).toBeNull()
  })

  it('out of sight there is a way to it, and the person goes only when they press it', async () => {
    await openWoods({ total: 400 })
    await written(2, 'Boy', '7')
    press('Escape')
    expect(button('Hücreye git')).toBeUndefined()
    press('PageDown')
    press('PageDown')
    press('PageDown')
    const stood = standsAt()
    undo()
    await settle()
    expect(standsAt()).toBe(stood)
    pressButton('Hücreye git')
    await settle()
    expect(standsAt()).toBe('A2 · Boy')
  })

  it('in English as well', async () => {
    await openWoods({ locale: 'en' })
    click(cellAt(2, 4))
    press('7')
    press('Enter')
    await settle()
    undo()
    await settle()
    expect(done()).toMatch(/^Undone\. 2, /)
    expect(all('.undo-button').map((one) => one.getAttribute('aria-label'))).toEqual([
      'Redo, Ctrl+Y',
    ])
  })
})

describe('a new row that is not saved', () => {
  it('E4: nothing of it is taken back, and the drawing of the row before does not come again', async () => {
    const woods = await openRows()
    await first(woods)
    add()
    typeAt(1, 'Ağaç no', 'W08')
    press('Tab')
    typeAt(1, 'Bölge', 'B-2')
    press('Tab')
    press('Escape')
    const before = newAt(1, 'Bölge').textContent
    undo()
    expect(failed()).toBe(
      'Bu satır henüz kaydedilmedi. Hücrenin üstüne yazın ya da “Satırdan vazgeç” düğmesine basın.',
    )
    expect(newAt(1, 'Bölge').textContent).toBe(before)
    // from elsewhere, its opening on the way, it is named, and there is a way back
    woods.answer = 'hold'
    scrollBy({ top: 0 })
    click(cellAt(3, placeOf('Boy')))
    await settle()
    undo()
    expect(failed()).toBe('W08 satırı henüz kaydedilmedi.')
    expect(button('Hücreye git')).toBeDefined()
    expect(woods.undone).toEqual([])
    expect(TOTAL).toBe(30)
  })

  it('in which only a name was typed, that has been looked up since, is a step as well', async () => {
    const woods = await openRows()
    click(cellAt(3, placeOf('Boy')))
    type('9')
    press('Enter')
    press('Escape')
    await settle()
    add()
    press('Escape')
    typeAt(0, 'Bölge', 'B-1')
    press('Tab')
    press('Escape')
    await settle()
    undo()
    await settle()
    expect(failed()).toMatch(/^Bu satır henüz kaydedilmedi\./)
    expect(woods.undone).toEqual([])
  })

  it('that nobody has touched is no step', async () => {
    const woods = await openRows()
    click(cellAt(3, placeOf('Boy')))
    type('9')
    press('Enter')
    press('Escape')
    await settle()
    add()
    press('Escape')
    expect(all('.grid-row.is-new')).toHaveLength(1)
    undo()
    await settle()
    expect(woods.undone).toHaveLength(1)
  })
})

/** W07 is saved, and they stand in the list. */
async function openedOne(options: WoodsOptions = {}): Promise<Woods> {
  const woods = await openRows(options)
  await first(woods)
  scrollBy({ top: 0 })
  click(cellAt(5, placeOf('Boy')))
  await settle()
  expect(woods.opened).toHaveLength(1)
  return woods
}
const dialog = (): HTMLElement | null => document.querySelector<HTMLElement>('dialog[open]')
const said = (): string => dialog()?.textContent ?? ''
const answer = (name: 'Kaydı sil' | 'Vazgeç'): void => {
  const found = all('dialog[open] button').find((one) => one.textContent === name)
  if (found === undefined) throw new Error(`no ${name}`)
  passHold()
  click(found)
}

describe('the opening of a row taken back', () => {
  it('asks at once, the focus on what changes nothing; and "no" changes nothing', async () => {
    const woods = await openedOne()
    undo()
    expect(said()).toContain('W07 silinsin mi?')
    expect(said()).toContain('Son yaptığınız, W07 satırını açmaktı.')
    expect(said()).toContain('hücreye gidip üstüne yazın.')
    expect(said()).not.toContain('geri getire')
    expect(document.activeElement?.textContent).toBe('Vazgeç')
    // neither letters nor the key once more answer it
    press('9')
    undo()
    await settle()
    expect([woods.undone, box()]).toEqual([[], null])
    answer('Vazgeç')
    await settle()
    expect([dialog(), woods.undone, woods.moves, failed(), done()]).toEqual([null, [], [], '', ''])
    // in the table again, on the cell they stood on
    expect(standsAt()).toBe('A5 · Boy')
    press('Escape')
  })

  it('another question in its place begins anew: no press is taken that was meant for the one before', async () => {
    const woods = await openedOne()
    undo()
    passHold()
    // Both before anything is drawn: the window does not go between the two.
    act(() => {
      dialog()?.dispatchEvent(new Event('cancel', { cancelable: true }))
      const keys = { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }
      at(5, 'Boy').dispatchEvent(new KeyboardEvent('keydown', keys))
    })
    expect(said()).toContain('W07 silinsin mi?')
    click(
      all('dialog[open] button').find((one) => one.textContent === 'Kaydı sil') ?? document.body,
    )
    await settle()
    expect([woods.undone, dialog() === null]).toEqual([[], false])
  })

  it('"yes": the row is pale and says so, nothing is typed into it, and redo brings it back', async () => {
    const woods = await openedOne()
    undo()
    answer('Kaydı sil')
    expect(standsAt()).toBe('A5 · Boy')
    await settle()
    expect(woods.moves).toEqual([expect.stringMatching(/ deleted$/)])
    scrollBy({ top: 10_000 })
    expect(done()).toBe('Geri alındı. W07 satırı silindi.')
    const row = (): HTMLElement => query('.grid-row.is-new')
    expect(row().classList).toContain('is-deleted')
    expect(newAt(0, 'Ağaç no').textContent).toBe('W07 Silindi')
    // counted with the others no more
    expect(query('.grid-count').textContent).toBe('30 kayıt')
    click(newAt(0, 'Boy'))
    press('9')
    expect(box()).toBeNull()
    redo()
    await settle()
    expect(done()).toBe('Yinelendi. W07 satırı geri geldi.')
    expect(dialog()).toBeNull()
    expect(row().classList).not.toContain('is-deleted')
    expect(query('.grid-count').textContent).toBe('31 kayıt (1 yeni)')
    click(newAt(0, 'Boy'))
    press('9')
    expect(box()?.value).toBe('9')
    press('Enter')
    await settle()
    expect(woods.sent).toHaveLength(1)
    expect(newAt(0, 'Boy').textContent).toBe('9 m')
  })

  it('without a connection it goes later: what they type into it by then is told, and they are in no cell', async () => {
    const woods = await openedOne()
    woods.answer = { code: 'network_error' }
    undo()
    answer('Kaydı sil')
    await settle()
    scrollBy({ top: 10_000 })
    click(newAt(0, 'Boy'))
    type('99')
    expect(box()?.value).toBe('99')
    woods.answer = null
    await act(() => woods.clock.pass(20_000))
    await settle()
    expect(woods.moves).toEqual([`${woods.opened[0]?.id ?? ''} deleted`])
    expect(box()).toBeNull()
    expect(document.activeElement?.closest('[role="gridcell"]')).toBeNull()
    expect(woods.writes.seen().problems).toMatchObject([
      { trouble: { code: 'left_open' }, cells: [{ text: '99' }] },
    ])
  })

  it('whoever may not delete is told that it is for good, and there is no "Yinele"', async () => {
    const woods = await openedOne({ canDelete: false })
    undo()
    expect(said()).toContain('Silineni kendiniz geri getiremezsiniz.')
    answer('Kaydı sil')
    await settle()
    expect(woods.moves).toHaveLength(1)
    expect(button('Yinele')).toBeUndefined()
  })

  it('while its opening has no answer: asked now, and no window opens under what they type', async () => {
    let letGo = (): void => undefined
    const held = new Promise<void>((resolve) => {
      letGo = resolve
    })
    const woods = await openedOne({ beforeNew: () => held })
    undo()
    expect(said()).toContain('W07 silinsin mi?')
    expect(said()).toContain('Silineni geri getiremeyebilirsiniz.')
    answer('Kaydı sil')
    expect(done()).toBe('Geri alınıyor')
    press('4')
    typeInto('42')
    letGo()
    await settle()
    expect([dialog(), box()?.value]).toEqual([null, '42'])
    expect(woods.moves).toHaveLength(1)
    press('Enter')
    await settle()
    expect(says(5, 'Boy')).toBe('42 m')
  })

  it('by the button too; and they are in the table after it', async () => {
    const woods = await openedOne()
    pressButton('Geri al')
    expect(woods.undone).toEqual([])
    answer('Kaydı sil')
    await settle()
    expect([woods.moves.length, standsAt()]).toEqual([1, 'A5 · Boy'])
  })

  it('a page that is drawn anew asks nothing by itself', async () => {
    const woods = await openedOne()
    undo()
    act(() => {
      woods.kitGoes()
    })
    expect(dialog()).toBeNull()
    act(() => {
      woods.kitComes()
    })
    expect(dialog()).toBeNull()
    expect(woods.writes.seen().undoIn(woods.writes.view.id).question).toBeNull()
    expect(woods.undone).toEqual([])
  })

  it('the next row takes nothing from one that is deleted, not even its number', async () => {
    const woods = await openedOne()
    undo()
    answer('Kaydı sil')
    await settle()
    add()
    expect(newAt(1, 'Tür').textContent).toBe('')
    press('Escape')
    expect(newAt(1, 'Ağaç no').textContent).not.toBe('W08')
    expect(woods.opened).toHaveLength(1)
  })

  it('back after the list was read without it, it stands under the list', async () => {
    const woods = await openedOne()
    undo()
    answer('Kaydı sil')
    await settle()
    await woods.list(TOTAL, (row) => row)
    expect(all('.grid-row.is-new')).toHaveLength(0)
    redo()
    await settle()
    scrollBy({ top: 10_000 })
    expect(newAt(0, 'Ağaç no').textContent).toContain('W07')
    await woods.list(TOTAL, (row) => row)
    expect(all('.grid-row.is-new')).toHaveLength(0)
  })
})

// Decision 0023, NK-3: the window itself comes later; what the queue is told by it shows in the table already.
it('a row that a window has deleted is pale; undo brings it back and marks it, and redo asks', async () => {
  const woods = await openWoods()
  const row = (): HTMLElement => {
    const found = at(2, 'Boy').closest<HTMLElement>('.grid-row')
    if (found === null) throw new Error('no row')
    return found
  }
  const isMarked = (): boolean => row().querySelector('.is-undone') !== null
  await written(3, 'Boy', '7')
  press('Escape')
  woods.deletedInWindow(2)
  expect(row().classList).toContain('is-deleted')
  click(at(2, 'Boy'))
  press('9')
  expect([box(), isMarked()]).toEqual([null, false])
  undo()
  await settle()
  expect(done()).toBe('Geri alındı. 2 satırı geri geldi.')
  expect([row().classList.contains('is-deleted'), isMarked()]).toEqual([false, true])
  expect(says(3, 'Boy')).toBe('7 m')
  redo()
  expect(dialog()).not.toBeNull()
  answer('Vazgeç')
  await settle()
  expect(woods.moves).toHaveLength(2)
  press('9')
  expect(box()?.value).toBe('9')
  press('Escape')
})

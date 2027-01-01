import { act } from 'react'
import { describe, expect, it } from 'vitest'
import { installDialogDouble } from '../../test/dialog-double.ts'
import { all, cellAt, click, press, query, setupGrid, text } from '../test-support.tsx'
import type { GridRow } from '../types.ts'
import { NAMELESS } from './test-writes.ts'
import {
  box,
  noTrees,
  openWoods,
  placeOf,
  settle,
  standsAt,
  typeInto,
  type Woods,
} from './test-table.tsx'

// Typing into cells (decision 0024, section 1), key by key.

setupGrid()
installDialogDouble()

const at = (row: number, name: string): HTMLElement => cellAt(row, placeOf(name))
const changes = ({ sent }: Woods): readonly unknown[] =>
  sent.map((one) => [one.record, one.changes])
/** Types from a cell that is not open, as a person does: the first letter opens it. */
const type = (value: string): void => {
  press(value.slice(0, 1))
  if (value.length > 1) typeInto(value)
}

describe('opening a cell', () => {
  it('a letter writes over what stands there; the letter is in the box', async () => {
    await openWoods()
    click(at(2, 'Boy'))
    expect(press('7').defaultPrevented).toBe(true)
    expect(box()?.value).toBe('7')
    expect(document.activeElement).toBe(box())
  })

  it.each(['F2', 'Enter'])('%s changes what stands there, the caret at its end', async (key) => {
    await openWoods()
    click(at(2, 'Boy'))
    press(key)
    expect(box()?.value).toBe('3')
    expect(box()?.selectionStart).toBe(1)
  })

  it('a double click opens it, and a second touch, but not a second click', async () => {
    await openWoods()
    const cell = at(2, 'Boy')
    click(cell)
    click(cell)
    expect(box()).toBeNull()
    act(() => {
      cell.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    })
    expect(box()?.value).toBe('3')
    press('Escape')
    const tap = (): void => {
      act(() => {
        const event = new MouseEvent('pointerdown', { bubbles: true })
        cell.dispatchEvent(Object.assign(event, { pointerType: 'touch' }))
      })
      click(cell)
    }
    click(at(3, 'Boy'))
    tap()
    expect(box()).toBeNull()
    tap()
    expect(box()?.closest('dialog')).not.toBeNull()
  })

  it('AltGr writes its letter; Ctrl and Alt alone write none', async () => {
    await openWoods()
    click(at(2, 'Son sütun'))
    press('c', { ctrlKey: true })
    press('x', { altKey: true })
    press('v', { metaKey: true })
    expect(box()).toBeNull()
    const event = new KeyboardEvent('keydown', {
      ...{ key: '@', ctrlKey: true, altKey: true, bubbles: true, modifierAltGraph: true },
    })
    act(() => {
      document.activeElement?.dispatchEvent(event)
    })
    expect(box()?.value).toBe('@')
  })

  it('the space bar empties nothing by accident; on a list it opens it', async () => {
    const woods = await openWoods({ values: () => ({ last: 'x', species: 'oak' }) })
    click(at(2, 'Son sütun'))
    press(' ')
    expect(box()).toBeNull()
    click(at(2, 'Tür'))
    press(' ')
    expect(box()?.value).toBe('Meşe')
    expect(woods.sent).toHaveLength(0)
  })
})

describe('leaving a cell', () => {
  it('Enter writes and goes down, and on with typing; Shift goes up', async () => {
    const woods = await openWoods()
    click(at(2, 'Boy'))
    type('7,5')
    press('Enter')
    expect(standsAt()).toBe('A3 · Boy')
    expect(box()?.value).toBe('3')
    // All of it is chosen: the next letter writes over it.
    expect([box()?.selectionStart, box()?.selectionEnd]).toEqual([0, 1])
    typeInto('8')
    press('Enter', { shiftKey: true })
    expect(standsAt()).toBe('A2 · Boy')
    await settle()
    expect(changes(woods)).toEqual([
      ['tree-2', { height: 7.5 }],
      ['tree-3', { height: 8 }],
    ])
    press('Escape')
    expect(at(2, 'Boy').textContent).toBe('7,5 m')
  })

  it('Tab goes to the next one that can be written, over the others; Enter back to where it began', async () => {
    const woods = await openWoods({
      writable: (n) => (n === 2 ? ['height', 'note', 'last'] : ['height', 'planted', 'note']),
    })
    click(at(2, 'Boy'))
    type('4')
    // "Dikim tarihi" is closed in this row; the soil of the grove in every one.
    press('Tab')
    expect(standsAt()).toBe('A2 · Açıklama')
    typeInto('eski')
    press('Enter')
    expect(standsAt()).toBe('A3 · Boy')
    typeInto('5')
    press('Tab')
    expect(standsAt()).toBe('A3 · Dikim tarihi')
    press('Tab', { shiftKey: true })
    expect(standsAt()).toBe('A3 · Boy')
    await settle()
    expect(changes(woods)).toEqual([
      ['tree-2', { height: 4 }],
      ['tree-3', { height: 5 }],
      ['tree-2', { note: 'eski' }],
    ])
  })

  it('the keyboard is not held: after the last cell, and after Esc, Tab leads out of the table', async () => {
    await openWoods()
    click(at(2, 'Kuşlar'))
    press('F2')
    press('Tab')
    expect(box()).toBeNull()
    expect(standsAt()).toBe('A2 · Kuşlar')
    expect(press('Tab').defaultPrevented).toBe(false)
    click(at(2, 'Boy'))
    type('4')
    press('Escape')
    expect(standsAt()).toBe('A2 · Boy')
    expect(press('Tab').defaultPrevented).toBe(false)
  })

  it('an arrow writes and goes on while typing, and moves in the text while changing', async () => {
    const woods = await openWoods()
    click(at(2, 'Boy'))
    type('4')
    press('ArrowRight')
    expect([standsAt(), box()]).toEqual(['A2 · Dikim tarihi', null])
    click(at(2, 'Boy'))
    press('F2')
    typeInto('45')
    expect(press('ArrowLeft').defaultPrevented).toBe(false)
    expect(box()?.value).toBe('45')
    press('Escape')
    // F2 while typing: from now on the text is changed.
    type('6')
    press('F2')
    press('ArrowLeft')
    expect(box()?.value).toBe('6')
    press('Escape')
    await settle()
    expect(changes(woods)).toEqual([['tree-2', { height: 4 }]])
  })

  it('Esc writes nothing, and what stood there is there again', async () => {
    const woods = await openWoods()
    click(at(2, 'Boy'))
    type('99')
    press('Escape')
    await settle()
    expect(at(2, 'Boy').textContent).toBe('3 m')
    expect([woods.sent.length, woods.stores.unsaved()]).toEqual([0, 0])
  })

  it('a press elsewhere writes; another window does not', async () => {
    const woods = await openWoods()
    click(at(2, 'Boy'))
    type('4')
    // The window lost the focus, the box did not.
    act(() => {
      box()?.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    })
    expect(box()?.value).toBe('4')
    act(() => {
      query('#before').focus()
    })
    expect(box()).toBeNull()
    expect(document.activeElement).toBe(query('#before'))
    await settle()
    expect(changes(woods)).toEqual([['tree-2', { height: 4 }]])
  })

  it('one that was only looked at sends nothing, nor does the value that stands there', async () => {
    const woods = await openWoods()
    click(at(2, 'Boy'))
    press('F2')
    press('Enter')
    typeInto('3')
    press('Enter')
    press('Escape')
    await settle()
    expect(woods.sent).toHaveLength(0)
    expect(woods.stores.unsaved()).toBe(0)
  })

  it('nor is a value refused that nobody has touched, though it would not be taken now', async () => {
    const woods = await openWoods({ values: () => ({ height: 7.125 }) })
    click(at(2, 'Boy'))
    press('F2')
    expect(box()?.value).toBe('7,125')
    press('Enter')
    press('Escape')
    await settle()
    expect([woods.stores.unsaved(), at(2, 'Boy').textContent]).toEqual([0, '7,125 m'])
  })

  it('at the last row Enter writes and stays', async () => {
    const woods = await openWoods({ total: 3 })
    click(at(2, 'Boy'))
    type('4')
    press('Enter')
    expect([standsAt(), box()]).toEqual(['A2 · Boy', null])
    await settle()
    expect(woods.sent).toHaveLength(1)
  })

  it('four columns of ten rows are filled with the keyboard alone', async () => {
    const woods = await openWoods({ writable: () => ['height', 'planted', 'note', 'last'] })
    click(at(0, 'Boy'))
    press('F2')
    for (let n = 0; n < 10; n += 1) {
      typeInto(String(n + 10))
      press('Tab')
      typeInto('5.12')
      press('Tab')
      typeInto(`not ${String(n)}`)
      press('Tab')
      typeInto(`son ${String(n)}`)
      press('Enter')
    }
    expect(standsAt()).toBe('A10 · Boy')
    press('Escape')
    await settle()
    for (let n = 0; n < 10; n += 1)
      expect(woods.rowAtServer(n).values).toMatchObject({
        ...{ height: n + 10, planted: '2026-12-05', note: `not ${String(n)}` },
        last: `son ${String(n)}`,
      })
    expect(woods.sent).toHaveLength(40)
  })
})

describe('Delete', () => {
  it('empties the cell; one that may not be empty says so and stays', async () => {
    const woods = await openWoods()
    click(at(2, 'Boy'))
    press('Delete')
    await settle()
    expect([at(2, 'Boy').textContent, changes(woods)]).toEqual(['', [['tree-2', { height: null }]]])
    press('Backspace')
    click(at(2, 'Ağaç no'))
    press('Delete')
    await settle()
    expect(woods.sent).toHaveLength(1)
    expect(at(2, 'Ağaç no').textContent).toBe('A2')
    expect(text('.write-hint')).toBe('Bu hücre boş bırakılamaz.')
  })
})

describe('kinds of cells', () => {
  it('a day is written with its year, and today with Ctrl and ;', async () => {
    const woods = await openWoods()
    click(at(2, 'Dikim tarihi'))
    type('5.12')
    press('Enter')
    press(';', { ctrlKey: true })
    expect(box()?.value).toBe('24.12.2026')
    press('Enter')
    press('Escape')
    await settle()
    expect(at(2, 'Dikim tarihi').textContent).toBe('05.12.2026')
    expect(changes(woods)).toEqual([
      ['tree-2', { planted: '2026-12-05' }],
      ['tree-3', { planted: '2026-12-24' }],
    ])
  })

  it('a day after today is written and marked: why is said on the cell', async () => {
    await openWoods()
    click(at(2, 'Dikim tarihi'))
    type('15.01')
    press('ArrowUp')
    await settle()
    expect(at(2, 'Dikim tarihi').className).toContain('is-warned')
    expect(at(2, 'Dikim tarihi').textContent).toBe('15.01.2027')
    press('ArrowDown')
    expect(text('.write-hint')).toBe('Bu tarih bugünden sonra. Yanlış yazdıysanız düzeltin.')
  })

  it('the mark goes once somebody has said that the day is right, and another such day has it', async () => {
    const kept = noTrees()
    const right = [{ path: 'planted', rule: '$ahead', mayApprove: true as const }]
    const tree = (): GridRow => {
      const found = kept.trees.get(2)
      if (found === undefined) throw new Error('there is no such tree')
      return found
    }
    const judgeDoubt = (): Promise<never> => {
      kept.trees.set(2, { ...tree(), version: tree().version + 1, approved: right })
      const data = { operationId: 'op-right', record: tree(), warnings: [] }
      return Promise.resolve({ ok: true, data } as never)
    }
    const woods = await openWoods({ kept, names: { ...NAMELESS, judgeDoubt } })
    click(at(2, 'Dikim tarihi'))
    type('15.01')
    press('ArrowUp')
    await settle()
    act(() => {
      woods.writes.judge(tree(), { path: 'planted', rule: '$ahead' }, true)
    })
    await settle()
    expect(at(2, 'Dikim tarihi').textContent).toBe('15.01.2027')
    expect(at(2, 'Dikim tarihi').className).not.toContain('is-warned')
    press('ArrowDown')
    expect(text('.write-hint')).not.toContain('bugünden sonra')
    type('16.01')
    press('ArrowUp')
    await settle()
    expect(at(2, 'Dikim tarihi').className).toContain('is-warned')
  })

  it('a day after today of something that is only planned is not marked', async () => {
    const woods = await openWoods()
    click(at(2, 'Bakım günü'))
    type('15.01')
    press('ArrowUp')
    await settle()
    expect(changes(woods)).toEqual([['tree-2', { care_day: '2027-01-15' }]])
    expect(at(2, 'Bakım günü').className).not.toContain('is-warned')
    press('ArrowDown')
    expect(document.querySelector('.write-hint')?.textContent).toBe('')
  })

  it('a long text takes lines with Alt and Enter', async () => {
    const woods = await openWoods()
    click(at(2, 'Açıklama'))
    type('bir')
    press('Enter', { altKey: true })
    typeInto(`${box()?.value ?? ''}iki`)
    press('Enter')
    press('Escape')
    await settle()
    expect(changes(woods)).toEqual([['tree-2', { note: 'bir\niki' }]])
  })

  const options = (): readonly string[] =>
    all('[role="option"]').map((one) => `${one.className === '' ? '' : '>'}${one.textContent}`)

  it('a choice shows what fits the text; Enter takes what is marked', async () => {
    const woods = await openWoods({ values: () => ({ species: 'oak' }) })
    click(at(2, 'Tür'))
    press('F2')
    expect([box()?.value, options()]).toEqual(['Meşe', ['>Meşe', 'Çam']])
    press('ArrowDown')
    expect(options()).toEqual(['Meşe', '>Çam'])
    expect(document.getElementById(box()?.getAttribute('aria-activedescendant') ?? '')).toBe(
      all('[role="option"]')[1],
    )
    press('Enter')
    typeInto('ç')
    expect(options()).toEqual(['>Çam'])
    press('Tab')
    press('Escape')
    await settle()
    expect(changes(woods)).toEqual([
      ['tree-2', { species: 'pine' }],
      ['tree-3', { species: 'pine' }],
    ])
  })

  it('a beginning is not chosen by going elsewhere, and what fits nothing is refused', async () => {
    const woods = await openWoods()
    click(at(2, 'Tür'))
    type('ç')
    act(() => {
      query('#before').focus()
    })
    click(at(3, 'Tür'))
    type('söğüt')
    expect(options()).toEqual([])
    press('Enter')
    press('Escape')
    await settle()
    expect(woods.sent).toHaveLength(0)
    expect(at(2, 'Tür').textContent).toBe('ç')
    expect(at(3, 'Tür').textContent).toBe('söğüt')
    expect(text('.write-problems')).toBe('2 hücre kaydedilmedi')
  })

  it('a press on an option writes it; the box keeps the focus while the list is pressed', async () => {
    const woods = await openWoods()
    click(at(2, 'Tür'))
    press('F2')
    const option = all('[role="option"]')[1]
    if (option === undefined) throw new Error('no option')
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    act(() => {
      option.dispatchEvent(down)
    })
    expect(down.defaultPrevented).toBe(true)
    click(option)
    expect([standsAt(), box()]).toEqual(['A2 · Tür', null])
    await settle()
    expect(changes(woods)).toEqual([['tree-2', { species: 'pine' }]])
  })

  it('yes and no are a list too', async () => {
    const woods = await openWoods()
    click(at(2, 'Kesildi'))
    type('e')
    expect(options()).toEqual(['>Evet'])
    press('Enter')
    typeInto('0')
    press('Enter')
    press('Escape')
    await settle()
    expect(changes(woods)).toEqual([
      ['tree-2', { felled: true }],
      ['tree-3', { felled: false }],
    ])
    expect(at(2, 'Kesildi').textContent).toBe('Evet')
  })

  it('of several each is ticked with the space bar; one out of use is not offered', async () => {
    const woods = await openWoods({ values: () => ({ birds: ['owl'] }) })
    click(at(2, 'Kuşlar'))
    press('F2')
    expect(all('[role="option"]').map((one) => one.getAttribute('aria-selected'))).toEqual([
      ...['true', 'false', 'false'],
    ])
    press('ArrowDown')
    press('ArrowDown')
    press(' ')
    expect(box()?.value).toBe('Baykuş; Alakarga')
    // Typed after them: it narrows the list, and the others stay ticked.
    typeInto('Baykuş; Alakarga; baş')
    expect(options()).toEqual(['Baştankara'])
    press('ArrowDown')
    press(' ')
    expect(box()?.value).toBe('Baykuş; Alakarga; Baştankara')
    press('Enter')
    press('Escape')
    await settle()
    expect(changes(woods)).toEqual([['tree-2', { birds: ['owl', 'jay', 'tit'] }]])
  })
})

describe('cells that cannot be written', () => {
  it('are grey, are said to be so, and open for nothing', async () => {
    const woods = await openWoods({ writable: (n) => (n === 2 ? ['note'] : ['height', 'note']) })
    const locked = at(2, 'Boy')
    expect(locked.className).toContain('is-locked')
    expect(locked.getAttribute('aria-readonly')).toBe('true')
    expect(at(3, 'Boy').className).not.toContain('is-locked')
    expect(at(3, 'Boy').getAttribute('aria-readonly')).toBeNull()
    click(locked)
    for (const key of ['7', 'F2', 'Enter', 'Delete']) press(key)
    expect(box()).toBeNull()
    expect(text('.write-hint')).toBe('Bu hücreye yazamazsınız.')
    press('ArrowDown')
    expect(text('.write-hint')).toBe('')
    expect(woods.sent).toHaveLength(0)
  })

  it('one whose links say something themselves is not grey, and says why it is not changed', async () => {
    await openWoods({ writable: () => ['owner', 'height'] })
    const cell = at(2, 'Sahibi')
    expect(cell.className).not.toContain('is-locked')
    expect(cell.getAttribute('aria-readonly')).toBe('true')
    click(cell)
    press('K')
    expect(box()).toBeNull()
    expect(text('.write-hint')).toBe(
      'Bu hücredeki kayıtların yanında ek bilgi de duruyor. Böyle bir hücre henüz değiştirilemiyor.',
    )
  })

  it('one that is filled in by itself says why it is empty', async () => {
    await openWoods()
    click(at(2, 'Budama, Sonuç'))
    press('x')
    expect(text('.write-hint')).toContain('kendiliğinden dolar')
  })
})

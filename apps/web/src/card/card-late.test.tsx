import { act } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { page } from '../grid/history/test-history.ts'
import type { AskHistory } from '../grid/row-history.ts'
import { all, cellAt, click, hand, press, query, setupGrid } from '../grid/test-support.tsx'
import { box, openWoods, placeOf, settle, standsAt, typeInto } from '../grid/write/test-table.tsx'
import { installDialogDouble } from '../test/dialog-double.ts'
import { onScreen } from '../test/screen.ts'
import type { useLate as Late } from '../ui/use-late.ts'
import { card, cardBeside, closes, historyButton } from './test-beside.tsx'

// What the card takes is on its way when somebody opens the first one: it may come late, or not at all.

setupGrid()
installDialogDouble()

/** Of what the card is drawn with; each asking for it waits for the next. */
const parts = vi.hoisted(() => {
  let settle: (isThere: boolean) => void = () => undefined
  let answer = new Promise<boolean>(() => undefined)
  return {
    begin: () => {
      answer = new Promise((resolve) => {
        settle = resolve
      })
    },
    arrive: (isThere: boolean) => {
      settle(isThere)
    },
    answer: () => answer,
  }
})
vi.mock('../ui/use-late.ts', async (original) => {
  const { useLate } = await original<{ readonly useLate: typeof Late }>()
  const { useCallback } = await import('react')
  const isCard = (load: () => Promise<unknown>): boolean => String(load).includes('CardPanel')
  return {
    useLate: ((load, asked, onGiveUp) => {
      const later = useCallback(async () => {
        if (isCard(load) && !(await parts.answer())) throw new Error('not there')
        return load()
      }, [load])
      return useLate(later, asked, onGiveUp)
    }) satisfies typeof useLate,
  }
})
beforeEach(() => {
  parts.begin()
})

const ask: AskHistory = () => Promise.resolve({ kind: 'page', page: page([]) } as const)
const at = (row: number, name: string): HTMLElement => cellAt(row, placeOf(name))
const arrive = async (isThere = true): Promise<void> => {
  await act(async () => {
    parts.arrive(isThere)
    await vi.dynamicImportSettled()
  })
  await settle()
}
const open = (): void => {
  hand('mousedown', historyButton() ?? document.body)
  click(historyButton() ?? document.body)
}

describe('a card that is still on its way', () => {
  it('does not come over what is typed meanwhile', async () => {
    const woods = await openWoods(cardBeside({ ask }))
    click(at(2, 'Boy'))
    open()
    press('1')
    await arrive()
    expect(card()).not.toBeNull()
    expect(document.activeElement).toBe(box())
    typeInto('12')
    press('Enter')
    await settle()
    expect(woods.sent.map(({ changes }) => changes)).toEqual([{ height: 12 }])
  })

  it('nor does it take an open cell from whoever types on in it meanwhile', async () => {
    const woods = await openWoods(cardBeside({ ask }))
    click(at(2, 'Boy'))
    press('8')
    const typed = box()
    open()
    expect(box()).toBe(typed)
    expect(document.activeElement).toBe(typed)
    press('1')
    typeInto('81')
    await arrive()
    expect(document.activeElement).toBe(typed)
    press('Enter')
    await settle()
    expect(woods.sent.map(({ changes }) => changes)).toEqual([{ height: 81 }])
  })

  it('takes the focus from whoever waits for it, and the cell is written by that', async () => {
    const woods = await openWoods(cardBeside({ ask }))
    click(at(2, 'Boy'))
    press('8')
    open()
    await arrive()
    expect(document.activeElement?.closest('.record-card')).toBe(card())
    expect(box()).toBeNull()
    expect(woods.sent.map(({ changes }) => changes)).toEqual([{ height: 8 }])
  })

  it('does not come at all where it would lie over the table they type in', async () => {
    onScreen(1_100)
    await openWoods(cardBeside({ ask }))
    click(at(2, 'Boy'))
    open()
    await closes(() => {
      press('1')
    })
    await arrive()
    expect(card()).toBeNull()
    expect(box()?.value).toBe('1')
  })
})

describe('a card that cannot be had', () => {
  it('is told, and the next press asks for it again', async () => {
    await openWoods(cardBeside({ ask }))
    click(at(2, 'Boy'))
    open()
    await arrive(false)
    expect(all('[role="alert"]').map((one) => one.textContent)).toEqual([
      'Kart açılamadı. Bağlantınıza bakıp yeniden deneyin.',
    ])
    expect(standsAt()).toBe('A2 · Boy')
    parts.begin()
    click(query('.grid-row[data-row="4"] .grid-card-open'))
    expect(all('[role="alert"]')).toEqual([])
    await arrive()
    expect(card()).not.toBeNull()
  })
})

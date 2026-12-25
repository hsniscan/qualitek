import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cellAt, click, press, setupGrid, text } from '../test-support.tsx'
import { add, at, lines, open, says, typeAt, values } from './test-new-rows.ts'
import { box, placeOf, settle, typeInto, type Woods } from './test-table.tsx'

// Without a connection a value somebody has typed into a new row and left waits, and is meant (decision 0024, sections
// 1 and 4). What they type over it is saved instead of it, unless that is no value or was never left: then that is said
// not to be saved, and the one that waits is saved all the same, as it would have been with a connection.

setupGrid()
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
})
afterEach(() => {
  vi.useRealTimers()
})

const elsewhere = (): void => {
  click(cellAt(28, placeOf('Boy')))
}
/** W07 in B-1, a record by now. Then the connection goes, and what is typed waits behind another cell. */
async function offline(): Promise<Woods> {
  const woods = await open()
  add()
  typeInto('W07')
  press('Tab')
  typeAt(0, 'Bölge', 'B-1')
  press('Tab')
  press('Escape')
  elsewhere()
  await settle()
  expect(values(woods)).toMatchObject([{ tree_no: 'W07' }])
  woods.answer = { code: 'network_error' }
  typeAt(0, 'Tür', 'Çam')
  press('Tab')
  press('Escape')
  await settle()
  return woods
}
async function online(woods: Woods): Promise<void> {
  woods.answer = null
  await act(() => woods.clock.pass(20_000))
  await settle()
}
const changesOf = (woods: Woods, field: string): readonly unknown[] =>
  woods.sent.flatMap(({ changes }) =>
    Object.hasOwn(changes, field) ? [(changes as Record<string, unknown>)[field]] : [],
  )

describe('a value that waits for the connection', () => {
  it('is saved when a text that is no value was typed over it, and Esc leads back to it', async () => {
    const woods = await offline()
    typeAt(0, 'Boy', '5')
    press('Tab')
    press('Escape')
    typeAt(0, 'Boy', 'uzun')
    press('Tab')
    press('Escape')
    await settle()
    expect(says(0, 'Boy')).toBe('uzun')
    expect(text('.write-problems')).toBe('1 hücre kaydedilmedi')
    expect(changesOf(woods, 'height')).toEqual([])
    await online(woods)
    expect(changesOf(woods, 'height')).toEqual([5])
    expect(says(0, 'Boy')).toBe('uzun')
    expect(text('.write-problems')).toBe('1 hücre kaydedilmedi')
    click(at(0, 'Boy'))
    press('F2')
    press('Escape')
    expect(says(0, 'Boy')).toBe('5 m')
  })

  it('is what is said to stand under a text that is no value, and not what the record has by now', async () => {
    const woods = await offline()
    const under = (row: number): string => {
      click(at(row, 'Boy'))
      return text('#grid-cell-tip')
    }
    for (const height of ['5', 'uzun']) {
      typeAt(0, 'Boy', height)
      press('Tab')
      press('Escape')
    }
    expect(under(0)).toContain('Eski değer duruyor: 5 m. Esc ona döner.')
    press('Escape')
    expect(says(0, 'Boy')).toBe('5 m')
    // Emptied, and that waits: what the record has is not what Esc leads to.
    await online(woods)
    woods.answer = { code: 'network_error' }
    click(at(0, 'Boy'))
    press('Delete')
    typeAt(0, 'Boy', 'uzun')
    press('Tab')
    press('Escape')
    expect(under(0)).toContain('Hücre boş duruyor. Esc yazdığınızı siler.')
  })

  it('stands there again when that text is left before the connection is back', async () => {
    const woods = await offline()
    for (const height of ['5', 'uzun']) {
      typeAt(0, 'Boy', height)
      press('Tab')
      press('Escape')
    }
    click(at(0, 'Boy'))
    press('F2')
    press('Escape')
    expect(says(0, 'Boy')).toBe('5 m')
    await online(woods)
    expect(changesOf(woods, 'height')).toEqual([5])
  })

  it('is saved when its cell was open again and has gone with its row; the text in it is listed', async () => {
    const woods = await offline()
    typeAt(0, 'Ağaç no', 'W08')
    press('Tab')
    press('Escape')
    typeAt(0, 'Ağaç no', 'W13')
    await woods.list(20, (row) => row)
    expect(box()).toBeNull()
    expect(lines()).toEqual([expect.stringMatching(/W13.*yarıda kaldınız/)])
    expect(changesOf(woods, 'tree_no')).toEqual([])
    await online(woods)
    expect(changesOf(woods, 'tree_no')).toEqual(['W08'])
    expect(lines()).toEqual([expect.stringMatching(/W13.*yarıda kaldınız/)])
  })

  it('is not saved when another value was typed over it', async () => {
    const woods = await offline()
    for (const height of ['5', '6']) {
      typeAt(0, 'Boy', height)
      press('Tab')
      press('Escape')
    }
    await online(woods)
    expect(changesOf(woods, 'height')).toEqual([6])
  })
})

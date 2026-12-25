import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import {
  all,
  cellAt,
  click,
  hand,
  letGo,
  press,
  query,
  rowAt,
  scrollBy,
  setupGrid,
  text,
} from '../test-support.tsx'
import {
  box,
  openWoods,
  placeOf,
  settle,
  standsAt,
  typeInto,
  WOODS,
  type Woods,
} from './test-table.tsx'

// Typing into a row that is still on its way (decision 0024, section 1, E): what is typed is saved once the row has
// come and is seen to be the one that was chosen, and otherwise nowhere, which is said. Where nobody changes the list
// no letter is lost, however fast they come.

setupGrid()
// A whole table is drawn with every key: on a computer that is busy that takes its time.
vi.setConfig({ testTimeout: 60_000 })

const at = (row: number, name: string): HTMLElement => cellAt(row, placeOf(name))
const changes = ({ sent }: Woods): readonly unknown[] =>
  sent.map((one) => [one.record, one.changes])
/** Key by key, wherever the focus is: into the box once there is one. */
const keys = (...pressed: readonly string[]): void => {
  for (const key of pressed) {
    const element = box()
    if (element !== null && document.activeElement === element && key.length === 1) {
      const { selectionStart: from, selectionEnd: to, value } = element
      typeInto(value.slice(0, from ?? 0) + key + value.slice(to ?? 0))
    } else press(key)
  }
}
const rowHeight = (): number =>
  parseFloat(query('.grid-scroller').style.getPropertyValue('--grid-row'))
/** Where a column stands on screen; nothing is scrolled to the side. */
function xOf(name: string): number {
  const { left, width } = at(2, name).style
  return parseFloat(left) + parseFloat(width) / 2
}
const pressOn = (element: Element | null, kind: string, clientX: number): void => {
  if (element === null) throw new Error('no row')
  act(() => {
    element.dispatchEvent(new MouseEvent(kind, { bubbles: true, cancelable: true, clientX }))
  })
}
const button = (name: string): HTMLElement => {
  const found = all('button').find((one) => one.textContent.trim() === name)
  if (found === undefined) throw new Error(`no button ${name}`)
  return found
}
/** Far from every row that is read. */
function goFar(): void {
  const x = xOf('Boy')
  scrollBy({ top: 595 * rowHeight() })
  pressOn(rowAt(605), 'click', x)
}

describe('the row beside theirs, on its way while others change the list above them', () => {
  const FAR = 600
  /** The first or the last row of those that are read, and the arrow to the one beside it. */
  const EDGES = { ArrowDown: 199, ArrowUp: FAR } as const
  const changed = { come: 1, 'come, several': 3, go: -1, 'go, several': -3, 'stay as they are': 0 }

  describe.each(['ArrowDown', 'ArrowUp'] as const)('%s', (arrow) => {
    it.each(Object.entries(changed))('rows %s: it is the one beside theirs', async (_name, by) => {
      const woods = await openWoods({ total: 1_000 })
      const row = EDGES[arrow]
      scrollBy({ top: (arrow === 'ArrowUp' ? row : row - 4) * rowHeight() })
      if (arrow === 'ArrowUp') await woods.answerRows()
      click(at(row, 'Boy'))
      for (let n = 0; n < by; n += 1) woods.insertAbove(2_000 + n)
      if (by < 0) woods.removeAbove(-by)
      keys(arrow, '7', '5')
      expect(box()).toBeNull()
      await woods.answerRows()
      const beside = arrow === 'ArrowUp' ? row - 1 : row + 1
      expect([standsAt(), box()?.value]).toEqual([`A${String(beside)} · Boy`, '75'])
      keys('Enter')
      press('Escape')
      await settle()
      expect(changes(woods)).toEqual([[`tree-${String(beside)}`, { height: 75 }]])
    })
  })

  it('also so many rows on that the one they count from is out of sight: it is read for that', async () => {
    const woods = await openWoods({ total: 1_000 })
    scrollBy({ top: FAR * rowHeight() })
    await woods.answerRows()
    click(at(FAR, 'Boy'))
    woods.insertAbove(2_000)
    keys(...Array.from({ length: 40 }, () => 'ArrowUp'), '7', '5')
    await woods.answerRows()
    expect([standsAt(), box()?.value]).toEqual([`A${String(FAR - 40)} · Boy`, '75'])
  })

  it('a row comes in between those that are there: it is not taken for the one under theirs', async () => {
    let isThere = false
    const woods = await openWoods({ total: 1_000 })
    // 2.000 stands before 190 from then on; what is written there meanwhile keeps the rows in their places.
    woods.listLater(1_000, (row) => (!isThere || row < 190 ? row : row === 190 ? 2_000 : row - 1))
    await woods.answerRows()
    scrollBy({ top: 195 * rowHeight() })
    click(at(198, 'Boy'))
    keys('7', '5', 'Enter')
    await settle()
    isThere = true
    keys('7', '6', 'Enter', '7', '7')
    await woods.answerRows()
    keys('Enter')
    press('Escape')
    await settle()
    const heights = [198, 199, 200].map((n, i) => [`tree-${String(n)}`, { height: 75 + i }])
    expect(changes(woods)).toEqual(heights)
    // It is not passed over in silence.
    expect(text('.grid-status')).toContain('Liste değişti')
  })
})

describe('a row that is still on its way is written only when it is seen to be the one that was chosen', () => {
  const FAR = 600
  const LAST = 199
  let x = 0
  /** They stand in the last row that is read, or in the first, and the one beside it is on its way. */
  async function atEdge(isUp: boolean): Promise<Woods> {
    const woods = await openWoods({ total: 1_000 })
    x = xOf('Boy')
    scrollBy({ top: (isUp ? FAR : LAST - 5) * rowHeight() })
    if (isUp) await woods.answerRows()
    click(at(isUp ? FAR : LAST, 'Boy'))
    return woods
  }
  const finish = async (woods: Woods): Promise<void> => {
    await woods.answerRows()
    keys('Enter')
    press('Escape')
    await settle()
  }
  const MOVED = 'satır gelmeden liste değişti'
  const NOT_COME = 'bu satır daha gelmedi'

  describe.each([
    ['comes to stand further up', -80],
    ['comes to stand further down', 50],
  ])('the row they count from %s', (_name, by) => {
    it.each([
      ['ArrowDown', false],
      ['ArrowUp', true],
    ])('%s: nothing is written, and that is said', async (arrow, isUp) => {
      const woods = await atEdge(isUp)
      const row = isUp ? FAR : LAST
      keys(arrow, '7')
      woods.carry(row, row + by)
      keys('5')
      await finish(woods)
      expect([changes(woods), box()]).toEqual([[], null])
      expect(text('.grid-lost')).toContain(`“75” kaydedilmedi: ${MOVED}`)
    })

    it('pressed with the mouse: the same', async () => {
      const woods = await atEdge(false)
      pressOn(rowAt(LAST + 1), 'pointerdown', x)
      woods.carry(LAST, LAST + by)
      keys('7', '5')
      await finish(woods)
      expect(changes(woods)).toEqual([])
      expect(text('.grid-lost')).toContain(MOVED)
    })
  })

  it('it was taken out of the list and others have come above: another one has its place', async () => {
    const woods = await atEdge(false)
    keys('ArrowDown', '7', '5')
    // So many that it stands under its old number again.
    woods.carry(LAST, LAST - 80)
    for (let n = 0; n < 80; n += 1) woods.insertAbove(3_000 + n)
    await finish(woods)
    expect(changes(woods)).toEqual([])
    expect(text('.grid-lost')).toContain(MOVED)
  })

  it.each([
    [1, 3],
    [5, 3],
    [1, -3],
    [5, -3],
    [5, 0],
  ])(
    'pressed with the mouse %i under the last one, %i come above: that one is written',
    async (...how) => {
      const [under, by] = how
      const woods = await atEdge(false)
      pressOn(rowAt(LAST + under), 'pointerdown', x)
      for (let n = 0; n < by; n += 1) woods.insertAbove(2_000 + n)
      if (by < 0) woods.removeAbove(-by)
      keys('7', '5')
      await finish(woods)
      expect(changes(woods)).toEqual([[`tree-${String(LAST + under)}`, { height: 75 }]])
    },
  )

  it.each(['touch', 'pen'] as const)(
    'put on it with a %s, and the list moves before it is lifted',
    async (by) => {
      const woods = await atEdge(false)
      const row = rowAt(LAST + 1) ?? document.body
      hand('pointerdown', row, { by, x })
      woods.carry(LAST, LAST - 80)
      await woods.answerRows()
      letGo(row, rowAt(LAST + 1) ?? document.body, { by, x })
      keys('7', '5')
      await finish(woods)
      expect(changes(woods)).toEqual([])
      expect(text('.grid-lost')).toContain('Hiçbir hücrede değilsiniz.')
    },
  )

  it('they turn round among the rows that are on their way: it is still counted from the same one', async () => {
    const woods = await atEdge(false)
    keys(...Array.from({ length: 5 }, () => 'ArrowDown'), 'ArrowUp', 'ArrowUp', '7', '5')
    await finish(woods)
    expect(changes(woods)).toEqual([[`tree-${String(LAST + 3)}`, { height: 75 }]])
  })

  it('the row they stand in has been moved on by others, and its page is gone: nothing for the one under it', async () => {
    const woods = await openWoods({ total: 1_000 })
    const look = async (row: number): Promise<void> => {
      scrollBy({ top: row * rowHeight() })
      await woods.answerRows()
    }
    await look(100)
    click(at(104, 'Boy'))
    // Going up the page over the one in sight is read ahead.
    for (const row of [380, 330]) await look(row)
    woods.insertAbove(2_000)
    await woods.renew()
    for (const row of [60, 50]) await look(row)
    keys('4', '0', 'Enter', '7', '5', 'Enter')
    await finish(woods)
    expect(changes(woods)).toEqual([['tree-104', { height: 40 }]])
    expect(text('.grid-lost')).toContain('Hiçbir hücrede değilsiniz.')
  })

  describe('with no row read near it', () => {
    it.each([
      ['a letter', ['7', '5', 'Enter'], `“7” alınmadı: ${NOT_COME}`],
      ['Enter', ['Enter', '7', '5', 'Enter'], 'Bu hücre daha hazır değil.'],
      ['F2', ['F2', '7', '5', 'Enter'], 'Bu hücre daha hazır değil.'],
    ])('it takes nothing (%s), and says so at once', async (_name, typed, said) => {
      const woods = await openWoods({ total: 1_000 })
      goFar()
      keys(...typed)
      expect(text('.grid-lost')).toContain(said)
      expect(text('.grid-lost')).toContain('Hiçbir hücrede değilsiniz.')
      await woods.answerRows()
      keys('8', 'Enter')
      await settle()
      expect([box(), changes(woods)]).toEqual([null, []])
      // It is there by now, and chosen again.
      click(at(605, 'Boy'))
      keys('7', '5', 'Enter')
      press('Escape')
      await settle()
      expect(changes(woods)).toEqual([['tree-605', { height: 75 }]])
    })

    it('whoever waits until it is there writes in it', async () => {
      const woods = await openWoods({ total: 1_000 })
      goFar()
      await woods.answerRows()
      keys('7', '5', 'Enter')
      press('Escape')
      await settle()
      expect(changes(woods)).toEqual([['tree-605', { height: 75 }]])
    })
  })

  it('from the rows under the list up into its last one: nothing is taken for it before it is there', async () => {
    const create = { label: {}, carry: [], preset: [] }
    const woods = await openWoods({ total: 1_000, view: { ...WOODS, create } })
    click(button('Yeni Ağaç'))
    keys('X', '1')
    press('ArrowUp')
    for (let n = 0; n < 3; n += 1) woods.insertAbove(2_000 + n)
    const row = query('[role="gridcell"][tabindex="0"]').closest('[data-row]')
    expect([row?.getAttribute('data-row'), box()]).toEqual(['999', null])
    keys('7', '5', 'Enter')
    expect(text('.grid-lost')).toContain(NOT_COME)
    await finish(woods)
    expect(changes(woods)).toEqual([])
  })

  it('it is given up at once when the list is read anew', async () => {
    const woods = await atEdge(false)
    keys('ArrowDown', '7', '5')
    click(button('Yenile'))
    expect(text('.grid-lost')).toContain(`“75” kaydedilmedi: ${MOVED}`)
    await finish(woods)
    expect(changes(woods)).toEqual([])
  })

  describe('whoever types fast loses no letter where nobody changes the list', () => {
    const wanted = (from: number, rows: number, way = 1): readonly unknown[] =>
      Array.from({ length: rows }, (_, n) => [`tree-${String(from + way * n)}`, { height: 40 + n }])

    it.each([1, 2, 3, 5, 8])('down a column, an answer after every %i keys', async (often) => {
      const woods = await openWoods({ total: 1_000 })
      scrollBy({ top: 85 * rowHeight() })
      click(at(90, 'Boy'))
      let n = 0
      for (let row = 0; row < 130; row += 1)
        for (const key of [...Array.from(String(40 + row)), 'Enter']) {
          keys(key)
          n += 1
          if (n % (often * 12) === 0) await woods.answerOne()
        }
      await finish(woods)
      expect(changes(woods)).toEqual(wanted(90, 130))
      expect(all('.grid-lost')).toHaveLength(0)
    })

    it('down a column over the last row that is read, into rows that come only then', async () => {
      const woods = await openWoods({ total: 1_000 })
      scrollBy({ top: 185 * rowHeight() })
      click(at(190, 'Boy'))
      for (let row = 0; row < 25; row += 1) keys(...Array.from(String(40 + row)), 'Enter')
      expect(rowAt(LAST + 1)?.classList.contains('is-coming')).toBe(true)
      await finish(woods)
      expect(changes(woods)).toEqual(wanted(190, 25))
      expect(all('.grid-lost')).toHaveLength(0)
    })

    it.each([
      ['ArrowDown', false, 1],
      ['ArrowUp', true, -1],
    ])('%s many times, and then typing', async (arrow, isUp, way) => {
      const woods = await atEdge(isUp)
      keys(...Array.from({ length: 30 }, () => arrow), '4', '0')
      if (isUp) press('Enter', { shiftKey: true })
      else keys('Enter')
      keys('4', '1')
      await finish(woods)
      const from = (isUp ? FAR : LAST) + way * 30
      expect(changes(woods)).toEqual(wanted(from, 2, way))
    })

    it('also from a row whose page was let go of, after the tab was left', async () => {
      const woods = await openWoods({ total: 1_000 })
      click(at(2, 'Boy'))
      scrollBy({ top: FAR * rowHeight() })
      await woods.answerRows()
      await woods.renew()
      keys('4', '0', 'Enter', '4', '1', 'Enter', '4', '2')
      await finish(woods)
      expect(changes(woods)).toEqual(wanted(2, 3))
    })
  })
})

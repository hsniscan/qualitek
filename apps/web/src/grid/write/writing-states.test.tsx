import { act } from 'react'
import { describe, expect, it } from 'vitest'
import { all, cellAt, click, press, query, scrollBy, setupGrid, text } from '../test-support.tsx'
import { box, openWoods, placeOf, settle, standsAt, typeInto, type Woods } from './test-table.tsx'

// How a cell looks while something of it waits, and what can be done about it (decision 0024, section 4).

setupGrid()
const SECOND = 1000

const at = (row: number, name: string): HTMLElement => cellAt(row, placeOf(name))
const type = (value: string): void => {
  press(value.slice(0, 1))
  if (value.length > 1) typeInto(value)
}
const write = async (row: number, name: string, value: string): Promise<void> => {
  click(at(row, name))
  type(value)
  press('ArrowRight')
  await settle()
}
const button = (name: string): HTMLElement => {
  const found = all('button').find((one) => one.textContent.trim() === name)
  if (found === undefined) throw new Error(`no button ${name}`)
  return found
}
const lines = (): readonly string[] =>
  all('.problem-line').map((line) =>
    [...line.children]
      .slice(0, 4)
      .map((one) => one.textContent)
      .join(' | '),
  )
const pass = (woods: Woods, ms: number): Promise<void> => act(() => woods.clock.pass(ms))

describe('a cell that waits', () => {
  it('shows its value at once, and whose turn it is', async () => {
    const woods = await openWoods()
    woods.answer = 'hold'
    await write(2, 'Boy', '7.5')
    expect(at(2, 'Boy').textContent).toBe('7,5 m')
    expect(at(2, 'Boy').className).toContain('is-saving')
    // Not worth a word yet.
    expect(text('.grid-status')).not.toContain('kaydediliyor')
    await act(() => new Promise((done) => setTimeout(done, 450)))
    expect(text('.grid-status')).toContain('1 hücre kaydediliyor')
  })

  it('without a connection is told apart, is no error, and goes when there is one', async () => {
    const woods = await openWoods()
    woods.answer = { code: 'network_error' }
    await write(2, 'Boy', '7')
    await write(3, 'Boy', '8')
    expect(at(2, 'Boy').className).toContain('is-waiting')
    expect(at(2, 'Boy').getAttribute('aria-invalid')).toBeNull()
    expect(text('.write-waits')).toBe(
      'Bağlantı yok: 2 hücre bekliyor, gelince kendiliğinden kaydedilir',
    )
    expect(all('.write-problems')).toHaveLength(0)
    woods.answer = null
    act(() => {
      woods.writes.store.wake()
    })
    await settle()
    expect(woods.rowAtServer(2).values).toMatchObject({ height: 7 })
    expect(woods.rowAtServer(3).values).toMatchObject({ height: 8 })
    expect(at(2, 'Boy').className).not.toMatch(/is-waiting|is-saving/)
    expect(text('.write-saved')).toMatch(/^Kaydedildi \d\d:\d\d$/)
  })
})

describe('a cell that was not saved', () => {
  it('keeps the text, says once why, and what stands there still', async () => {
    const woods = await openWoods({ values: () => ({ planted: '2026-12-03' }) })
    click(at(2, 'Dikim tarihi'))
    type('31.11.2026')
    press('ArrowDown')
    await settle()
    const cell = at(2, 'Dikim tarihi')
    expect([cell.textContent, cell.getAttribute('aria-invalid')]).toEqual(['31.11.2026', 'true'])
    expect(woods.sent).toHaveLength(0)
    expect(text('.write-status [role="alert"]')).toBe(
      'Kaydedilmedi. Dikim tarihi: Böyle bir tarih yok.',
    )
    // The person goes on; the reason stands under the cell only while they are on it.
    expect(all('.cell-tip')).toHaveLength(0)
    press('ArrowUp')
    expect(at(2, 'Dikim tarihi').getAttribute('aria-describedby')).toBe('grid-cell-tip')
    expect(text('#grid-cell-tip')).toBe(
      'Böyle bir tarih yok.Örnek: 30.11.2026 ya da 30.11Eski değer duruyor: 03.12.2026. Esc ona döner.',
    )
    press('Escape')
    expect(at(2, 'Dikim tarihi').textContent).toBe('03.12.2026')
    expect([all('.cell-tip').length, all('.write-problems').length]).toEqual([0, 0])
    expect(all('.write-status [role="alert"]')).toHaveLength(0)
  })

  it('opens with the text that was typed, and Esc in it brings the old value back', async () => {
    await openWoods()
    await write(2, 'Boy', 'uzun')
    click(at(2, 'Boy'))
    press('F2')
    expect(box()?.value).toBe('uzun')
    // Left as it was it is still not saved.
    press('Enter')
    press('Escape')
    expect(at(2, 'Boy').textContent).toBe('uzun')
    click(at(2, 'Boy'))
    press('F2')
    press('Escape')
    expect(at(2, 'Boy').textContent).toBe('3 m')
  })

  it('by the server is the same, and the ones after it are saved', async () => {
    const woods = await openWoods()
    woods.answer = {
      code: 'validation_failed',
      recordRefusal: { fields: [{ path: 'last', code: 'pattern' }] },
    }
    await write(2, 'Son sütun', 'x')
    woods.answer = null
    await write(2, 'Boy', '9')
    expect(at(2, 'Son sütun').className).toContain('is-refused')
    expect(at(2, 'Boy').textContent).toBe('9 m')
    expect(woods.rowAtServer(2).values).toMatchObject({ height: 9 })
  })

  it('is listed with why, also when a filter has taken its row away; the way leads to the cell', async () => {
    const woods = await openWoods()
    await write(2, 'Boy', 'uzun')
    click(button('1 hücre kaydedilmedi'))
    expect(lines()).toEqual(['Koru 0 / 2 | Boy | uzun | Bu bir sayı değil. Örnek: 7,11'])
    await woods.list(500, (row) => row + 100)
    expect(lines()).toHaveLength(1)
    // It is not in this list and there is no search: the text can still be taken along.
    expect(all('.problem-actions button').map((one) => one.textContent)).toEqual([
      'Metni kopyala',
      'Vazgeç',
    ])
    await woods.list(1_000, (row) => row)
    scrollBy({ top: 0 })
    click(button('Hücreye git'))
    expect([standsAt(), box()?.value]).toEqual(['A2 · Boy', 'uzun'])
    press('Escape')
    expect(all('.problem-line')).toHaveLength(0)
  })

  it('is left from the list, and one the server failed at is tried again from there', async () => {
    const woods = await openWoods()
    woods.answer = { code: 'internal_error' }
    await write(2, 'Boy', '7')
    for (let i = 0; i < 5; i += 1) await pass(woods, 15 * SECOND)
    await write(3, 'Boy', 'uzun')
    click(button('2 hücre kaydedilmedi'))
    woods.answer = null
    click(button('Yeniden dene'))
    await settle()
    expect(woods.rowAtServer(2).values).toMatchObject({ height: 7 })
    click(button('Vazgeç'))
    expect(at(3, 'Boy').textContent).toBe('3 m')
    expect(all('.write-problems, .problem-list')).toHaveLength(0)
    expect(standsAt()).toBe('A3 · Dikim tarihi')
  })

  it('that is closed to this person since is locked once the rows are read again', async () => {
    let isClosed = false
    const woods = await openWoods({ writable: () => (isClosed ? ['note'] : ['height', 'note']) })
    isClosed = true
    woods.answer = {
      code: 'field_read_only',
      recordRefusal: { fields: [{ path: 'height', code: 'field_read_only' }] },
    }
    await write(2, 'Boy', '7')
    expect(at(2, 'Boy').textContent).toBe('7')
    expect(at(2, 'Boy').className).toContain('is-refused')
    expect(at(3, 'Boy').className).not.toContain('is-locked')
    await woods.answerRows()
    expect(at(2, 'Boy').className).toContain('is-locked')
    expect(at(3, 'Boy').className).toContain('is-locked')
  })

  it('of a record that is gone leaves nothing to go to: the row fades, the text can be copied', async () => {
    const woods = await openWoods()
    woods.answer = { code: 'not_found' }
    await write(2, 'Boy', '7')
    click(button('1 hücre kaydedilmedi'))
    expect(lines()[0]).toContain('Bu kayıt silinmiş ya da size kapanmış.')
    expect(all('.problem-actions button').map((one) => one.textContent)).toEqual([
      'Metni kopyala',
      'Vazgeç',
    ])
  })
})

describe('somebody else', () => {
  it.each([
    ['5 m kalsın', 5, '5 m'],
    ['7 m yazılsın', 7, '7 m'],
  ])(
    'has changed the same cell: nobody writes over it unasked; %s',
    async (answer, stored, shown) => {
      const woods = await openWoods()
      woods.byOther(2, { height: 5 })
      await write(2, 'Boy', '7')
      expect(woods.rowAtServer(2).values).toMatchObject({ height: 5 })
      expect(at(2, 'Boy').textContent).toBe('7')
      click(button('1 hücre kaydedilmedi'))
      expect(lines()[0]).toContain('Siz yazarken bir başkası burayı 5 m yaptı.')
      click(button(answer))
      await settle()
      expect(woods.rowAtServer(2).values).toMatchObject({ height: stored })
      expect(at(2, 'Boy').textContent).toBe(shown)
      expect(all('.write-problems')).toHaveLength(0)
    },
  )

  it('has changed another one: mine is saved, theirs is marked and said', async () => {
    const woods = await openWoods()
    woods.byOther(2, { last: 'başka' })
    await write(2, 'Boy', '7')
    expect(woods.rowAtServer(2).values).toMatchObject({ height: 7, last: 'başka' })
    expect(at(2, 'Son sütun').className).toContain('is-news')
    expect(text('.write-news [role="status"]')).toBe(
      'Siz yazarken bir başkası değiştirdi: Son sütun başka',
    )
    click(button('Tamam'))
    expect(at(2, 'Son sütun').className).not.toContain('is-news')
  })
})

describe('somebody else has closed another cell of the row', () => {
  it('it is said in words of its own, and not as a value', async () => {
    const woods = await openWoods()
    const hidden = { items: [], hasHidden: true }
    woods.byOther(2, { grove: hidden })
    await write(2, 'Boy', '7')
    expect(text('.write-news [role="status"]')).toBe(
      'Siz yazarken bir başkası değiştirdi: Koru (görmeye yetkiniz yok), Koru toprağı (görmeye yetkiniz yok)',
    )
  })
})

describe('the text belongs to the record', () => {
  it('while the list is read again, a row comes in above and the table is scrolled far away', async () => {
    const woods = await openWoods()
    click(at(2, 'Boy'))
    type('7')
    const element = box()
    woods.insertAbove(900)
    await woods.renew()
    // Nothing moves under whoever writes; that it would is said.
    expect(standsAt()).toBe('A2 · Boy')
    expect(text('.grid-read')).toContain('Liste değişti')
    scrollBy({ top: 20_000 })
    expect([box(), document.activeElement]).toEqual([element, element])
    expect(box()?.value).toBe('7')
    press('Enter')
    press('Escape')
    await settle()
    expect(woods.sent.map(({ record }) => record)).toEqual(['tree-2'])
    // Asked for, the new row is there, and the one that was written stands where it stands now.
    click(button('Yenile'))
    await woods.answerRows()
    expect(text('.grid-read')).toContain('Okunma')
    scrollBy({ top: 0 })
    expect(cellAt(0, 2).textContent).toBe('A900')
    expect(at(3, 'Boy').textContent).toBe('7 m')
  })

  it('a table that is taken away lists the text of the open cell: it is not lost', async () => {
    const woods = await openWoods()
    click(at(2, 'Boy'))
    type('7')
    await settle()
    act(() => {
      woods.writes.leave()
    })
    expect(woods.writes.seen().problems.map(({ trouble }) => trouble?.code)).toEqual(['left_open'])
  })
})

it('a table nobody writes in has no box, no grey cell and says that it is only read', async () => {
  const { openGrid } = await import('../test-support.tsx')
  await openGrid()
  click(cellAt(2, placeOf('Boy')))
  press('7')
  press('F2')
  expect(box()).toBeNull()
  expect(all('.is-locked')).toHaveLength(0)
  expect(query('[role="grid"]').getAttribute('aria-readonly')).toBe('true')
})

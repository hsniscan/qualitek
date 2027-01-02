import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { installDialogDouble } from '../../test/dialog-double.ts'
import { treeId } from '../../test/grid-fixtures.ts'
import { all, cellAt, click, press, query, setupGrid, text } from '../test-support.tsx'
import type { Waits } from '../write/asked.ts'
import { NAMELESS } from '../write/test-writes.ts'
import { box, openWoods, placeOf, settle, typeInto, type Woods } from '../write/test-table.tsx'
import { OpenWaiting } from './open-waiting.ts'

// A value that waits for the yes of the main company, in the cell it is for (decision 0034 §7): the old one stands there,
// with a clock, and whoever stands on it reads what waits.

setupGrid()
installDialogDouble()

const waits = (more: Partial<Waits> = {}): Waits => ({
  ...{ id: 'one', path: 'species', value: 'pine', isOwn: true, canDecide: false },
  isChanged: false,
  ...more,
})
interface Opened {
  readonly woods: Woods
  readonly taken: (readonly string[])[]
  readonly onOpen: () => void
  readonly tell: (...found: readonly Waits[]) => void
}
async function open(...found: readonly Waits[]): Promise<Opened> {
  const taken: (readonly string[])[] = []
  const onOpen = vi.fn()
  const woods = await openWoods({
    values: () => ({ species: 'oak', note: 'eski' }),
    names: {
      ...NAMELESS,
      proposals: {
        withdraw: (_project, _type, { ids }) => {
          taken.push(ids)
          return Promise.resolve({ ok: true, data: { withdrawn: [...ids], skipped: [] } })
        },
        list: () => {
          const none = { proposals: [], hasMore: false, fields: {}, lists: {}, stamp: '' }
          return Promise.resolve({ ok: true, data: none })
        },
      },
    },
    aroundWrites: (panel) => <OpenWaiting value={onOpen}>{panel}</OpenWaiting>,
  })
  const tell = (...now: readonly Waits[]): void => {
    const { store } = woods.writes
    act(() => {
      store.sawWaiting(
        [treeId(2)],
        now.map((one) => ({ ...one, record: treeId(2) })),
        store.turn(),
      )
    })
  }
  tell(...found)
  return { woods, taken, onOpen, tell }
}
const at = (row: number, name = 'Tür'): HTMLElement => cellAt(row, placeOf(name))
const tip = (): string | null => document.querySelector('.cell-tip')?.textContent ?? null
const button = (name: string): HTMLElement | undefined =>
  all('.cell-tip button').find((one) => one.textContent === name)
const pressed = (name: string): void => {
  const found = button(name)
  if (found === undefined) throw new Error(`no button ${name}`)
  click(found)
}

describe('a cell in which something waits', () => {
  it('shows what stands there with a clock, and says what waits', async () => {
    await open(waits())
    expect(at(2).textContent).toBe('Meşe (Onay bekliyor: Çam)')
    expect(at(2).querySelector('svg')).not.toBeNull()
    expect(at(2).querySelector('.mark')?.getAttribute('title')).toBe('Onay bekliyor: Çam')
    expect(at(3).querySelector('.mark')).toBeNull()
    expect(tip()).toBeNull()
    click(at(2))
    expect(tip()).toBe('Onay bekliyor: ÇamAna firma onaylayınca yazılır.Önerimi geri çek')
    expect(at(2).getAttribute('aria-describedby')).toBe(query('.cell-tip [id]').id)
    expect(text('.grid-active')).toContain('Meşe (Onay bekliyor: Çam)')
  })

  it('is taken back with its button: the clock goes, and the person stays on the cell', async () => {
    const { taken } = await open(waits())
    click(at(2))
    pressed('Önerimi geri çek')
    await settle()
    expect(taken).toEqual([['one']])
    expect(at(2).textContent).toBe('Meşe')
    expect(tip()).toBeNull()
    expect(text('.write-asked')).toBe('Öneriniz geri çekildi. Hücredeki değer değişmedi.')
    expect(document.activeElement).toBe(at(2))
  })

  it('of a colleague has no button, and says so', async () => {
    await open(waits({ isOwn: false }))
    click(at(2))
    expect(tip()).toContain('Firmanızdan başka biri önerdi.')
    expect(all('.cell-tip button')).toEqual([])
  })

  it('leads whoever decides to the list', async () => {
    const { onOpen } = await open(waits({ isOwn: false, canDecide: true }))
    click(at(2))
    expect(tip()).toBe('Onay bekliyor: ÇamOnaylanınca yazılır.Listeyi aç')
    pressed('Listeyi aç')
    expect(onOpen).toHaveBeenCalledOnce()
  })

  it('says that it cannot be accepted any more, as the server has read it', async () => {
    await open(waits({ isChanged: true }))
    expect(at(2).textContent).toBe('Meşe (Değer değişti, onaylanamaz: Çam)')
    click(at(2))
    expect(tip()).toBe(
      'Değer değişti, onaylanamaz: ÇamHücredeki değer, öneriden sonra değişti. Ana firma bu öneriyi onaylayamaz.Önerimi geri çek',
    )
  })

  it('says so at once to whoever has written over it, and leads them to the list', async () => {
    await open(
      waits({ path: 'note', value: 'yeni', before: 'eski', isOwn: false, canDecide: true }),
    )
    expect(at(2, 'Açıklama').textContent).toContain('Onay bekliyor: yeni')
    click(at(2, 'Açıklama'))
    press('y')
    typeInto('yeni')
    press('Enter', { ctrlKey: true })
    if (box() !== null) press('Enter')
    await settle()
    expect(at(2, 'Açıklama').textContent).toBe('yeni (Değer değişti, onaylanamaz: yeni)')
    click(at(2, 'Açıklama'))
    expect(tip()).toContain('Bu öneriyi yalnız reddedebilirsiniz.')
    expect(button('Listeyi aç')).toBeDefined()
  })

  it('says all that wait there, and that it is to be empty', async () => {
    await open(waits(), waits({ id: 'two', value: null, isOwn: false }))
    click(at(2))
    expect(tip()).toContain('Onay bekliyor: Çam, boş')
    expect(all('.cell-tip button')).toHaveLength(1)
  })

  it('has its mark also where nobody writes', async () => {
    await open(waits({ path: 'grove.soil', value: 'kil', isOwn: false }))
    expect(at(2, 'Koru toprağı').textContent).toBe('kum (Onay bekliyor: kil)')
  })

  it('opened with a finger says it in the sheet, and is taken back there', async () => {
    const { taken } = await open(waits())
    const tap = (): void => {
      act(() => {
        const event = new MouseEvent('pointerdown', { bubbles: true, cancelable: true })
        at(2).dispatchEvent(Object.assign(event, { pointerType: 'touch' }))
      })
      click(at(2))
    }
    tap()
    tap()
    expect(query('dialog.edit-sheet').textContent).toContain('Onay bekliyor: Çam')
    await act(() => new Promise((resolve) => setTimeout(resolve, 400)))
    const back = all('dialog.edit-sheet button').find(
      (one) => one.textContent === 'Önerimi geri çek',
    )
    if (back === undefined) throw new Error('no button')
    click(back)
    await settle()
    expect(taken).toEqual([['one']])
    expect(query('dialog.edit-sheet').textContent).not.toContain('Onay bekliyor')
  })

  it('is taken back by typing what stands there, when only the page has read that it waits', async () => {
    const { woods } = await open(waits({ path: 'note', value: 'yeni' }))
    click(at(2, 'Açıklama'))
    press('e')
    typeInto('eski')
    press('Enter', { ctrlKey: true })
    if (box() !== null) press('Enter')
    await settle()
    expect(woods.sent.map(({ changes, proposes }) => [changes, proposes])).toEqual([
      [{ note: 'eski' }, true],
    ])
  })
})

describe('the rows', () => {
  it('are not drawn anew for what has not changed', async () => {
    const { woods, tell } = await open(waits())
    const over = vi.spyOn(woods.writes, 'over')
    const drawn = (): readonly unknown[] =>
      over.mock.calls.flatMap(([row], n) =>
        row.id === treeId(2) ? [over.mock.results[n]?.value as unknown] : [],
      )
    tell(waits())
    tell(waits())
    expect(drawn().length).toBeGreaterThan(1)
    expect(new Set(drawn()).size).toBe(1)
    tell(waits({ value: 'oak' }))
    expect(new Set(drawn()).size).toBe(2)
  })
})

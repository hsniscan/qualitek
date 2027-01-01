import { describe, expect, it } from 'vitest'
import { installDialogDouble } from '../../test/dialog-double.ts'
import { tree } from '../../test/grid-fixtures.ts'
import { cellAt, click, press, query, setupGrid, text } from '../test-support.tsx'
import type { GridRow } from '../types.ts'
import {
  box,
  noTrees,
  openWoods,
  placeOf,
  settle,
  typeInto,
  type Woods,
} from '../write/test-table.tsx'

// Red and yellow cells in the table (decision 0034, section 9): how they look, and what becomes of them when somebody
// writes there (section 4a: whoever writes a place or empties it takes the text away, and undoing brings it back).

setupGrid()
installDialogDouble()

const marked: Partial<GridRow> = {
  texts: { care_day: 'K-014', species: 'Ladin' },
  doubts: [{ path: 'planted', rule: '$ahead' }],
}
const open = (): Promise<Woods> => {
  const row = { ...tree(2, { care_day: null, species: null, planted: '2030-01-01' }), ...marked }
  return openWoods({ kept: { ...noTrees(), trees: new Map([[2, row]]) } })
}
const at = (name: string): HTMLElement => cellAt(2, placeOf(name))
const isRed = (name: string): boolean => at(name).classList.contains('is-misfit')
const changes = ({ sent }: Woods): readonly unknown[] => sent.map((one) => one.changes)

describe('a marked cell', () => {
  it('has a sign and words beside its colour', async () => {
    await open()
    expect(at('Bakım günü').textContent).toBe('K-014 (bu sütuna uymuyor)')
    expect(at('Bakım günü').querySelector('svg')).not.toBeNull()
    expect(at('Bakım günü').querySelector('.mark')?.getAttribute('title')).toBe(
      'Bu sütuna uymuyor: K-014',
    )
    expect(at('Dikim tarihi').classList.contains('is-doubtful')).toBe(true)
    expect(at('Dikim tarihi').textContent).toBe(
      '01.01.2030 (Kontrol edin: Bu tarih bugünden sonra.)',
    )
    expect(cellAt(3, placeOf('Dikim tarihi')).querySelector('.mark')).toBeNull()
  })

  it('is told in full under the table, where somebody stands on it', async () => {
    await open()
    click(at('Bakım günü'))
    expect(text('.grid-active')).toContain('K-014 (bu sütuna uymuyor)')
    click(at('Dikim tarihi'))
    expect(text('.grid-active')).toContain('Kontrol edin: Bu tarih bugünden sonra.')
  })
})

describe('writing into it', () => {
  it('takes the text away at once, and Ctrl+Z brings it back with the empty value', async () => {
    const woods = await open()
    click(at('Bakım günü'))
    press('1')
    typeInto('12.05.2026')
    press('Enter')
    expect(isRed('Bakım günü')).toBe(false)
    await settle()
    expect(changes(woods)).toEqual([{ care_day: '2026-05-12' }])
    expect(at('Bakım günü').textContent).toBe('12.05.2026')
    press('z', { ctrlKey: true })
    await settle()
    expect(isRed('Bakım günü')).toBe(true)
    expect(at('Bakım günü').textContent).toContain('K-014')
    expect(query('.undo-done').textContent).toContain('12.05.2026')
    expect(query('.undo-done').textContent).toContain('K-014')
    press('y', { ctrlKey: true })
    await settle()
    expect(at('Bakım günü').textContent).toBe('12.05.2026')
  })

  it('Delete empties it, though there is no value in it', async () => {
    const woods = await open()
    click(at('Bakım günü'))
    press('Delete')
    await settle()
    expect(changes(woods)).toEqual([{ care_day: null }])
    expect(isRed('Bakım günü')).toBe(false)
    press('z', { ctrlKey: true })
    await settle()
    expect(isRed('Bakım günü')).toBe(true)
    expect(query('.undo-done').textContent).toContain('Geri alındı')
    press('y', { ctrlKey: true })
    await settle()
    expect(isRed('Bakım günü')).toBe(false)
    expect(at('Bakım günü').textContent).toBe('')
  })

  it('a box that is left empty sends nothing, whatever was typed in it before', async () => {
    const woods = await open()
    for (const [name, typed, way] of [
      ['Bakım günü', '1', 'Enter'],
      ['Tür', 'M', 'Tab'],
    ] as const) {
      click(at(name))
      press(typed)
      typeInto('')
      press(way)
      await settle()
      expect(isRed(name)).toBe(true)
      expect(text('.grid-status')).not.toContain('kaydedilmedi')
    }
    expect(changes(woods)).toEqual([])
    // What could not be read goes with it, as with Esc.
    click(at('Bakım günü'))
    press('1')
    typeInto('belki')
    press('Enter')
    await settle()
    expect(at('Bakım günü').classList.contains('is-refused')).toBe(true)
    click(at('Bakım günü'))
    press('Enter')
    typeInto('')
    press('Enter')
    await settle()
    expect(at('Bakım günü').classList.contains('is-refused')).toBe(false)
    expect(isRed('Bakım günü')).toBe(true)
    expect(changes(woods)).toEqual([])
  })

  it('a value that is not red is still emptied with its box', async () => {
    const woods = await open()
    click(at('Dikim tarihi'))
    press('1')
    typeInto('')
    press('Enter')
    await settle()
    expect(changes(woods)).toEqual([{ planted: null }])
  })

  it('only looking into it changes nothing, and its list begins with all there is to choose', async () => {
    const woods = await open()
    click(at('Tür'))
    press('Enter')
    expect(box()?.value).toBe('')
    expect(text('.cell-list')).toContain('Bu sütuna uymuyor: Ladin')
    expect(document.querySelectorAll('.cell-list [role="option"]').length).toBeGreaterThan(1)
    press('Escape')
    await settle()
    expect(changes(woods)).toEqual([])
    expect(isRed('Tür')).toBe(true)
  })

  it('leaves the texts of the other cells of the row', async () => {
    await open()
    click(at('Açıklama'))
    press('x')
    press('Enter')
    await settle()
    expect(isRed('Bakım günü')).toBe(true)
    expect(isRed('Tür')).toBe(true)
  })
})

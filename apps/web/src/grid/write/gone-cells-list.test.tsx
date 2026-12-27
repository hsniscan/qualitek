import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApiError } from '../../api/contract.ts'
import { all, cellAt, click, press, setupGrid } from '../test-support.tsx'
import type { GridView } from '../types.ts'
import { cellsTr } from './messages-cells.ts'
import { PLANTING } from './test-groups.tsx'
import {
  add,
  button,
  first,
  lines,
  open,
  pressIn,
  says,
  TOTAL,
  typeAt,
  values,
} from './test-new-rows.ts'
import { installDialogDouble } from '../../test/dialog-double.ts'
import {
  add as addOnPhone,
  clockOfPage,
  fill,
  looksLike,
  numberCell,
  openPhone,
  page,
  tap,
  touch,
} from './test-page.ts'
import { placeOf, settle, typeInto, type WoodsOptions } from './test-table.tsx'

// A column that is taken away while somebody fills in rows (decision 0024, section 5): what the list says of the cell,
// and what the next rows begin with.

setupGrid()
installDialogDouble()
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  clockOfPage.begin((now) => vi.spyOn(performance, 'now').mockImplementation(now))
})
afterEach(() => {
  vi.useRealTimers()
})

const unknown = (...paths: readonly string[]): Partial<ApiError> => ({
  code: 'unknown_field',
  recordRefusal: { fields: paths.map((path) => ({ path, code: 'unknown_field' })) },
})
/** Every row that says something of these fields is refused. */
const without =
  (...gone: readonly string[]): NonNullable<WoodsOptions['refusesNew']> =>
  (said) => {
    const named = gone.filter((path) => Object.hasOwn(said, path))
    return named.length === 0 ? undefined : unknown(...named)
  }
const less = (...gone: readonly string[]): GridView => ({
  ...PLANTING,
  columns: PLANTING.columns.filter(({ path }) => !gone.includes(path)),
})
const buttonsIn = (line: number): readonly string[] =>
  [...(all('.problem-line')[line]?.querySelectorAll('button') ?? [])].map((one) => one.textContent)
const onList = (): void => {
  click(cellAt(TOTAL - 1, placeOf('Boy')))
}

describe('a cell of a new row whose column is gone', () => {
  it('is listed by itself with what can be done, and the row is saved without it', async () => {
    const woods = await open({ refusesNew: without('height') })
    await first(woods)
    onList()
    await settle()
    expect(values(woods)).toHaveLength(2)
    expect(values(woods).at(-1)).not.toHaveProperty('height')
    expect(button('1 hücre kaydedilmedi')).toBeDefined()
    woods.tableGoes()
    woods.tableComes(less('height'))
    await woods.answerRows()
    expect(lines()).toHaveLength(1)
    expect(lines()[0]).toContain('W07Boy8Bu sütun artık yok ya da size açık değil.')
    expect(buttonsIn(0)).toEqual([cellsTr.copy, cellsTr.drop])
    pressIn(0, cellsTr.drop)
    expect(all('.problem-line')).toHaveLength(0)
  })

  it('keeps a name that was typed, to be copied, when what is known of the others is not', async () => {
    const woods = await open({ refusesNew: without('guards') })
    await first(woods)
    typeAt(0, '1. bekçi', 'K-014')
    press('Tab')
    press('Escape')
    await settle()
    onList()
    await settle()
    woods.tableGoes()
    woods.tableComes(less('guards[0]', 'guards[1]'))
    await woods.answerRows()
    expect(lines()).toHaveLength(1)
    expect(lines()[0]).toContain('W071. bekçiK-014')
    expect(buttonsIn(0)).toEqual([cellsTr.copy, cellsTr.drop])
  })

  it('is told by its name also where it came along with the row before, and the row stays', async () => {
    let gone: readonly string[] = []
    const woods = await open({ refusesNew: (said, id) => without(...gone)(said, id) })
    await first(woods)
    onList()
    await settle()
    gone = ['plot']
    add()
    typeInto('W20')
    press('Tab')
    onList()
    await settle()
    woods.tableGoes()
    woods.tableComes(less('plot'))
    await woods.answerRows()
    expect(lines()).toHaveLength(1)
    expect(lines()[0]).toContain('W20ParselP-1')
  })

  it('can be left alone also while its row is not saved', async () => {
    const refused = without('height')
    const woods = await open({
      refusesNew: (said, id) => refused(said, id) ?? { code: 'key_taken' },
    })
    await first(woods)
    onList()
    await settle()
    expect(values(woods)).toHaveLength(2)
    expect(button('1 satır kaydedilmedi')).toBeDefined()
    const line = lines().findIndex((one) => one.includes('Boy8'))
    expect(buttonsIn(line)).toEqual([cellsTr.go, cellsTr.copy, cellsTr.drop])
    pressIn(line, cellsTr.drop)
    expect(lines()).toHaveLength(1)
    expect(buttonsIn(0)).toContain('Satırdan vazgeç')
    expect(says(0, 'Ağaç no')).toContain('W07')
  })

  it('does not come along into the next row', async () => {
    const woods = await open({ refusesNew: without('height') })
    await first(woods)
    onList()
    await settle()
    add()
    expect([says(1, 'Boy'), says(1, 'Tür')]).toEqual(['', 'Meşe'])
    typeInto('W20')
    press('Tab')
    onList()
    await settle()
    expect(values(woods)).toHaveLength(3)
    expect(values(woods).at(-1)).toMatchObject({ tree_no: 'W20', species: 'oak' })
  })

  it('what only came along has the table read again, and nothing is said', async () => {
    let gone: readonly string[] = []
    const woods = await open({ refusesNew: (said, id) => without(...gone)(said, id) })
    await first(woods)
    onList()
    await settle()
    gone = ['species']
    add()
    typeInto('W20')
    press('Tab')
    const before = woods.writes.seen().outdated
    onList()
    await settle()
    expect(values(woods)).toHaveLength(3)
    expect(woods.writes.seen().outdated).toBe(before + 1)
    expect(all('.write-problems')).toHaveLength(0)
  })
})

describe('on the page of a phone', () => {
  it('the row is saved without the field, and what was typed there is listed', async () => {
    const woods = await openPhone({ view: PLANTING, refusesNew: without('height') })
    addOnPhone()
    fill('Bölge', 'B-1')
    await settle()
    fill('Ağaç no', 'W07')
    fill('Boy', '8')
    tap(page(), 'Kaydet')
    await settle()
    expect(values(woods)).toHaveLength(2)
    expect(values(woods).at(-1)).not.toHaveProperty('height')
    expect(woods.writes.seen().problems).toHaveLength(1)
  })

  it('whose number is taken as well is saved from its page, though the field is red there still', async () => {
    const refused = without('height')
    const woods = await openPhone({
      view: PLANTING,
      refusesNew: (said, id) =>
        refused(said, id) ?? (said['tree_no'] === 'W07' ? { code: 'key_taken' } : undefined),
    })
    addOnPhone()
    fill('Bölge', 'B-1')
    await settle()
    fill('Ağaç no', 'W07')
    fill('Boy', '8')
    tap(page(), 'Kaydet')
    await settle()
    clockOfPage.later()
    touch(numberCell(0))
    expect(looksLike('Boy', 'refused')).toBe(true)
    fill('Ağaç no', 'W09')
    tap(page(), 'Kaydet')
    await settle()
    expect(page()).toBeNull()
    expect(values(woods).at(-1)).toMatchObject({ tree_no: 'W09' })
    expect(woods.writes.seen().stuckRows.size).toBe(0)
  })
})

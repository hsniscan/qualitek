import { describe, expect, it } from 'vitest'
import { translator, type Locale } from '../../messages.ts'
import { column, linked, tree } from '../../test/grid-fixtures.ts'
import { cellText, cellView, type CellContext } from '../cell-value.ts'
import type { GridColumn, GridRow } from '../types.ts'
import type { CellWrites } from './cell-writes.ts'
import { answersOf, reasonOf, type ProblemCell } from './problem-lines.ts'

// "Somebody else has set this to ...": what stands there may be told only in part or not at all, and the sentence is
// one all the same (decision 0024, section 4).

const contextIn = (locale: Locale): CellContext => ({ t: translator(locale), locale, lists: {} })
const KEEPER = column('keeper', 'Bakan', 'user')
const GROVE: GridColumn = {
  ...column('grove', 'Koru', 'link'),
  write: { field: 'grove', required: false, link: true, within: ['keeper'] },
}

interface Said {
  readonly text: string
  readonly theirs: string
}
function saysOf(row: GridRow, own: GridColumn, locale: Locale = 'tr'): Said {
  const context = contextIn(locale)
  const writes = {
    known: () => row,
    standsIn: (_: string, one: GridColumn) => cellText(cellView(row, one, context), context),
    typedIn: () => 'K-7',
  } as unknown as CellWrites
  const cell = { text: 'K-7', state: 'asked', trouble: { code: 'conflict', asks: 'cell' } }
  const at = { record: row.id, column: own, cell } as unknown as ProblemCell
  return {
    text: reasonOf(writes, context, at).text,
    theirs: answersOf(writes, context, at).theirs,
  }
}
const some = { ...(linked('Koru 3') as object), hasHidden: true }

describe('what somebody else has made of a cell', () => {
  it.each<readonly [string, GridRow, GridColumn, Said]>([
    [
      'a value',
      tree(1, { grove: linked('Koru 3') }),
      GROVE,
      { text: 'Siz yazarken bir başkası burayı Koru 3 yaptı.', theirs: 'Koru 3 kalsın' },
    ],
    [
      'nothing',
      tree(1, { grove: null }),
      GROVE,
      { text: 'Siz yazarken bir başkası burayı boşalttı.', theirs: 'Boş kalsın' },
    ],
    [
      'one this person may not see',
      { ...tree(1), closed: ['grove'] },
      GROVE,
      {
        text: 'Siz yazarken bir başkası burayı değiştirdi. Şimdiki değeri görmeye yetkiniz yok.',
        theirs: 'Olduğu gibi kalsın',
      },
    ],
    [
      'one they see in part',
      tree(1, { grove: some }),
      GROVE,
      {
        text: 'Siz yazarken bir başkası burayı değiştirdi. Şimdi yazan: Koru 3, ayrıca görmeye yetkiniz olmayan kayıt var.',
        theirs: 'Olduğu gibi kalsın',
      },
    ],
    [
      // not "burayı Başka taraftan bir kişi yaptı": that would tell who has done it
      'a person who is not named to them',
      tree(1, { keeper: { other: true } }),
      KEEPER,
      {
        text: 'Siz yazarken bir başkası burayı değiştirdi. Şimdi yazan: Başka taraftan bir kişi.',
        theirs: 'Olduğu gibi kalsın',
      },
    ],
  ])('%s', (_, row, own, said) => {
    expect(saysOf(row, own)).toEqual(said)
  })

  it('in English as well', () => {
    expect(saysOf({ ...tree(1), closed: ['grove'] }, GROVE, 'en')).toEqual({
      text: 'While you were typing someone else changed this. You may not see what stands there now.',
      theirs: 'Keep it as it is',
    })
    expect(saysOf(tree(1, { keeper: { other: true } }), KEEPER, 'en').text).toBe(
      'While you were typing someone else changed this. It now says: Someone from another party.',
    )
  })
})

it('a cell that does not fit is named without its value where that is not told', () => {
  const context = contextIn('tr')
  const row: GridRow = {
    ...tree(1, { grove: some }),
    can: { delete: false, assign: false, writable: ['grove'] },
  }
  const writes = {
    columns: [KEEPER, GROVE],
    known: () => row,
    standsIn: (_: string, one: GridColumn) => cellText(cellView(row, one, context), context),
  } as unknown as CellWrites
  const trouble = { code: 'link_mismatch', fields: [{ path: 'grove', code: 'link_mismatch' }] }
  const own = { ...KEEPER, write: { field: 'keeper', required: false } }
  const cell = { text: 'K-7', value: 'k7', state: 'refused', trouble }
  const at = { record: row.id, column: own, cell } as unknown as ProblemCell
  expect(reasonOf(writes, context, at).text).toBe(
    'Koru, yazdığınız Bakan ile uyuşmuyor. Koru boşaltılsın mı?',
  )
})

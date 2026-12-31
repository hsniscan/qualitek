import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cellAt, click, setupGrid } from '../test-support.tsx'
import type { GridView } from '../types.ts'
import { GROUPS, openGroups, type Grouped } from './test-groups.tsx'
import { lines, pressIn, type } from './test-new-rows.ts'
import { placeOf, settle } from './test-table.tsx'

// What the person reads and answers when a place is called something else than when they typed (decision 0031, K87).

setupGrid()
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
})
afterEach(() => {
  vi.useRealTimers()
})

const RENAMED: GridView = {
  ...GROUPS,
  columns: GROUPS.columns.map((column) => {
    const name = { tr: 'Gece bekçisi', en: 'Night guard' }
    return column.path === 'guards[0]' ? { ...column, label: name, name } : column
  }),
}

/** Half a text is in the first place when the table is read again. */
async function renamed(): Promise<Grouped> {
  const woods = await openGroups()
  click(cellAt(2, placeOf('1. bekçi')))
  type('K-014')
  woods.tableGoes()
  woods.tableComes(RENAMED)
  await settle()
  await woods.answerRows()
  return woods
}

describe('a place that has another name now', () => {
  it('is told with both names, and nothing is written', async () => {
    const woods = await renamed()
    expect(woods.sent).toHaveLength(0)
    expect(lines()).toEqual([
      expect.stringContaining('Bu yerin adı değişti: 1. bekçi → Gece bekçisi.'),
    ])
    expect(lines()[0]).toContain('Yine de kaydet')
    expect(lines()[0]).toContain('Sil')
  })

  it('takes what was typed once they say so', async () => {
    const woods = await renamed()
    lines()
    pressIn(0, 'Yine de kaydet')
    await settle()
    expect(woods.sent.map(({ changes }) => changes)).toEqual([
      {
        guards: {
          set: [
            { slot: 0, id: 'g14', name: expect.objectContaining({ tr: 'Gece bekçisi' }) as object },
          ],
        },
      },
    ])
  })

  it('stays as it is when they delete it', async () => {
    const woods = await renamed()
    lines()
    pressIn(0, 'Sil')
    await settle()
    expect(woods.sent).toHaveLength(0)
    expect(woods.writes.seen().unsaved).toBe(0)
  })
})

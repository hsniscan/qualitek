import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { all, cellAt, click, press, setupGrid } from '../test-support.tsx'
import { openGroups, type Grouped } from './test-groups.tsx'
import { box, placeOf, settle, typeInto } from './test-table.tsx'

// The red text an upload has left in a cell of links (decision 0034 §4a): opened, what it names is chosen, and no number
// of it goes before the person has agreed.

setupGrid()
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
})
afterEach(() => {
  vi.useRealTimers()
})

const at = (row: number): HTMLElement => cellAt(row, placeOf('Tabelalar'))
const pause = async (): Promise<void> => {
  act(() => {
    vi.advanceTimersByTime(200)
  })
  await settle()
}
/** As the server does it: links in the place of a text go only with that text (`drops`), where a part would be gone. */
async function openRed(
  text: string,
  left: readonly string[],
): Promise<Grouped & { stands: string }> {
  const world = { stands: text }
  const woods = await openGroups({
    texts: () => ({ signs: text }),
    refuses: (changes) => {
      const { signs } = changes as {
        signs?: { add?: readonly object[]; replace?: readonly object[]; drops?: string }
      }
      const isLeft = (signs?.add?.length ?? 0) > 0 && left.length > 0
      // Emptied it goes as a whole, where the request says of which text that is said.
      const isOther = signs?.replace?.length === 0 && signs.drops !== undefined
      if ((!isLeft && !isOther) || signs?.drops === world.stands) return undefined
      const gone = isOther ? world.stands.split(', ') : [...left]
      return { recordRefusal: { fields: [{ path: 'signs', code: 'text_left', left: gone }] } }
    },
  })
  return Object.assign(world, woods)
}
const open = async (): Promise<void> => {
  click(at(2))
  press('Enter')
  await pause()
}
const changes = ({ sent }: Grouped): readonly unknown[] => sent.map((one) => one.changes)
const line = (): HTMLElement | undefined => {
  const button = document.querySelector<HTMLElement>('.write-problems')
  if (button?.getAttribute('aria-expanded') === 'false') click(button)
  return all('.problem-line')[0]
}
const answer = (name: string): void => {
  const found = [...(line()?.querySelectorAll('button') ?? [])].find(
    (one) => one.textContent === name,
  )
  if (found === undefined) throw new Error(`no button ${name}`)
  click(found)
}
const ADDED = { signs: { add: [{ id: 's1' }, { id: 's2' }], remove: [] } }

describe('a red cell that names several', () => {
  it('opens with what was found chosen, and Enter links all of it', async () => {
    const woods = await openRed('T-1, T-2', [])
    await open()
    expect(box()?.value).toBe('T-1; T-2')
    press('Enter')
    press('Escape')
    await settle()
    expect(changes(woods)).toEqual([ADDED])
    expect(at(2).textContent).toBe('T-1, T-2')
  })

  it('names what was not found, and takes it out only when the person agrees', async () => {
    const woods = await openRed('T-1, T-2, T-9', ['T-9'])
    await open()
    expect(box()?.value).toBe('T-1; T-2')
    expect(document.querySelector('.cell-list')?.textContent).toContain(
      'Programda yok ya da size açık değil: T-9.',
    )
    press('Enter')
    press('Escape')
    await settle()
    expect(line()?.textContent).toContain('T-9 hücreden kalkacak.')
    answer('Kaldır ve kaydet')
    await settle()
    const agreed = { signs: { ...ADDED.signs, drops: 'T-1, T-2, T-9' } }
    expect(changes(woods)).toEqual([ADDED, agreed])
    expect(at(2).textContent).toBe('T-1, T-2')
    expect(document.querySelector('.write-problems')).toBeNull()
    press('z', { ctrlKey: true })
    await settle()
    expect(at(2).textContent).toContain('T-1, T-2, T-9')
  })

  it('stays as it was when the person does not agree', async () => {
    const woods = await openRed('T-1, T-9', ['T-9'])
    await open()
    press('Enter')
    press('Escape')
    await settle()
    answer('Vazgeç')
    await settle()
    expect(changes(woods)).toHaveLength(1)
    expect(at(2).textContent).toContain('T-1, T-9')
  })

  it('is asked about again where another text stands there by then', async () => {
    const woods = await openRed('T-1, T-9', ['T-9'])
    await open()
    press('Enter')
    press('Escape')
    await settle()
    woods.stands = 'T-1, T-9, T-8'
    // The row is read anew while the question stands: it was asked of the text before.
    woods.byOther(2, {}, { signs: woods.stands })
    await woods.renew()
    expect(woods.writes.known('tree-2')?.texts).toEqual({ signs: woods.stands })
    answer('Kaldır ve kaydet')
    await settle()
    expect(changes(woods)).toHaveLength(2)
    expect(changes(woods)[1]).toEqual({
      signs: { add: [{ id: 's1' }], remove: [], drops: 'T-1, T-9' },
    })
    expect(line()?.textContent).toContain('hücreden kalkacak.')
  })

  it('has one that fits several told and not chosen', async () => {
    await openGroups({
      texts: () => ({ signs: 'T-1, T-4' }),
      added: new Map([
        [
          'signs',
          [
            { id: 's4', label: 'T-4' },
            { id: 's5', label: 'T-4' },
          ],
        ],
      ]),
    })
    await open()
    expect(box()?.value).toBe('T-1')
    expect(document.querySelector('.cell-list')?.textContent).toContain(
      'Birden çok kayda uyuyor, listeden seçin: T-4.',
    )
  })

  it.each(['Enter', 'elsewhere'])(
    'asks before a number goes that was not in the box, when that is emptied (%s)',
    async (way) => {
      const woods = await openRed('T-1, T-9', ['T-9'])
      await open()
      typeInto('')
      if (way === 'Enter') {
        press('Enter')
        press('Escape')
      } else click(at(4))
      await settle()
      expect(woods.rowAtServer(2).texts).toEqual({ signs: 'T-1, T-9' })
      expect(line()?.textContent).toContain('T-1, T-9 hücreden kalkacak.')
      answer('Kaldır ve kaydet')
      await settle()
      expect(changes(woods).at(-1)).toEqual({ signs: { replace: [], drops: 'T-1, T-9' } })
      expect(at(2).textContent).not.toContain('T-9')
    },
  )

  it('that is emptied loses a text all of which was in the box, and nothing is asked', async () => {
    const woods = await openRed('T-1, T-2', [])
    await open()
    typeInto('')
    press('Enter')
    press('Escape')
    await settle()
    expect(changes(woods)).toEqual([{ signs: { replace: [], drops: 'T-1, T-2' } }])
    expect(at(2).textContent).not.toContain('T-2')
  })

  it('that is emptied does not take away a text that came there meanwhile', async () => {
    const woods = await openRed('T-1, T-2', [])
    await open()
    typeInto('')
    woods.stands = 'T-7, T-8'
    woods.byOther(2, {}, { signs: woods.stands })
    press('Enter')
    press('Escape')
    await settle()
    expect(line()?.textContent).toContain('T-7, T-8 hücreden kalkacak.')
    expect(woods.rowAtServer(2).texts).toEqual({ signs: 'T-7, T-8' })
  })

  it.each(['Tab', 'elsewhere'])(
    'that was only looked at is not written by leaving it (%s)',
    async (way) => {
      const woods = await openRed('T-1, T-2', [])
      await open()
      expect(box()?.value).toBe('T-1; T-2')
      if (way === 'Tab') press('Tab')
      else click(at(4))
      await settle()
      expect(changes(woods)).toEqual([])
      expect(at(2).textContent).toContain('T-1, T-2')
    },
  )

  it('leaves what was typed where the answer comes after it', async () => {
    const late: (() => void)[] = []
    const woods = await openGroups({
      texts: () => ({ signs: 'T-1, T-2' }),
      beforeNames: () =>
        new Promise((resolve) => {
          late.push(resolve)
        }),
    })
    await open()
    typeInto('T-3')
    expect(late).toHaveLength(1)
    late[0]?.()
    await settle()
    expect(box()?.value).toBe('T-3')
    expect(changes(woods)).toEqual([])
  })

  it('is emptied with Delete as well', async () => {
    const woods = await openRed('T-1, T-9', ['T-9'])
    click(at(2))
    press('Delete')
    await settle()
    expect(changes(woods)).toEqual([{ signs: { replace: [], drops: 'T-1, T-9' } }])
    expect(document.querySelector('.write-problems')).toBeNull()
  })

  it('that was only looked at, or passed with Enter, stays as it was', async () => {
    const woods = await openRed('T-1, T-2', [])
    await open()
    press('Escape')
    click(at(1))
    press('Delete')
    await settle()
    expect(changes(woods)).toHaveLength(1)
    press('Enter')
    await pause()
    typeInto('T-3')
    press('Enter')
    await pause()
    // The one below has come open by itself.
    expect(box()?.value).toBe('T-1; T-2')
    press('Enter')
    press('Escape')
    await settle()
    expect(changes(woods)).toHaveLength(2)
  })
})

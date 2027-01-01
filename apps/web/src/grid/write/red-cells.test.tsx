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
      const { signs } = changes as { signs?: { add?: readonly object[]; drops?: string } }
      const isLeft = (signs?.add?.length ?? 0) > 0 && left.length > 0
      if (!isLeft || signs?.drops === world.stands) return undefined
      return { recordRefusal: { fields: [{ path: 'signs', code: 'text_left', left: [...left] }] } }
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
    answer('Kaldır ve kaydet')
    await settle()
    expect(changes(woods)).toHaveLength(2)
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

  it('that is emptied loses the text, and nothing is asked', async () => {
    const woods = await openRed('T-1, T-9', ['T-9'])
    await open()
    typeInto('')
    press('Enter')
    press('Escape')
    await settle()
    expect(changes(woods)).toEqual([{ signs: { replace: [] } }])
    expect(at(2).textContent).not.toContain('T-9')
  })

  it('is emptied with Delete as well', async () => {
    const woods = await openRed('T-1, T-9', ['T-9'])
    click(at(2))
    press('Delete')
    await settle()
    expect(changes(woods)).toEqual([{ signs: { replace: [] } }])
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

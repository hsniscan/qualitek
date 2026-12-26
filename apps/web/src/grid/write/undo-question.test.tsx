import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it } from 'vitest'
import { translator } from '../../messages.ts'
import { setupDom } from '../../test/harness.tsx'
import type { CellWrites } from './cell-writes.ts'
import type { UndoSeen } from './undoing.ts'
import { UndoQuestion } from './UndoQuestion.tsx'

// Before "Undo" or "Redo" deletes a record (decision 0023, NK-3 §3): which one, by the whole of its number, since there
// is a W07 in many drawings and the one that is meant is often not on the screen.

const getContainer = setupDom()

const NUMBER = 'WOOD-1002 / 03 / W07'
const PLOT = { type: 'plot', label: { tr: 'Bölge', en: 'Plot' } }
type Question = NonNullable<UndoSeen['question']>

it.each<readonly [string, Partial<Question>, string]>([
  ['its opening is taken back', {}, `Son yaptığınız, ${NUMBER} satırını açmaktı.`],
  ['its return is taken back', { was: 'return' }, `silinmiş ${NUMBER} kaydını geri getirmekti.`],
  ['its deletion is done again', { was: 'deletion' }, `${NUMBER} bütün bilgileriyle`],
  ['it is no record of the table', { of: PLOT }, `${NUMBER} numaralı kaydı açmaktı`],
])('names all of the number when %s', (_name, more, text) => {
  let question: Question | null = null
  const writes = {
    view: { id: 'trees' },
    store: { answer: () => undefined },
    seen: () => ({ undoIn: () => ({ question }) }),
    isUnsavedRow: () => false,
    nameOf: () => (more.of === undefined ? NUMBER : ''),
  } as unknown as CellWrites
  const context = { t: translator('tr'), locale: 'tr', lists: {} } as const
  const root = createRoot(getContainer())
  const draw = (): void => {
    act(() => {
      root.render(<UndoQuestion key="one" {...{ writes, context }} />)
    })
  }
  draw()
  question = { id: 'press', record: 'r1', name: NUMBER, canDelete: true, ...more }
  draw()
  const dialog = document.querySelector('dialog[open]')
  expect(dialog?.querySelector('h2')?.textContent).toBe(`${NUMBER} silinsin mi?`)
  expect(dialog?.textContent).toContain(text)
  // and each of them deletes a record
  expect(dialog?.querySelector('.button-primary')?.classList).toContain('button-danger')
  act(() => {
    root.unmount()
  })
})

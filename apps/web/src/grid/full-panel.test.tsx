import { act } from 'react'
import { expect, it } from 'vitest'
import { createRoot } from 'react-dom/client'
import { setupDom } from '../test/harness.tsx'
import { FullPanel } from './FullPanel.tsx'

// What stands beside the table (decision 0023, NK-3): a browser may close it by itself, as Chrome does when Escape is
// pressed again and again. What has to be asked about first is still there then.

const getContainer = setupDom()

it.each([
  ['something in it has to be asked about first', true, true],
  ['nothing is to be asked', undefined, false],
] as const)('closed by the browser alone, %s', (_name, isAskedFirst, isThere) => {
  let asked = 0
  const root = createRoot(getContainer())
  act(() => {
    root.render(
      <FullPanel
        {...{ title: 'Row', closeLabel: 'Close', ...(isAskedFirst && { isAskedFirst }) }}
        onClose={() => {
          asked += 1
        }}
      >
        what is in it
      </FullPanel>,
    )
  })
  const dialog = document.querySelector('dialog')
  act(() => {
    dialog?.close()
    dialog?.dispatchEvent(new Event('close'))
  })
  expect(dialog?.open).toBe(isThere)
  expect(asked).toBeGreaterThan(0)
  act(() => {
    root.unmount()
  })
})

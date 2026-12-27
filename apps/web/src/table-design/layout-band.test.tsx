import { expect, it } from 'vitest'
import { click, ok } from '../test/harness.tsx'
import { DESIGN } from './test-design.ts'
import {
  all,
  band,
  button,
  DESIGNS,
  find,
  openPanel,
  pass,
  QUIET,
  REVERT,
  said,
} from './test-panel.tsx'

// The last change was how the table is arranged for everybody (decision 0031, 6b-6): the answer carries numbers in place of
// the name of a column, and taking it back says of no column.

const AT = '2026-12-27T10:00:00.000Z'
const undo = {
  ...{ patchId: 'patch-1', is: 'arrange', at: AT, isUsed: false },
  counts: { moved: 1, hidden: 2, shown: 0 },
}
const layout = { columns: [], hidden: [], ready: [] }

it('the panel opens, says what it was, and takes it back', async () => {
  const change = { id: 'patch-2', versionId: 'version-2', at: AT }
  const site = await openPanel(
    {},
    {
      [DESIGNS]: ok({ ...DESIGN, layout, undo }),
      [REVERT]: ok({ result: 'applied', change }, 201),
    },
  )
  expect(said()).toContain('Ortak düzen değişti.')
  const rows = all('.design-row').length
  expect(rows).toBeGreaterThan(DESIGN.columns.length - 1)

  site.api.routes.set(DESIGNS, ok({ ...DESIGN, layout, baseVersionId: 'version-2' }))
  await click(button('Geri al'))
  await pass(QUIET)
  expect(site.api.calledWith(REVERT).map(({ body }) => body)).toMatchObject([
    { patchId: 'patch-1' },
  ])
  expect(band()).toBe('Ortak düzen eski haline döndü.')
  expect(find('Geri al')).toBeUndefined()
  expect(all('.design-row')).toHaveLength(rows)
})

// @vitest-environment node
import { createHash } from 'node:crypto'
import { afterEach, expect, it, vi } from 'vitest'
import { writeXlsx } from './xlsx-writer.ts'

// The file of the rows that were not written (8-6) is the same to the byte as before exports used the writer too.

afterEach(() => {
  vi.useRealTimers()
})

it('writes the file it always wrote', async () => {
  // The zip keeps the clock of the wall, so this is the same in every zone.
  vi.useFakeTimers({ now: new Date(2026, 0, 2, 3, 4, 6) })
  const file = writeXlsx({
    name: 'Kaynak & Boru',
    rows: [
      { cells: ['Ağaç', '=1+1', 12, { date: '2026-03-01' }] },
      { cells: [null, true, { text: '001', number: 1 }, 'a\nb'], isApart: true },
    ],
    wide: 4,
  })
  const hash = createHash('sha256').update(new Uint8Array(await file.arrayBuffer()))
  expect(hash.digest('hex')).toMatchInlineSnapshot(
    `"140f959029b1afa82a2e8b7e9c32f27a6f1d52b81abebd27474597f682b4952c"`,
  )
})

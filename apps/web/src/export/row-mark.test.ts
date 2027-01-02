// @vitest-environment node
import { createHmac, randomBytes } from 'node:crypto'
import { expect, it } from 'vitest'
import { RowMarks, saidBy } from './row-mark.ts'

it('makes the key of a field as the contract says', () => {
  const marks = new RowMarks()
  for (const path of ['weight', 'left.heat', 'box.box_no', 'crew[1]', 'ağırlık']) {
    const key = randomBytes(16)
    marks.setRow(key.toString('base64url'))
    const field = createHmac('sha256', key).update(path).digest().subarray(0, 16)
    expect(marks.fieldKey(path)).toBe(field.toString('base64url'))
    const code = createHmac('sha256', field).update('s=1+1').digest().toString('base64url')
    expect(marks.digest(path, 's=1+1')).toBe(code.slice(0, 5))
    expect(marks.digestBy(field.toString('base64url'), 's=1+1')).toBe(code.slice(0, 5))
  }
})

it.each([
  // FIELD_KEY_VECTORS of the contract (libs/engine, records/export/contract.ts).
  ['AAECAwQFBgcICQoLDA0ODw', 'weight', 'pD_5V8DelywXz5kty94tlA'],
  ['AAECAwQFBgcICQoLDA0ODw', 'left.heat', '2KCPzVl0wfojw5WCzRtrbA'],
  ['__jx6uPc1c7HwLmyq6Sdlg', 'box.öş_ğ', 'ZQg3d-kJyfDIk-pb9xLClw'],
])('makes the very key the server makes: %s %s', (cellKey, path, fieldKey) => {
  const marks = new RowMarks()
  marks.setRow(cellKey)
  expect(marks.fieldKey(path)).toBe(fieldKey)
})

it('tells apart what only looks the same', () => {
  const said = [
    saidBy(null),
    saidBy('e'),
    saidBy('12'),
    saidBy(12),
    saidBy('x', 'cut'),
    saidBy('x'),
    saidBy('Görmeye yetkiniz yok', 'closed'),
    saidBy('Görmeye yetkiniz yok'),
    saidBy(true),
  ]
  expect(new Set(said).size).toBe(said.length)
  expect(saidBy(0.1 + 0.2)).toBe(saidBy(0.3))
  expect(saidBy({ number: 12, format: '0.0"x"' })).toBe(saidBy(12))
})

// The value of a new record by the name of its field, which may be a name every object has.
import { expect, it } from 'vitest'
import type { SettledWrite } from '../../src/records/model/settle.ts'
import { valueOf } from '../../src/records/write/settled-row.ts'

const write = (data: object): SettledWrite => ({ data }) as unknown as SettledWrite

it('is the number that was given, else what the request says, else nothing', () => {
  const row = { write: write({ mark: 'A', no: 'typed' }), numbers: { no: 'TK-001' } }
  expect(['no', 'mark', 'other'].map((field) => valueOf(row, field))).toEqual(['TK-001', 'A', null])
})

it('of a field called constructor is its own', () => {
  expect(valueOf({ write: write({}), numbers: {} }, 'constructor')).toBeNull()
  expect(valueOf({ write: write({ constructor: 'Acme' }), numbers: {} }, 'constructor')).toBe(
    'Acme',
  )
})

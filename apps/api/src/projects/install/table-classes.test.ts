// The text of the query over `operation` (decision 0013 §11). What it finds in a real project is in
// membership-operation.db.test.ts and revert.db.test.ts.
import { describe, expect, it } from 'vitest'
import { scriptedDb } from '../../test-support/scripted-db.ts'
import { stopQueries } from './table-classes.ts'

describe('the operations that stop an undo', () => {
  it('leaves membership operations out, besides those of installations', async () => {
    const { tx, statements } = scriptedDb([{ when: /./, rows: [{ stops: false }] }])
    const found = stopQueries('0190a000-0000-7000-8000-0000000000b1').find(
      ({ table }) => table === 'operation',
    )
    await found?.query.execute(tx)
    expect(statements).toEqual([
      expect.stringMatching(
        /^select exists \(select 1 from "operation" t where t\.project_id = \$1::uuid and \( t\.kind <> 'membership' and not exists \(select 1 from definition_patch p .*\)\) as stops$/,
      ),
    ])
  })
})

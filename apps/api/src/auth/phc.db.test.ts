// The JavaScript PHC parser and the database's auth_phc_ok accept and reject the same strings.
import { createScratchDatabase, teardown, type ScratchDatabase } from '@qualitek/db/testing'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PHC_SAMPLES } from '../test-support/phc-samples.ts'
import { CURRENT_PARAMS, DUMMY_PREFIX, encodePhc, parsePhc } from './password.ts'

let db: ScratchDatabase | undefined
let owner: pg.Client | undefined

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
})

afterAll(async () => {
  await teardown([owner], db)
})

describe('PHC strings: JavaScript and SQL agree', () => {
  it.each(PHC_SAMPLES)('%s → %s', async (sample, accepted) => {
    if (owner === undefined) throw new Error('not connected')
    const r = await owner.query<{ ok: boolean }>('select public.auth_phc_ok($1) as ok', [sample])

    expect(r.rows[0]?.ok).toBe(accepted)
    expect(parsePhc(sample) !== null).toBe(accepted)
  })

  it('accepts what the API writes, including the dummy parameters', async () => {
    if (owner === undefined) throw new Error('not connected')
    const written = encodePhc(CURRENT_PARAMS, Buffer.alloc(16, 5), Buffer.alloc(32, 6))
    const r = await owner.query<{ ok: boolean }>('select public.auth_phc_ok($1) as ok', [
      `${DUMMY_PREFIX}${written.split('$').at(-1) ?? ''}`,
    ])
    const own = await owner.query<{ ok: boolean }>('select public.auth_phc_ok($1) as ok', [written])

    expect(r.rows[0]?.ok).toBe(true)
    expect(own.rows[0]?.ok).toBe(true)
  })
})

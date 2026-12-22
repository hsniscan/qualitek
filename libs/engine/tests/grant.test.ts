// Permission as a value (decision 0014 §1): what does not compile is as much a part of these tests as what runs; the
// '@ts-expect-error' lines fail the type check when one of them starts to compile.
/* eslint-disable @typescript-eslint/no-misused-spread, @typescript-eslint/no-unsafe-class-instance-assignment --
   the misuse is what is tested */
import { describe, expect, it } from 'vitest'
import type { RecordGrant } from '../src/index.ts'
import { as } from './support.ts'

describe('a grant is made only by the access layer', () => {
  const read = as('sub').record('job', 'read')
  if (read === null) throw new Error('no grant')

  it('cannot be written by hand', () => {
    // @ts-expect-error it is a class with a private field
    const forged: RecordGrant = { type: 'job', action: 'read', permits: [] }
    expect(forged.permits).toEqual([])
  })

  it('cannot be copied, with or without changes', () => {
    // @ts-expect-error a copy has no private field
    const same: RecordGrant = { ...read }
    // @ts-expect-error nor has a changed one
    const other: RecordGrant = { ...read, action: 'delete', type: 'proof', permits: [] }
    // and at run time a copy carries nothing over
    expect([Object.keys(same), other.permits]).toEqual([[], []])
    expect(() => {
      Object.assign(read, { action: 'delete' })
    }).toThrow(TypeError)
  })

  it('is for its action', () => {
    // @ts-expect-error reading is not deleting
    const erase: RecordGrant<'delete'> = read
    const some: RecordGrant = read
    expect([erase.action, some.action]).toEqual(['read', 'read'])
    const linked = as('sub').reference('job')
    // @ts-expect-error seeing a link is not reading the record
    const record: RecordGrant | null = linked
    expect(record).toBe(linked)
  })
})

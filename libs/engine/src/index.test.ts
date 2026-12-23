import { describe, expect, it } from 'vitest'
import * as engine from './index.ts'

describe('@qualitek/engine', () => {
  it('exposes its package name', () => {
    expect(engine.LIBRARY_NAME).toBe('@qualitek/engine')
  })

  it('gives out nothing that makes a grant, marks or parties by hand', () => {
    const makers = [
      'RecordGrant',
      'ReferenceGrant',
      'RowMarks',
      'RowParties',
      'rowMarks',
      'rowParties',
    ]
    expect(Object.keys(engine).filter((name) => makers.includes(name))).toEqual([])
  })
})

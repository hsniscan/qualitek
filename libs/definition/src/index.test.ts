import { describe, expect, it } from 'vitest'
import { LIBRARY_NAME } from './index.ts'

describe('@qualitek/definition', () => {
  it('exposes its package name', () => {
    expect(LIBRARY_NAME).toBe('@qualitek/definition')
  })
})

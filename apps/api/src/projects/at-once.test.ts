import { describe, expect, it } from 'vitest'
import { createAtOnce } from './at-once.ts'

describe('requests of one person at the same time', () => {
  it('are as many as the limit; one that ends makes room for one', () => {
    const atOnce = createAtOnce(2)
    const [first, second] = [atOnce.enter('a'), atOnce.enter('a')]
    expect(first).not.toBeNull()
    expect(second).not.toBeNull()
    expect(atOnce.enter('a')).toBeNull()
    first?.()
    expect(atOnce.enter('a')).not.toBeNull()
    expect(atOnce.enter('a')).toBeNull()
  })

  it('are counted for each person', () => {
    const atOnce = createAtOnce(1)
    const leave = atOnce.enter('a')
    expect(atOnce.enter('b')).not.toBeNull()
    leave?.()
    expect(atOnce.enter('b')).toBeNull()
    expect(atOnce.enter('a')).not.toBeNull()
  })
})

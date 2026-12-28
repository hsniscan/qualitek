import { describe, expect, it } from 'vitest'
import { isBesideCard, readStep, type Entry } from './card-place.ts'

const MODULE = '/projects/p/m/lifts'
const CARD = `${MODULE}/list/r/lift/1`
const step = (base: string): object => ({ card: { person: 'me', depth: 1, base, from: null } })
const entry = (path: string, state: unknown = null): Entry => ({ path, state })

describe('isBesideCard', () => {
  it.each([
    ['from the table to its card', entry(`${MODULE}/list`), entry(CARD), true],
    ['back to the module it was opened at', entry(CARD, step('module')), entry(MODULE), true],
    ['on from there again', entry(MODULE), entry(CARD, step('module')), true],
    ['to a module that opens another table', entry(CARD, step('table')), entry(MODULE), false],
    ['to another table', entry(CARD), entry(`${MODULE}/other`), false],
    ['to the same tab of another module', entry(CARD), entry('/projects/p/m/halls/list'), false],
    ['between two tables without a card', entry(`${MODULE}/list`), entry(`${MODULE}/list`), false],
    ['away from the tables', entry(CARD), entry('/projects/p/people'), false],
  ])('%s', (_, before, now, is) => {
    expect(isBesideCard(before, now)).toBe(is)
  })
})

describe('readStep', () => {
  it('takes what this person has left there, and nothing else', () => {
    expect(readStep(step('table'), 'me')).toMatchObject({ depth: 1 })
    expect(readStep(step('table'), 'other')).toBeNull()
    expect(readStep({ card: { person: 'me', depth: 0 } }, 'me')).toBeNull()
    expect(readStep(null, 'me')).toBeNull()
  })
})

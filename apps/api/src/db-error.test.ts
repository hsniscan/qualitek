import { describe, expect, it } from 'vitest'
import { connectionFailureOf, invalidArgumentOf } from './db-error.ts'

const qk010 = (message: string): Error => Object.assign(new Error(message), { code: 'QK010' })

describe('connectionFailureOf', () => {
  it.each([
    'Connection terminated unexpectedly',
    'Client has encountered a connection error and is not queryable',
  ])('knows the driver error without a code: %j', (message) => {
    const error = new Error(message)
    expect(connectionFailureOf(error)).toBe(error)
    expect(connectionFailureOf(new Error(`${message}.`))).toBeUndefined()
  })
})

describe('invalidArgumentOf', () => {
  it.each([
    ['app: invalid argument p_name', 'p_name'],
    ['auth: invalid argument p_display_name', 'p_display_name'],
  ])('reads the argument of %j', (message, argument) => {
    expect(invalidArgumentOf(qk010(message))).toBe(argument)
  })

  it.each([
    'x: invalid argument p_name',
    'authx: invalid argument p_name',
    ' app: invalid argument p_name',
    'app: invalid argument p_name ',
    'app: invalid argument name',
    'app: something else',
  ])('ignores any other message: %j', (message) => {
    expect(invalidArgumentOf(qk010(message))).toBeUndefined()
  })

  it('needs SQLSTATE QK010 on an Error', () => {
    const other = Object.assign(new Error('app: invalid argument p_name'), { code: '23514' })
    expect(invalidArgumentOf(other)).toBeUndefined()
    expect(
      invalidArgumentOf({ code: 'QK010', message: 'app: invalid argument p_name' }),
    ).toBeUndefined()
  })
})

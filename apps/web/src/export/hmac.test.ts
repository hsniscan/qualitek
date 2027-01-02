// @vitest-environment node
import { createHmac, randomBytes } from 'node:crypto'
import { expect, it } from 'vitest'
import { Hmac } from './hmac.ts'

it('says what the one of Node says, for every length around the ends of blocks', () => {
  const mac = new Hmac()
  for (let length = 0; length < 200; length += 1) {
    const key = randomBytes(1 + (length % 64))
    const text = (length % 3 === 0 ? 'ğ' : 'a') + 'x1;'.repeat(70).slice(0, length)
    mac.setKey(key)
    const own = Buffer.from(mac.of(text)).toString('hex')
    expect(own).toBe(createHmac('sha256', key).update(text).digest('hex'))
  }
})

it('takes the longest text a cell may have', () => {
  const [mac, key, text] = [new Hmac(), randomBytes(16), 'ş€'.repeat(16_383)]
  mac.setKey(key)
  expect(Buffer.from(mac.of(text))).toEqual(createHmac('sha256', key).update(text).digest())
})

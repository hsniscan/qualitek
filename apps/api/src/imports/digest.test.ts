import { expect, it } from 'vitest'
import { chunkDigest } from './digest.ts'

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text)

it('is that of the bytes: the same rows written in another way are another body', () => {
  expect(chunkDigest(bytes('abc'))).toBe(
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  )
  expect(chunkDigest(bytes('{"part":1}'))).toBe(chunkDigest(bytes('{"part":1}')))
  expect(chunkDigest(bytes('{"part":1}'))).not.toBe(chunkDigest(bytes('{ "part": 1 }')))
})

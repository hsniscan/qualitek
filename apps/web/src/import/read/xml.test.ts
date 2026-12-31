import { describe, expect, it } from 'vitest'
import { parseXml } from './xml.ts'

describe('a part that comes in pieces', () => {
  it('keeps the letters that are cut between two pieces', async () => {
    const text = 'İğüşöç € \u{1f600}'
    const bytes = new TextEncoder().encode(`<t>${text}</t>`)
    for (let cut = 2; cut < bytes.length; cut++) {
      let read = ''
      const pieces = async function* (): AsyncGenerator<Uint8Array> {
        yield bytes.subarray(0, cut)
        yield await Promise.resolve(bytes.subarray(cut))
      }
      await parseXml(pieces(), { text: (part) => (read += part) })
      expect(read, `cut at ${String(cut)}`).toBe(text)
    }
  })
})

// The marks of an exported file (decision 0035 §4).
import { FIELD_KEY_VECTORS } from '@qualitek/engine'
import { describe, expect, it } from 'vitest'
import { TEST_SECRET } from '../test-support/fakes.ts'
import { exportMarks, fieldKey } from './export-marks.ts'

const marks = exportMarks(TEST_SECRET)
const at = { projectId: '3f1c0a52-7a39-4f0b-9b0e-0d6c1f0a7e11', type: 'sample' }
const record = { id: '9d2b6c1e-52f4-4a51-8a0c-6f7e1d2c3b4a', seq: 7n }

/** As a page does it, with what a browser has. */
async function inBrowser(cellKey: string, path: string): Promise<string> {
  const bytes = Uint8Array.from(atob(cellKey.replaceAll('-', '+').replaceAll('_', '/')), (c) =>
    c.charCodeAt(0),
  )
  const how = { name: 'HMAC', hash: 'SHA-256' }
  const key = await crypto.subtle.importKey('raw', bytes, how, false, ['sign'])
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(path))
  const text = btoa(String.fromCharCode(...new Uint8Array(mac).subarray(0, 16)))
  return text.replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/u, '')
}

describe('the key of a field', () => {
  it.each(FIELD_KEY_VECTORS)('of $path is the one of the contract', async (one) => {
    expect(fieldKey(one.cellKey, one.path)).toBe(one.fieldKey)
    expect(await inBrowser(one.cellKey, one.path)).toBe(one.fieldKey)
  })
})

describe('a mark', () => {
  it('gives back the record, its last change and the key of its cells', () => {
    const { mark, cellKey } = marks.seal(at, record)
    expect(marks.open(at, mark)).toEqual({ ...record, cellKey })
  })

  it('is another one every time, and so is the key', () => {
    const all = Array.from({ length: 50 }, () => marks.seal(at, record))
    expect(new Set(all.map(({ mark }) => mark)).size).toBe(50)
    expect(new Set(all.map(({ cellKey }) => cellKey)).size).toBe(50)
  })

  it('is as long whatever the number in it', () => {
    const long = marks.seal(at, { ...record, seq: 2n ** 62n }).mark
    expect(long).toHaveLength(marks.seal(at, { ...record, seq: 0n }).mark.length)
  })

  it('is not known in another project or type, with another secret, or with any character changed', () => {
    const { mark } = marks.seal(at, record)
    expect(marks.open({ ...at, type: 'other' }, mark)).toBeNull()
    expect(marks.open({ ...at, projectId: record.id }, mark)).toBeNull()
    expect(exportMarks(`${TEST_SECRET}x`).open(at, mark)).toBeNull()
    for (const n of mark.split('').keys())
      expect(
        marks.open(at, `${mark.slice(0, n)}${mark[n] === 'A' ? 'B' : 'A'}${mark.slice(n + 1)}`),
      ).toBeNull()
    for (const no of ['', 'x', ' ', mark.slice(1), `${mark}=`, `${mark} `])
      expect(marks.open(at, no)).toBeNull()
  })
})

describe('the mark of the file', () => {
  it('keeps the paths in their order, and its length says nothing of a name', () => {
    const paths = ['no', 'box.öş']
    const mark = marks.sealPaths(at, paths)
    expect(marks.openPaths(at, mark)).toEqual(paths)
    expect(marks.sealPaths(at, ['no'])).toHaveLength(mark.length)
  })

  it('is no mark of a row, nor the other way round', () => {
    expect(marks.open(at, marks.sealPaths(at, ['no']))).toBeNull()
    expect(marks.openPaths(at, marks.seal(at, record).mark)).toBeNull()
  })
})

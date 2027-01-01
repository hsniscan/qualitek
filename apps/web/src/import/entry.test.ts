import { IMPORT_LIMITS as ENGINE } from '@qualitek/engine/records'
import { describe, expect, it } from 'vitest'
import { usableEntry, type ImportEntry } from './entry.ts'
import { IMPORT_LIMITS as READER } from './read/limits.ts'
import { ENTRY } from './test-import.ts'

const entry = (id: string, more: Partial<ImportEntry> = {}): ImportEntry => ({
  ...ENTRY,
  id,
  ...more,
})
const both = { canCreate: true, canUpdate: true }

describe('the entry a file is uploaded with (X36)', () => {
  it('is the first that opens and changes, or the first that only changes, by the rights', () => {
    const all = [entry('u', { mode: 'update' }), entry('a'), entry('b')]
    expect(usableEntry(all, both)?.id).toBe('a')
    expect(usableEntry(all, { canCreate: false, canUpdate: true })?.id).toBe('u')
    expect(usableEntry(all, { canCreate: false, canUpdate: false })).toBeNull()
  })

  it.each([{ submits: true }, { match: [] }, { mode: 'insert' as const }])(
    'is not one that cannot be uploaded again: %o',
    (more) => {
      expect(usableEntry([entry('a', more)], both)).toBeNull()
    },
  )

  it('is also one whose numbers the program gives, when its rows are found by them', () => {
    expect(usableEntry([entry('a', { isNumbered: true })], both)?.id).toBe('a')
    const inserts = entry('a', { isNumbered: true, mode: 'insert', match: [] })
    expect(usableEntry([inserts], both)).toBeNull()
  })

  it('counts the rows as the reader does', () => {
    expect(ENGINE.fileRows).toBe(READER.rows)
  })
})

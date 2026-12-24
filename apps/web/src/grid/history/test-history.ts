import type { PastChange, PastField, RecordHistory } from '../../api/records-client.ts'

// A history as the server gives it, with made-up names. Whatever looks like an id must never be read on screen.

export const uuid = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

export const field = (path: string, name: string, more: Partial<PastField> = {}): PastField => ({
  ...{ path, name: { tr: name, en: `${name} en` }, type: 'text' },
  ...more,
})
export const change = (
  path: string,
  old: unknown,
  now: unknown,
  more: Partial<PastChange> = {},
): PastChange => ({ path, old, new: now, byEngine: false, ...more })

/** Of a record, and in which place. */
export const linked = (n: number, key: string | null, position = 0, more: object = {}): object => ({
  ...{ id: uuid(n), key, position },
  ...more,
})

type Operation = RecordHistory['operations'][number]
/** The changes as they were written; the server gives them the other way round. */
export const operation = (
  n: number,
  written: readonly PastChange[],
  more: Partial<Operation> = {},
): Operation => ({
  ...{ operationId: uuid(900 + n), kind: 'edit', at: '2026-12-25T11:32:00.000Z' },
  actor: { id: uuid(1), name: 'Ada Örnek' },
  changes: written.toReversed(),
  ...more,
})
export const page = (
  operations: readonly Operation[],
  more: Partial<RecordHistory> = {},
): RecordHistory => ({
  ...{ operations: [...operations], fields: [], lists: {}, next: null, stamp: 'first' },
  ...more,
})

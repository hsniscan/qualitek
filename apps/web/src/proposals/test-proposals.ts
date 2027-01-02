import type { Proposal, ProposalGroup } from '../api/proposals-schema.ts'

// Values of lifts that wait for a yes: the program has never heard of any.

export const NORTH = { id: 'north', name: 'Kuzey Montaj' }
export const SOUTH = { id: 'south', name: 'Güney Boru' }
export const STAMP = 'first'

export function waits(id: string, record: string, more: Partial<Proposal> = {}): Proposal {
  return {
    ...{ id, recordId: record, recordKey: record.toUpperCase(), path: 'note', status: 'open' },
    ...{ before: null, value: 'yeni', now: null, isChanged: false, isUnreadable: false },
    ...{ isOvertaken: false, isUndone: false, askedAt: '2027-01-02T09:00:00.000Z' },
    ...{ askedBy: { id: 'ada', name: 'Ada Örnek' }, party: NORTH, moved: null },
    ...{ upload: { runId: 'run', fileName: 'ornek.xlsx' }, decidedAt: null, decidedBy: null },
    ...{ note: null, canDecide: true, canWithdraw: false },
    ...more,
  }
}
export function groupOf(like: string, rows: readonly Proposal[]): ProposalGroup {
  const [first] = rows
  return {
    ...{ like, party: first?.party ?? null, upload: first?.upload ?? null, values: rows.length },
    records: new Set(rows.map(({ recordId }) => recordId)).size,
    paths: [...new Set(rows.map(({ path }) => path))],
    ...{ from: '2027-01-02T09:00:00.000Z', until: '2027-01-02T10:00:00.000Z' },
  }
}

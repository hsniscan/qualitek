import type { Proposal, ProposalGroup, ProposalPage } from '../api/proposals-schema.ts'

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
const both = (text: string): { readonly tr: string; readonly en: string } => ({
  tr: text,
  en: text,
})
const option = (id: string, text: string): object => ({ id, label: both(text), active: true })
const FIELDS: ProposalPage['fields'] = {
  note: { name: both('Not'), type: 'text' },
  lift_no: { name: both('Asansör no'), type: 'text' },
  day: { name: both('Gün'), type: 'date' },
  // no table of lifts has a column for these
  'rt.result': { name: both('RT (Radiography), Result'), type: 'choice', list: 'results' },
  'ut.result': { name: both('UT (Ultrasonic), Result'), type: 'choice', list: 'results' },
  'rt.length': { name: both('RT (Radiography), Length'), type: 'number', unit: 'mm' },
}
/** As the server names the places of an answer, and no other; 'mystery' it has no name for. */
export function namesFor(rows: readonly Proposal[]): Pick<ProposalPage, 'fields' | 'lists'> {
  const fields = Object.fromEntries(
    Object.entries(FIELDS).filter(([path]) => rows.some((one) => one.path === path)),
  )
  const hasList = Object.values(fields).some(({ list }) => list !== undefined)
  const results = [option('acc', 'Accepted'), option('rej', 'Rejected')] as never
  return { fields, lists: hasList ? { results } : {} }
}
export const NAMES = namesFor(Object.keys(FIELDS).map((path) => waits(path, 'r', { path })))

export function groupOf(like: string, rows: readonly Proposal[]): ProposalGroup {
  const [first] = rows
  return {
    ...{ like, party: first?.party ?? null, upload: first?.upload ?? null, values: rows.length },
    records: new Set(rows.map(({ recordId }) => recordId)).size,
    paths: [...new Set(rows.map(({ path }) => path))],
    ...{ from: '2027-01-02T09:00:00.000Z', until: '2027-01-02T10:00:00.000Z' },
  }
}

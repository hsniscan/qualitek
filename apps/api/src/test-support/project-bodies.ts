// Every writing route inside a project with a body it accepts, by its path after the project. A new
// route is added here; busy.test.ts and trash.db.test.ts fail for one that is missing.
import { INVITATION, PARTY, USER, WRITES } from './people.ts'

export const PROJECT_BODIES: Readonly<Record<string, object>> = {
  ...Object.fromEntries(Object.values(WRITES).map(({ path, body }) => [path, body])),
  '/imports/:runId/parties': { ...WRITES.addParty.body, person: USER.userId },
  '/install': { id: INVITATION, packages: ['base'] },
  '/install/template': { id: INVITATION, templateId: PARTY },
  '/install/revert': { id: INVITATION, installId: PARTY },
  '/templates': { id: INVITATION, name: 'Örnek Şablon' },
  // Asking for the effect and confirming it are the same route: both need a slot.
  '/roles/change': {
    ...{ id: INVITATION, baseVersionId: PARTY, confirmed: null },
    change: { kind: 'rename', role: 'clerk', label: { tr: 'Masa', en: 'Desk' } },
  },
  '/roles/revert': { id: INVITATION, patchId: PARTY, confirmed: null },
  '/views/:viewId/columns': {
    ...{ id: INVITATION, person: USER.userId, baseVersionId: PARTY, confirmed: true },
    column: { label: 'Paint', type: 'text', after: 'number' },
  },
  '/views/:viewId/columns/many': {
    ...{ id: INVITATION, person: USER.userId, baseVersionId: PARTY, confirmed: true },
    ...{ columns: [{ label: 'Paint', type: 'text' }], open: [] },
  },
  '/views/:viewId/columns/archive-many': {
    ...{ id: INVITATION, person: USER.userId, baseVersionId: PARTY },
    fields: ['number'],
  },
  '/views/:viewId/columns/rename': {
    ...{ id: INVITATION, person: USER.userId, baseVersionId: PARTY, confirmed: true },
    ...{ field: 'number', label: 'Paint' },
  },
  '/views/:viewId/columns/archive': {
    ...{ id: INVITATION, person: USER.userId, baseVersionId: PARTY, confirmed: true },
    field: 'number',
  },
  '/views/:viewId/columns/restore': {
    ...{ id: INVITATION, person: USER.userId, baseVersionId: PARTY, confirmed: true },
    ...{ field: 'number', label: 'Paint' },
  },
  '/views/:viewId/columns/options': {
    ...{ id: INVITATION, person: USER.userId, baseVersionId: PARTY, confirmed: true },
    ...{ field: 'number', names: [], added: ['North'], closed: [], opened: [] },
  },
  '/views/:viewId/columns/places': {
    ...{ id: INVITATION, person: USER.userId, baseVersionId: PARTY, confirmed: true },
    ...{ field: 'number', names: [{ place: 0, label: 'First' }], added: [], removesLast: false },
  },
  '/views/:viewId/groups/:group/fields': {
    ...{ id: INVITATION, person: USER.userId, baseVersionId: PARTY, confirmed: true },
    column: { label: 'Paint', type: 'text' },
  },
  '/views/:viewId/layout': {
    ...{ id: INVITATION, person: USER.userId, baseVersionId: PARTY, confirmed: true },
    ...{ order: ['number'], hidden: [] },
  },
  '/views/:viewId/columns/revert': { id: INVITATION, person: USER.userId, patchId: PARTY },
  '/cards/:type/layout': {
    ...{ id: INVITATION, person: USER.userId, baseVersionId: PARTY, confirmed: true },
    ...{ tabs: [], hidden: [] },
  },
  '/cards/:type/layout/revert': { id: INVITATION, person: USER.userId, patchId: PARTY },
}

/** The routes that are a POST but only read: what is asked for does not belong in an address. */
export const ASKING_BODIES: Readonly<Record<string, object>> = {
  '/records/:type/query': {},
  '/records/:type/count': {},
  '/records/:type/export': {},
  '/records/:type/export/rows': {
    ids: ['9d2b6c1e-52f4-4a51-8a0c-6f7e1d2c3b4a'],
    columns: ['weld_no'],
  },
  '/records/:type/export/open': { fileMark: 'x', marks: ['x'] },
  '/records/:type/options': { field: 'company', for: 'filter' },
  '/record-search': { text: 'ISO-1' },
  '/records/:type/import/compare': {
    ...{ importId: 'weld_log_import', runId: null, opens: [], standIn: {} },
    rows: [{ row: 1, as: null, cells: { weld_no: { value: 'W01' } } }],
  },
  '/records/:type/import/opens': { importId: 'weld_log_import', opens: [] },
}

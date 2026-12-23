import type { ProjectRoles, RoleAnswer, RoleDetails } from '../api/roles-client.ts'

// A made-up project for the tests of the "Roles" page (rule 9: no real data; rule 1: the page must
// not know a role, a table or a field by its id). Ids are English, names Turkish: an id on the screen
// is found by the tests.

export const VERSION_1 = '33333333-3333-4333-8333-333333333331'
export const VERSION_2 = '33333333-3333-4333-8333-333333333332'
export const CHANGE_1 = '44444444-4444-4444-8444-444444444441'
export const SEEN = 'a'.repeat(64)

type Type = ProjectRoles['types'][number]
type Field = Type['fields'][number]
type Part = Field['parts'][number]

const label = (tr: string): Record<string, string> => ({ tr, en: `${tr} (en)` })

export const part = (path: string, tr: string, over: Partial<Part> = {}): Part => ({
  path,
  label: label(tr),
  builtIn: null,
  kind: 'value',
  to: null,
  writers: 'role',
  alwaysSeen: false,
  parts: [],
  ...over,
})
export const field = (path: string, tr: string, over: Partial<Field> = {}): Field => ({
  ...part(path, tr),
  parts: [],
  ...over,
})

const ALL = ['read', 'create', 'update', 'delete', 'export', 'import'] as const

export const DOC: Type = {
  id: 'doc',
  label: label('Belge'),
  module: 'area',
  actions: [...ALL, 'assign'],
  fields: [
    field('doc_no', 'Belge numarası', { alwaysSeen: true }),
    field('title', 'Başlık'),
    field('secret', 'Kimlik belgesi'),
    field('sides', 'Malzeme', {
      kind: 'group',
      parts: [part('sides.grade', 'Kalite'), part('sides.heat', 'Döküm numarası')],
    }),
    field('signed_on', 'İmza tarihi', { writers: 'listed' }),
    field('doc_state', 'Belge akışı', { builtIn: 'state', writers: 'platform' }),
    field('created_at', '', { label: null, builtIn: 'created_at', writers: 'platform' }),
  ],
}
export const ITEM: Type = {
  id: 'item',
  label: label('Kalem'),
  module: 'area',
  actions: [...ALL],
  fields: [field('item_no', 'Kalem numarası', { alwaysSeen: true }), field('weight', 'Ağırlık')],
}
export const NOTE: Type = {
  id: 'note',
  label: label('Not'),
  module: 'store',
  actions: [...ALL],
  fields: [field('note_text', 'Metin')],
}

const grants: RoleDetails['grants'] = {
  party_scope: 'all',
  modules: ['area', 'store'],
  records: {
    doc: ['read', 'create', 'update', 'export'],
    item: ['read', 'export'],
    note: ['read'],
  },
  definition: 'none',
  ai_spend: false,
  manage_users: false,
}

export const roleDetails = (over: Partial<RoleDetails> = {}): RoleDetails => ({
  id: 'checker_role',
  label: label('Denetçi'),
  description: null,
  package: 'sample_package',
  partyKind: 'main_contractor',
  needsParty: false,
  restricted: false,
  admin: false,
  grants,
  editableFields: { doc: ['signed_on'] },
  refusal: null,
  assignable: true,
  cannotOpen: {},
  held: [],
  onlyAdmin: false,
  people: { active: 0, inactive: 0, invitations: 0 },
  ...over,
})

export const LEAD_ROLE = roleDetails({
  id: 'lead_role',
  label: label('Şef'),
  restricted: true,
  admin: true,
  onlyAdmin: true,
  grants: { ...grants, definition: 'edit', manage_users: true, ai_spend: true },
  editableFields: {},
  people: { active: 1, inactive: 0, invitations: 0 },
})
export const CHECKER_ROLE = roleDetails({
  description: label('Belgeleri denetler.'),
  people: { active: 2, inactive: 1, invitations: 3 },
})
export const CREW_ROLE = roleDetails({
  id: 'crew_role',
  label: label('Ekip'),
  partyKind: 'subcontractor',
  needsParty: true,
  grants: {
    ...grants,
    party_scope: 'own',
    modules: ['area'],
    records: { doc: ['read'], note: ['read'] },
    hidden_fields: { doc: ['secret'] },
  },
  editableFields: {},
})
export const DUTY_ROLE = roleDetails({
  id: 'duty_role',
  label: label('Onaylayan'),
  cannotOpen: { doc: ['signed_on'] },
  held: [
    {
      kind: 'approve',
      at: '/workflows/doc_flow/steps/sign/approve_roles',
      labels: [label('Belge akışı'), label('İmza')],
      reason: 'last_role',
    },
    {
      kind: 'edit',
      at: '/record_types/doc/fields/signed_on/editable_by',
      labels: [label('Belge'), label('İmza tarihi')],
      reason: 'last_role',
    },
    {
      kind: 'point',
      at: '/workflows/doc_flow/steps/look/points',
      labels: [label('Belge akışı'), label('Bakış')],
      reason: 'inspection_point',
    },
  ],
})

/** GET /api/projects/:projectId/roles as the account owner sees it. */
export const projectRoles = (over: Partial<ProjectRoles> = {}): ProjectRoles => ({
  versionId: VERSION_1,
  projectStatus: 'active',
  canManage: true,
  outdated: false,
  languages: ['tr', 'en'],
  limits: { roles: 50, label: 80, description: 300 },
  endsInstallUndo: false,
  lastChange: null,
  modules: [
    { id: 'area', label: label('Saha') },
    { id: 'store', label: label('Depo') },
    { id: 'screens', label: label('Ekranlar') },
  ],
  types: [DOC, ITEM, NOTE],
  startsHidden: { doc: ['secret'] },
  cannotGive: [],
  roles: [LEAD_ROLE, CHECKER_ROLE, CREW_ROLE, DUTY_ROLE],
  ...over,
})

/** What a manager who is no account owner is told that he cannot give. */
export const MANAGER_LIMITS: NonNullable<ProjectRoles['cannotGive']> = [
  { kind: 'definition', level: 'edit' },
  { kind: 'manage_users' },
  { kind: 'ai_spend' },
  { kind: 'module', module: 'screens' },
  { kind: 'record', type: 'item', action: 'export', module: true },
  { kind: 'field', type: 'doc', action: 'update', path: 'signed_on' },
  { kind: 'list', list: 'edit', at: '/record_types/doc/fields/signed_on/editable_by', labels: [] },
]

/** The same roles for a project manager: his own role and the one above him are locked. */
export const managerRoles = (over: Partial<ProjectRoles> = {}): ProjectRoles =>
  projectRoles({
    cannotGive: MANAGER_LIMITS,
    roles: [
      { ...LEAD_ROLE, refusal: 'restricted_role', assignable: false },
      CHECKER_ROLE,
      { ...CREW_ROLE, refusal: 'own_role' },
      DUTY_ROLE,
    ],
    ...over,
  })

/** The same roles for somebody who only reads them. */
export const readerRoles = (): ProjectRoles => {
  const all = projectRoles()
  return {
    ...all,
    canManage: false,
    cannotGive: null,
    roles: all.roles.map((role) => ({
      ...role,
      refusal: 'forbidden' as const,
      assignable: false,
      people: null,
    })),
  }
}

type Effect = Extract<RoleAnswer, { result: 'effect' }>

/** The change that wrote the roles of the page, and whoever looks at it can take it back. */
export const lastChange = (
  over: Partial<NonNullable<ProjectRoles['lastChange']>> = {},
): NonNullable<ProjectRoles['lastChange']> => ({
  id: CHANGE_1,
  action: 'grants',
  role: 'checker_role',
  label: { tr: 'Denetçi', en: 'Checker' },
  at: '2026-12-22T10:00:00.000Z',
  by: { isMe: true, name: null },
  canRevert: true,
  ownerOnlyUndo: false,
  ...over,
})

export const effectAnswer = (
  effect: Partial<Effect['effect']> = {},
  over: Partial<Omit<Effect, 'effect' | 'result'>> = {},
): Effect => ({
  result: 'effect',
  seen: SEEN,
  effect: {
    role: 'checker_role',
    change: 'changed',
    scope: { before: 'all', after: 'all' },
    wider: false,
    gained: [],
    lost: [],
    dropped: [],
    dutiesLeft: [],
    startsHidden: {},
    opensHidden: {},
    cannotOpen: {},
    emptied: [],
    filled: [],
    ...effect,
  },
  people: { active: 0, inactive: 0, invitations: 0 },
  ownerOnlyUndo: false,
  problem: null,
  ...over,
})

export const appliedAnswer = (
  over: Partial<Extract<RoleAnswer, { result: 'applied' }>['change']> = {},
): Extract<RoleAnswer, { result: 'applied' }> => ({
  result: 'applied',
  change: {
    id: CHANGE_1,
    action: 'grants',
    role: 'checker_role',
    versionId: VERSION_2,
    at: '2026-12-22T10:00:00.000Z',
    moved: 0,
    cleared: 0,
    revoked: 0,
    ...over,
  },
})

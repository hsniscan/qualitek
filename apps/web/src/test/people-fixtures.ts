import type {
  AccountPeople,
  AccountPerson,
  AccountPersonProject,
} from '../api/account-people-client.ts'
import type { InvitationPreview } from '../api/invitations-client.ts'
import type {
  Invitation,
  Member,
  Party,
  ProjectPeople,
  ProjectRole,
} from '../api/project-people-client.ts'
import { PROJECT_1 } from './fixtures.ts'

// Made-up people, parties and invitations for the people and invitation pages' tests (rule 9: no
// real data). The roles are made up too: the pages must not know any role by its key.

export const PARTY_1 = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1'
export const MEMBER_1 = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1'
export const PERSON_1 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'
export const INVITATION_1 = 'ffffffff-ffff-4fff-8fff-fffffffffff1'
export const EVENT_1 = '77777777-7777-4777-8777-777777777771'
/** The shape of a real key (43 characters of base64url), with nothing behind it. */
export const INVITE_TOKEN = 'uydurma-anahtar_'.padEnd(43, 'x')

export const party = (overrides: Partial<Party> = {}): Party => ({
  id: PARTY_1,
  name: 'Deneme Ana Yüklenici',
  kind: 'main_contractor',
  ...overrides,
})

export const projectRole = (overrides: Partial<ProjectRole> = {}): ProjectRole => ({
  key: 'site_lead',
  label: { tr: 'Saha sorumlusu', en: 'Site lead' },
  partyKind: 'main_contractor',
  needsParty: false,
  seesAll: true,
  restricted: false,
  assignable: true,
  admin: false,
  ...overrides,
})

export const member = (overrides: Partial<Member> = {}): Member => ({
  id: MEMBER_1,
  userId: PERSON_1,
  displayName: 'Birinci Kişi',
  email: 'birinci@ornek.test',
  roleKeys: ['site_lead'],
  partyId: PARTY_1,
  active: true,
  isAccountOwner: false,
  personRemoved: false,
  activatedAt: '2026-12-03T08:00:00.000Z',
  canChange: true,
  ...overrides,
})

export const invitation = (overrides: Partial<Invitation> = {}): Invitation => ({
  id: INVITATION_1,
  email: 'davetli@ornek.test',
  roleKeys: ['site_lead'],
  partyId: PARTY_1,
  state: 'open',
  createdAt: '2026-12-04T08:00:00.000Z',
  expiresAt: '2026-12-11T08:00:00.000Z',
  canChange: true,
  ...overrides,
})

/** GET /api/projects/:projectId/people as the account owner sees it. */
export const projectPeople = (overrides: Partial<ProjectPeople> = {}): ProjectPeople => ({
  level: 'owner',
  members: [member()],
  invitations: [invitation()],
  parties: [party()],
  roles: [projectRole()],
  ...overrides,
})

export const accountPersonProject = (
  overrides: Partial<AccountPersonProject> = {},
): AccountPersonProject => ({
  id: PROJECT_1,
  name: 'Deneme Sahası',
  active: true,
  party: party(),
  roles: [{ key: 'site_lead', label: { tr: 'Saha sorumlusu', en: 'Site lead' } }],
  deleted: false,
  soleManager: false,
  ...overrides,
})

export const accountPerson = (overrides: Partial<AccountPerson> = {}): AccountPerson => ({
  userId: PERSON_1,
  displayName: 'Birinci Kişi',
  email: 'birinci@ornek.test',
  isOwner: true,
  active: true,
  personRemoved: false,
  openInvitations: 1,
  projects: [accountPersonProject()],
  ...overrides,
})

/** GET /api/accounts/:accountId/people. */
export const accountPeople = (overrides: Partial<AccountPeople> = {}): AccountPeople => ({
  people: [accountPerson()],
  events: [
    {
      id: EVENT_1,
      action: 'owner_added',
      createdAt: '2026-12-05T08:00:00.000Z',
      actorName: 'Birinci Kişi',
      personName: 'İkinci Kişi',
    },
  ],
  ...overrides,
})

/** POST /api/invitations/preview for an invitation that can be accepted. */
export const openPreview = (): InvitationPreview => ({
  state: 'open',
  invitation: {
    accountName: 'Örnek Yapı',
    projectName: 'Deneme Sahası',
    roleLabels: [{ tr: 'Saha sorumlusu', en: 'Site lead' }],
    partyName: 'Deneme Ana Yüklenici',
    maskedEmail: 'd•••@o•••',
    expiresAt: '2026-12-11T08:00:00.000Z',
    timezone: 'Europe/Istanbul',
  },
})

// Every way the functions of the company templates can refuse and its HTTP answer, in one table (decision
// 0033, "Sunucu"; the pattern of roles/outcomes.ts). A missing or a spare line does not compile, and an
// outcome that is not listed for its function is a broken contract (500).
import type { ProjectErrorReply } from '../project-reply.ts'

const PROJECT = ['not_authenticated', 'not_found', 'forbidden', 'project_archived'] as const
const ACCOUNT = ['not_authenticated', 'not_found', 'forbidden', 'account_inactive'] as const

export const DRAFT_FAILURES = [...PROJECT, 'setup_pending'] as const
export const SAVE_FAILURES = [
  ...DRAFT_FAILURES,
  // The definition is not the one that was checked any more.
  'state_changed',
  // The id is used by another request.
  'conflict',
  'template_name_taken',
  'template_limit_reached',
  'template_total_reached',
] as const
export const RENAME_FAILURES = [...ACCOUNT, 'template_gone', 'template_name_taken'] as const
export const REMOVE_FAILURES = [...ACCOUNT, 'template_gone'] as const

export const FOR_PROJECT_FAILURES = [
  'not_authenticated',
  'not_found',
  'forbidden',
  'template_gone',
] as const

export type TemplateFailure =
  | (typeof SAVE_FAILURES)[number]
  | (typeof RENAME_FAILURES)[number]
  | (typeof REMOVE_FAILURES)[number]

const STATUS: Readonly<Record<TemplateFailure, ProjectErrorReply['status']>> = {
  not_authenticated: 401,
  forbidden: 403,
  not_found: 404,
  account_inactive: 409,
  project_archived: 409,
  setup_pending: 409,
  state_changed: 409,
  conflict: 409,
  template_gone: 409,
  template_name_taken: 409,
  template_limit_reached: 409,
  template_total_reached: 409,
}

export const failureReply = (code: TemplateFailure): ProjectErrorReply => ({
  ok: false,
  status: STATUS[code],
  code,
})

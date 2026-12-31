// Opening a company for an upload (decision 0034 §4, "Firma"): after the upload is opened and before its first part. A
// company is no record: the right is that of the page of the companies, and the function of the database asks for it and
// for the upload under its lock. Undoing the upload closes the company again when nothing uses it (engine, import/undo.ts).
import { withFieldErrors } from '../field-errors.ts'
import { validateParty, type PartyInput } from '../people/input.ts'
import { failureReply } from '../people/outcomes.ts'
import { openImportParty } from '../people/project-people-sql.ts'
import { fieldReply, NAME_REFUSED } from '../people/project-routes.ts'
import type { PeopleAccess } from '../projects/access/route-access.ts'
import { parseId } from '../projects/ids.ts'
import { projectRoute, replyOk, type Validated } from '../projects/project-route.ts'
import { samePerson } from '../records/same-person.ts'
import type { ImportRoute } from './routes.ts'
import { runParams, type OneRun } from './run-input.ts'

interface CompanyInput extends PartyInput {
  readonly person: string
}

function validate({ person, ...rest }: Record<string, unknown>): Validated<CompanyInput> {
  const who = parseId(person)
  if (who === null) return { ok: false, fields: [{ field: 'person', rule: 'invalid' }] }
  const party = validateParty(rest)
  return party.ok ? { ok: true, value: { ...party.value, person: who } } : party
}

export const partyRoutes: ImportRoute = (app, scoped, { logger }) => {
  projectRoute<CompanyInput, { readonly tokenHash: Buffer }, OneRun, PeopleAccess>(app, scoped, {
    method: 'post',
    path: '/imports/:runId/parties',
    mode: 'write',
    access: { kind: 'people', level: 'manager' },
    params: runParams,
    validate,
    beforeScope: async ({ tokenHash, ...asked }) => {
      const same = await samePerson(asked)
      return same.ok ? { ok: true, value: { tokenHash } } : same
    },
    handler: async (tx, scope, input, { tokenHash }, { params: { runId } }) => {
      const caller = { tokenHash, projectId: scope.projectId }
      const called = await withFieldErrors({ p_name: NAME_REFUSED }, () =>
        openImportParty(tx, caller, runId, input),
      )
      if (!called.ok) return fieldReply(called.problem)
      const opened = called.value
      if (!opened.ok) return failureReply(opened.outcome)
      const { outcome, partyId } = opened
      return replyOk({ id: partyId }, outcome === 'created' ? 201 : 200, () => {
        const of = { userId: scope.userId, projectId: scope.projectId }
        logger.info(`party ${outcome} by an upload`, { ...of, runId, partyId })
      })
    },
  })
}

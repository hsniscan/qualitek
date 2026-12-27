// The order of the columns of a table for everybody, and which of them start hidden (decision 0031, "6b-6'nın
// tarifi", Adım 2): what it has of its own; the steps of a change are in flow.ts. Nothing is taken from anybody by it:
// whoever may see a column that starts hidden opens it on their own screen.
import { randomBytes } from 'node:crypto'
import { jsonEqual } from '@qualitek/definition'
import type { ProjectScope, ScopedDb } from '@qualitek/db/query'
import { planArrange } from '@qualitek/engine'
import type { Logger } from '../../logger.ts'
import type { AccessReader } from '../access/access-reader.ts'
import type { ProjectReply } from '../project-reply.ts'
import { readDocument } from '../roles/change-sql.ts'
import type { Entered } from './before-scope.ts'
import { changeTable, type TableRequest } from './flow.ts'
import type { Asked } from './handlers.ts'
import type { LayoutInput } from './input.ts'
import { failureReply } from './outcomes.ts'

/**
 * By this what a person arranges on their own screen knows upon which arrangement it was made. Never from the request:
 * with the id of an earlier one, what people had arranged upon that would count again.
 */
const newLayoutId = (): string => randomBytes(6).toString('hex')

export const layoutHandler =
  (logger: Logger, { models }: Pick<AccessReader, 'models'>) =>
  async (
    tx: ScopedDb,
    scope: ProjectScope,
    { id, baseVersionId, order, hidden, taken, confirmed }: LayoutInput,
    { tokenHash, startedAt }: Entered,
    { access, params: { viewId: view } }: Asked,
  ): Promise<ProjectReply> => {
    const request: TableRequest = { tx, scope, tokenHash, logger, startedAt, id, confirmed }
    const asked = { order: [...order], hidden: [...hidden] }
    return changeTable(request, {
      action: 'arrange_columns',
      view,
      revertsId: null,
      isSame: ({ status }, told) =>
        status === 'applied' && told.action === 'arrange_columns' && jsonEqual(told.asked, asked),
      stale: 'definition_changed',
      prepare: async () => {
        if (scope.definitionVersionId !== baseVersionId) return failureReply('definition_changed')
        const definition = await readDocument(tx, scope.projectId, baseVersionId)
        const wanted = { view, order, hidden, taken }
        const plan = planArrange(definition, wanted, newLayoutId(), access.compiled, models(access))
        if (!plan.ok) return plan
        const { recordType: type, effect } = plan
        const counts = {
          moved: effect.moved.length,
          hidden: effect.hidden.length,
          shown: effect.shown.length,
        }
        return {
          ok: true,
          baseId: baseVersionId,
          definition: plan.definition,
          patch: plan.patch,
          told: { action: 'arrange_columns', view, type, asked, counts },
          effect,
        }
      },
    })
  }

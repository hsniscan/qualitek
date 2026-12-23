// A project keeps the definition it was installed with, and the rules for a definition grow (decision
// 0014, "Bilinen sınırlar"): one that was made before a rule passes no change any more, whatever the
// change is about. Then the problems the validator names are not the person's, and none of them is told.
import { validateDefinition, type JsonObject } from '@qualitek/definition'
import type { RoleRefusal } from '@qualitek/engine'
import type { ProjectErrorReply } from '../project-reply.ts'
import { failureReply, refusalReply } from './replies.ts'

/** Whether a definition that is in force would be refused today. Takes as long as a validation. */
export const isOutdated = (definition: JsonObject): boolean =>
  validateDefinition(definition).some(({ kind }) => kind !== 'info')

/**
 * What the engine refused. Only a rejection asks about the definition before the change, so a change
 * that goes through waits for nothing.
 */
export const refusalOfPlan = (
  refusal: RoleRefusal,
  definition: JsonObject,
  newRole?: string,
): ProjectErrorReply =>
  refusal.code === 'role_rejected' && isOutdated(definition)
    ? failureReply('definition_outdated')
    : refusalReply(refusal, definition, newRole)

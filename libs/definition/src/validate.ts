/**
 * validateDefinition: schema validation, then (only when the schema passes) the cross-reference checks, the
 * three İş 1 limits (value types, role access, separation of duty) and the decision-0002 ownership checks.
 * Port of tools/validate.py `validate_definition` with tools/ownership.py.
 */
import { definitionError } from './errors.ts'
import type { DefinitionError } from './errors.ts'
import { isObject } from './json/value.ts'
import type { JsonValue } from './json/value.ts'
import { checkOwnership } from './ownership/ownership.ts'
import { definitionSchemaProblems } from './schema/schema-errors.ts'
import { checkArchivedFields } from './validator/archived-fields.ts'
import { checkCardLayouts } from './validator/card-layouts.ts'
import { checkDerivedCycles, checkRecordTypes } from './validator/fields.ts'
import { checkImports, checkScene, checkTemplates } from './validator/imports-templates-scene.ts'
import { checkLabels } from './validator/expressions.ts'
import { checkMetrics } from './validator/metrics.ts'
import { createState } from './validator/model.ts'
import type { ValidateOptions } from './validator/model.ts'
import { knownOptions } from './validator/option-uses.ts'
import { checkPartyAccess, checkRoleScopes } from './validator/party-access.ts'
import {
  checkDataSources,
  checkModules,
  checkOptionLists,
  checkProject,
  checkRoles,
  checkSchedules,
} from './validator/project.ts'
import { checkRoleAccess, checkSeparationOfDuty } from './validator/role-access.ts'
import { roleMembersOptionError } from './validator/role-members.ts'
import { checkRules } from './validator/rules.ts'
import type { OptionUse, State } from './validator/state.ts'
import { checkViews } from './validator/views.ts'
import { checkWorkflows } from './validator/workflows.ts'

export type { ValidateOptions }

export const SKIPPED_MESSAGE = 'cross-reference checks skipped until the schema errors are fixed'

/** Cross-reference, limit and ownership errors of a schema-valid definition object. */
export const crossReferenceErrors = (
  d: Readonly<Record<string, JsonValue>>,
  options: ValidateOptions = {},
): DefinitionError[] => [...checked(d, options).errors]

/**
 * Every place of a schema-valid definition that names an option: a condition, a rule, a default, a setting. An option of
 * another list with the same id is another one. Asked once for all lists; what is wrong with the definition is not said.
 */
export function optionUses(d: Readonly<Record<string, JsonValue>>): readonly OptionUse[] {
  const v = checked(d, {})
  const known = knownOptions(v)
  return v.optionUses.filter(({ list, option }) => known.get(list)?.has(option) === true)
}

function checked(d: Readonly<Record<string, JsonValue>>, options: ValidateOptions): State {
  const v = createState(d, options)
  checkProject(v)
  checkOptionLists(v)
  checkRecordTypes(v)
  checkArchivedFields(v)
  checkCardLayouts(v)
  checkPartyAccess(v)
  checkDerivedCycles(v)
  checkModules(v)
  checkWorkflows(v)
  checkRules(v)
  checkMetrics(v)
  checkViews(v)
  checkImports(v)
  checkTemplates(v)
  checkScene(v)
  checkRoles(v)
  checkSchedules(v)
  checkDataSources(v)
  checkRoleAccess(v)
  checkSeparationOfDuty(v)
  checkRoleScopes(v)
  checkLabels(v, v.d)
  checkOwnership(v)
  return v
}

/**
 * Validate a project definition. Returns every problem; an empty list means valid.
 * `options.roleMembers` makes the separation-of-duty check exact (see validator/role-access.ts); counts that are
 * not non-negative integers give one 'load.role_members' error instead of being used.
 */
export function validateDefinition(
  definition: JsonValue,
  options: ValidateOptions = {},
): DefinitionError[] {
  if (options.roleMembers !== undefined) {
    const bad = roleMembersOptionError(options.roleMembers)
    if (bad !== undefined) return [bad]
  }
  if (!isObject(definition)) {
    return [definitionError('load', 'load.not_object', '', 'top level must be a JSON object')]
  }
  const schema = definitionSchemaProblems(definition)
  if (schema.length > 0) {
    return [
      ...schema.map((p) => definitionError('schema', `schema.${p.keyword}`, p.loc, p.message)),
      definitionError('info', 'info.cross_references_skipped', '', SKIPPED_MESSAGE),
    ]
  }
  return crossReferenceErrors(definition, options)
}

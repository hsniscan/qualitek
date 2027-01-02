/**
 * @qualitek/definition: the project definition library. Pure and browser-safe; file access lives in
 * '@qualitek/definition/node'. Python reference: tools/validate.py, tools/ownership.py, tools/compose.py.
 */
export {
  validateDefinition,
  crossReferenceErrors,
  optionUses,
  SKIPPED_MESSAGE,
} from './validate.ts'
export type { ValidateOptions } from './validate.ts'
export type { OptionUse } from './validator/state.ts'
export { visibilityDependencies } from './validator/visibility.ts'
export type { FieldDependencies, FieldKey, VisibilityDependencies } from './validator/visibility.ts'
export { PARTY_KINDS } from './party-kinds.ts'
export type { PartyKind } from './party-kinds.ts'
export { placeNames } from './place-names.ts'
export type { PlaceName, PlaceText } from './place-names.ts'
export { accessModel } from './validator/access-model.ts'
export type {
  AccessField,
  AccessModel,
  AccessRecordType,
  AccessStep,
} from './validator/access-model.ts'
export type { Holds } from './validator/holds.ts'
export { GROUP_ITEM } from './validator/resolve.ts'
export { moduleMayName } from './ownership/may-name.ts'
export { composeProject, checkSkeleton } from './compose/compose.ts'
export { ComposeError, loadPackage, HEADER_FILE } from './compose/package-load.ts'
export type { Package, PackageSource } from './compose/package-load.ts'
export {
  definitionError,
  packageProblem,
  renderError,
  renderProblem,
  countErrors,
  patchError,
} from './errors.ts'
export type { DefinitionError, DefinitionErrorKind, DefinitionErrorParams } from './errors.ts'
export { applyPatch } from './patch/apply.ts'
export { definitionPatch } from './patch/diff.ts'
export { setIn } from './patch/set-in.ts'
export type { Place } from './patch/set-in.ts'
export { EMPTY_INSTALL_BASE } from './install/base.ts'
export { installPatch } from './install/diff.ts'
export { canonicalPackageSet, catalogOrder } from './install/catalog.ts'
export { adminRoleKeys, isAdminRole } from './install/admin-roles.ts'
export type {
  ApplyPatchOptions,
  ApplyPatchResult,
  DefinitionPatch,
  PatchChange,
  PatchImpact,
  PatchImpactPart,
  PatchOp,
  PatchOpName,
} from './patch/types.ts'
export { parseJson, JsonParseError } from './json/parse.ts'
export { loadJsonText } from './json/load.ts'
export type { FileText, LoadResult } from './json/load.ts'
export { canonicalJson } from './json/canonical.ts'
export { writeJson } from './json/write.ts'
export { deepFreeze } from './json/freeze.ts'
export { jsonEqual } from './json/value.ts'
export type { JsonArray, JsonObject, JsonPrimitive, JsonValue } from './json/value.ts'
export {
  definitionSchemaProblems,
  packageSchemaProblems,
  schemaProblems,
} from './schema/schema-errors.ts'
export type { SchemaProblem } from './schema/schema-errors.ts'
export type * from './generated/definition-types.ts'
export type { PackageFile } from './generated/package-types.ts'

export const LIBRARY_NAME = '@qualitek/definition'

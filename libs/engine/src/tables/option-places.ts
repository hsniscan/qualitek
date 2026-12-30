/**
 * Every place of a definition that can name an option of a list (decision 0031, "6b-4'ün tarifi"), as field-places.ts has
 * those of the fields. Whether one is named there the validator says (optionUses); a test finds the places in the schema,
 * and one that is new there fails it until it stands here, or among those the test says name none.
 */
export const OPTION_PLACES: readonly string[] = [
  'condition/{operator}',
  'expression/cases/*/value',
  'field/default',
  'field/only_for/*',
  'project/settings/*/value',
  'project/settings/*/value/*',
  'rules/*/do/*/task/values/*',
  'rules/*/do/*/to',
  'rules/*/do/*/values/*',
  'scene/layers/*/scale/*/{operator}',
]

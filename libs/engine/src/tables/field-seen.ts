/**
 * Whether a role saw a field on the day it was taken away (decision 0031, `sees` of the archive), from what the definition
 * says of the role and of nothing else: not which of the records it saw, nor what hides a field that is worked out from
 * another. Of a field in a group ('sides.heat') a list that names the group speaks too. The database function app_role_sees_field answers the rows of tools/fixtures/field_seen.json as this one does.
 */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { get, has, isString, strings } from '@qualitek/definition/json'
import type { FieldOf } from './names.ts'

export function roleSeesField(
  definition: JsonObject,
  role: JsonValue | undefined,
  { type, field }: FieldOf,
): boolean {
  const module = get(get(get(definition, 'record_types'), type), 'module')
  const hasModule =
    isString(module) &&
    has(get(definition, 'modules'), module) &&
    strings(get(role, 'modules')).includes(module)
  const isRead = strings(get(get(role, 'records'), type)).includes('read')
  const [whole = ''] = field.split('.')
  const names = (list: JsonValue | undefined): boolean =>
    strings(get(list, type)).some((one) => one === field || one === whole)
  const isHidden = names(get(role, 'hidden_fields'))
  const shown = get(role, 'visible_fields')
  const isShown = !has(shown, type) || names(shown)
  return hasModule && isRead && !isHidden && isShown
}

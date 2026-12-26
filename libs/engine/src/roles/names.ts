/** No two roles of a project look the same in a list (decision 0014 §13). */
import type { JsonObject, Label } from '@qualitek/definition'
import { entries, get, isString } from '@qualitek/definition/json'

/** As people compare names: without case, width and spare spaces. The case of a letter depends on the language. */
export function looks(name: string, language: string): string {
  const text = name.normalize('NFKC').trim().replaceAll(/\s+/gu, ' ')
  return text.toLocaleLowerCase(language)
}

/** Another role with this label in one of its languages, or undefined. */
export function roleNamed(
  definition: JsonObject,
  label: Label,
  except?: string,
): string | undefined {
  const wanted = Object.entries(label).map(([language, name]) => [language, looks(name, language)])
  return entries(get(definition, 'roles')).find(([id, role]) => {
    if (id === except) return false
    return wanted.some(([language = '', name]) => {
      const other = get(get(role, 'label'), language)
      return isString(other) && looks(other, language) === name
    })
  })?.[0]
}

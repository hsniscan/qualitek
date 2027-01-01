import { joinedParts, listedParts } from '@qualitek/engine/records'
import type { ResolvedCells } from '../../api/records-client.ts'
import type { ChosenName } from './cell-names.ts'

// The red text in a cell of links (decision 0034 §4a), taken apart when the cell is opened: what it names is chosen in
// the box, and what it does not is told by name. The order is that of the server (read/text-left.ts). Pure.

export interface RedParts {
  /** Called as the text calls them. */
  readonly found: readonly ChosenName[]
  /** Not there, or closed to this person. */
  readonly missing: readonly string[]
  /** Several are called so: the person chooses from the list. */
  readonly several: readonly string[]
}

/** With the text itself, as it stood when the cell was opened. */
export interface RedText extends RedParts {
  readonly text: string
}

/** What the server is asked about, each once. */
export const redTexts = (text: string): readonly string[] => [
  ...new Set([text, ...listedParts(text).flatMap((part) => [part, ...joinedParts(part)])]),
]

export function redParts(
  text: string,
  asked: readonly string[],
  { resolved }: Pick<ResolvedCells, 'resolved'>,
): RedParts {
  const answers = new Map(asked.map((one, at) => [one, resolved[at]]))
  const isKnown = (part: string): boolean => {
    const answer = answers.get(part)
    return answer !== undefined && ('id' in answer || 'many' in answer)
  }
  const own = (part: string): readonly string[] => {
    const joined = joinedParts(part)
    return isKnown(part) || !joined.some(isKnown) ? [part] : joined
  }
  const parts = isKnown(text) ? [text] : listedParts(text).flatMap(own)
  const found = new Map<string, ChosenName>()
  const [missing, several] = [new Set<string>(), new Set<string>()]
  for (const part of parts) {
    const answer = answers.get(part)
    if (answer === undefined || !isKnown(part)) missing.add(part)
    else if ('id' in answer) {
      if (!found.has(answer.id)) found.set(answer.id, { id: answer.id, name: part })
    } else several.add(part)
  }
  return { found: [...found.values()], missing: [...missing], several: [...several] }
}

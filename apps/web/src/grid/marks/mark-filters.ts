import type { TableView } from '../../api/views-client.ts'
import type { CellContext } from '../cell-value.ts'
import type { SavedOption } from '../filters/SavedChoices.tsx'

// Two filters beside the ready ones of the table (decision 0034, section 9): what does not fit its field, and what is to
// be looked at. No id of a definition begins with `$`, so they stand in the address as the others do.

const TEXTS = '$texts'
const DOUBTS = '$doubts'

const FILTERS: Readonly<Record<string, object>> = {
  [TEXTS]: { has_text: true },
  [DOUBTS]: { has_doubt: true },
}

type Offers = Pick<TableView, 'texts' | 'doubts'>

const idsOf = ({ texts, doubts }: Offers): readonly string[] => [
  ...(texts === true ? [TEXTS] : []),
  ...(doubts === undefined ? [] : [DOUBTS]),
]

export const markChoices = (view: Offers, { t, locale }: CellContext): readonly SavedOption[] =>
  idsOf(view).map((id) => ({
    id,
    label: { [locale]: t(id === TEXTS ? 'mark_filter_texts' : 'mark_check') },
  }))

export const isMarkOffered = (view: Offers, id: string | null): boolean =>
  id !== null && idsOf(view).includes(id)

/** As the server takes it; undefined: it is a ready filter of the definition, or none. */
export const markFilter = (id: string | null): object | undefined =>
  id !== null && Object.hasOwn(FILTERS, id) ? FILTERS[id] : undefined

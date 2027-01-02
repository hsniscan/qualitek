import type { CardBox, CardLayout } from '../api/card-schemas.ts'
import { columnsIn } from '../card/card-columns.ts'
import { cardText, type CardMessageKey } from '../card/messages-card.ts'
import type { GridColumn, Label } from '../grid/types.ts'
import { ruleOf } from '../grid/write/cell-writes.ts'
import { optionsOf } from '../grid/write/editors/list-options.ts'
import { translator, type Locale } from '../messages.ts'
import type { FormDefinition, FormField, FormSection } from './types.ts'

// The window of a record whose kind has no form of its own (decision 0032, "8-9g"): what its card lets this person
// write, in the boxes of the card and in their order. The server has left out of the card all that is closed to them.

/** Boxes of the card itself, which the definition has no name for. */
const WORDS: Readonly<Partial<Record<string, CardMessageKey>>> = {
  ...{ parents: 'box_parents', rest: 'box_rest', custom: 'box_custom', own_links: 'box_own_links' },
}

export interface CardFormOptions {
  readonly locale: Locale
  /** The day it is in the project. */
  readonly today: string
  /** What the records, companies and people of the window are called, by id: the window adds to it. */
  readonly names: Map<string, string>
}

export function formOfCard(layout: CardLayout, options: CardFormOptions): FormDefinition {
  const { locale, today, names } = options
  const t = translator(locale)
  const fieldOf = (column: GridColumn, label: Label): readonly FormField[] => {
    const { write, emptyLabel } = column
    if (write === undefined) return []
    const { type, options: open, ...rule } = ruleOf(column, layout)
    const choices = type === 'boolean' ? optionsOf({ type, required: false }, { t, locale }) : open
    const { field: path, item, slot } = write
    return [
      {
        ...{ path, label, name: column.name, column, names },
        ...(item === undefined ? {} : { item }),
        ...(slot === undefined ? {} : { slot }),
        ...(emptyLabel === undefined ? {} : { emptyLabel }),
        rule: { ...rule, type, ...(choices === undefined ? {} : { options: choices }) },
      },
    ]
  }
  const sectionsOf = (box: CardBox): readonly FormSection[] => {
    const word = WORDS[box.id]
    const own = box.label ?? (word === undefined ? null : { [locale]: cardText(locale, word) })
    if (box.kind !== 'group') {
      const fields = columnsIn(box).flatMap((column) => fieldOf(column, column.name))
      return [{ ...(own === null ? {} : { label: own }), fields }]
    }
    return box.rows.map(({ item, label }) => ({
      label,
      // As on the card, where only the rows with something in them are drawn.
      ...(box.onlyFilled === true ? { folded: true as const } : {}),
      fields: columnsIn(box)
        .filter(({ write }) => write?.item === item)
        .flatMap((column) => fieldOf(column, column.label)),
    }))
  }
  return {
    ...{ recordType: layout.type, recordLabel: layout.label, label: layout.label },
    sections: layout.tabs
      .flatMap(({ boxes }) => boxes.flatMap(sectionsOf))
      .filter(({ fields }) => fields.length > 0),
    ...{ ranges: [], oneOf: [], sentence: null, lookups: [], today },
  }
}

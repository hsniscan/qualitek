import { useEffect, useRef, useState } from 'react'
import type { FieldOptions, OptionsAsked } from '../api/records-client.ts'
import type { CellContext } from '../grid/cell-value.ts'
import type { CellOpens } from '../grid/types.ts'
import type { ChosenName } from '../grid/write/cell-names.ts'
import { openText } from '../grid/write/messages-open.ts'
import type { FormDefinition, FormField, FormOption } from './types.ts'

// The company of a record that is opened by its number (decision 0024, section 10.3): a list to choose from, read while
// the window is open already.

export type AskOptions = (type: string, asked: OptionsAsked) => Promise<FieldOptions | null>

/** The companies of each field, as they come; null: they could not be read. */
export type Companies = ReadonlyMap<string, FieldOptions['options'] | null>

export const isCompany = ({ rule }: FormField): boolean => rule.type === 'party'

/** `isWaiting`: not yet, something else is asked first. */
export function useCompanies(opens: CellOpens, options: AskOptions, isWaiting: boolean): Companies {
  const [companies, setCompanies] = useState<Companies>(new Map())
  const asked = useRef({ opens, options })
  useEffect(() => {
    if (isWaiting) return undefined
    let isOver = false
    const { opens: of, options: ask } = asked.current
    const paths = of.form.sections.flatMap(({ fields }) => fields.filter(isCompany))
    const read = async (): Promise<void> => {
      for (const { path } of paths) {
        const found = await ask(of.type, { field: path, for: 'write', search: '' })
        if (isOver) return
        setCompanies((last) => new Map([...last, [path, found?.options ?? null]]))
      }
    }
    void read()
    return () => {
      isOver = true
    }
  }, [isWaiting])
  return companies
}

/**
 * A company is chosen from a list as any other option; `offered`: that of the rows, to be taken with one press, or with
 * `isGiven` in the box already.
 */
export function asChoice(
  field: FormField,
  { companies, offered, isGiven = false, context: { locale } }: Choices,
): FormField {
  const found = companies.get(field.path)
  const option = ({ id, label, shares }: FieldOptions['options'][number]): FormOption => ({
    ...{ id, active: true },
    label: {
      [locale]: shares === true ? openText(locale, 'company_shares', { name: label }) : label,
    },
  })
  const all = (found ?? []).map(option)
  const isListed = offered === null || all.some(({ id }) => id === offered.id)
  const own = isListed ? [] : [option({ id: offered.id, label: offered.name })]
  return {
    ...field,
    rule: { ...field.rule, type: 'choice', options: [...own, ...all] },
    ...(found === null ? { help: { [locale]: openText(locale, 'companies_unread') } } : {}),
    ...(offered === null || isGiven
      ? {}
      : {
          offer: {
            text: openText(locale, 'company_offer', { name: offered.name }),
            entry: [offered.id],
          },
        }),
  }
}
interface Choices {
  readonly context: CellContext
  readonly companies: Companies
  readonly offered: ChosenName | null
  readonly isGiven?: boolean
}

export const withFields = (
  form: FormDefinition,
  change: (field: FormField) => readonly FormField[],
): FormDefinition => ({
  ...form,
  sections: form.sections
    .map((section) => ({ ...section, fields: section.fields.flatMap(change) }))
    .filter(({ fields }) => fields.length > 0),
})

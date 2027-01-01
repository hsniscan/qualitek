import { useMemo, useRef, useState, type ReactElement } from 'react'
import type { BindOpens } from '../../api/bind-schema.ts'
import type { RecordsClient } from '../../api/records-client.ts'
import type { TextGroup } from '../../api/texts-schema.ts'
import {
  asChoice,
  isCompany,
  useCompanies,
  withFields,
  type AskOptions,
} from '../../form/companies.ts'
import { fieldsOf } from '../../form/draft.ts'
import { RecordFormDialog, type OpeningParts } from '../../form/RecordFormDialog.tsx'
import type { Draft, FormDefinition, FormField } from '../../form/types.ts'
import type { SaveRecord, SaveResult } from '../../form/use-record-form.ts'
import { isOutcomeUnknown } from '../../form/value-reader.ts'
import type { CellContext } from '../../grid/cell-value.ts'
import { openText } from '../../grid/write/messages-open.ts'
import type { WriteStore } from '../../grid/write/write-store.ts'
import { labelText } from '../../ui/show.ts'
import { bindText } from './messages-bind.ts'

export interface OpenForTextProps {
  readonly context: CellContext
  readonly opens: BindOpens
  readonly group: TextGroup
  readonly client: Pick<RecordsClient, 'createRecord'>
  /** It must keep its identity. */
  readonly options: AskOptions
  readonly projectId: string
  readonly person: string
  /** Of the table: what is undone with Ctrl+Z is told there. */
  readonly view: string
  readonly store: WriteStore
  /** `made`: the record that was opened. `mayBe`: no answer said so, but one may be there. */
  readonly onClose: (made: string | null, mayBe: boolean) => void
}

/**
 * The window a record is added in, over the one that links a text (decision 0034 §4a, 8-12c): with the number that stands
 * in the cells and the company of their records filled in. It links nothing.
 */
export function OpenForText(props: OpenForTextProps): ReactElement {
  const { context, opens, group, client, projectId, person, view, store, onClose } = props
  const { locale } = context
  const { number, owner, preset } = opens
  const companies = useCompanies(opens, props.options, false)
  const made = useRef<string | null>(null)
  /** Sent, and nobody knows what came of it. */
  const unsure = useRef<{ readonly id: string; readonly name: string } | null>(null)

  /** It can be no other: it is said, and not asked. */
  const isLocked = ({ path }: FormField): boolean => preset?.locked === true && preset.path === path
  const form = useMemo((): FormDefinition => {
    const asked = withFields(opens.form, (field) => {
      if (!isCompany(field)) return [field]
      if (preset?.locked === true && preset.path === field.path) return []
      const isOwner = field.path === owner
      return [
        asChoice(field, {
          companies,
          offered: isOwner ? group.party : null,
          isGiven: true,
          context,
        }),
      ]
    })
    return { ...asked, sections: [{ fields: [number] }, ...asked.sections] }
  }, [opens, number, owner, preset, companies, group.party, context])
  const [start] = useState<Draft>(() => ({
    [number.path]: group.text,
    ...(owner === undefined || group.party === null ? {} : { [owner]: [group.party.id] }),
  }))

  const type = labelText(opens.label, locale, opens.type)
  const ownName =
    companies.get(preset?.path ?? '')?.find(({ id }) => id === preset?.value)?.label ?? '…'
  const told = (
    record: string,
    name: string,
    operation: string | null,
    canDelete?: boolean,
  ): void => {
    store.added({
      ...{ record, operation, canDelete, name, view },
      of: { type: opens.type, label: opens.label },
    })
  }
  const save: SaveRecord = async ({ requestId, id, values: typed }): Promise<SaveResult> => {
    const wasUnsure = unsure.current !== null
    const text = typed[number.path]
    const name = typeof text === 'string' ? text : group.text
    unsure.current = { id, name }
    const values = {
      ...typed,
      ...(preset?.locked === true ? { [preset.path]: preset.value } : {}),
    }
    const asked = { requestId, person, id, values, columns: [] }
    const result = await client.createRecord(projectId, opens.type, asked)
    if (result.ok) {
      told(id, name, result.data.operationId, result.data.record?.can?.delete)
      unsure.current = null
      made.current = id
      return { ok: true }
    }
    const { code, recordRefusal } = result.error
    if (code !== 'id_taken' && !isOutcomeUnknown(code) && !wasUnsure) unsure.current = null
    const fields = recordRefusal?.fields
    return { ok: false, code, ...(fields === undefined ? {} : { fields }) }
  }
  const close = (mayBeSaved: boolean): void => {
    const { current: last } = unsure
    if (mayBeSaved && last !== null) told(last.id, last.name, null)
    onClose(made.current, mayBeSaved)
  }

  const isAsked = fieldsOf(opens.form).some(
    (field) => isCompany(field) && !field.rule.required && !isLocked(field),
  )
  const opening: OpeningParts = {
    title: bindText(locale, 'open_title', { type }),
    fixed: fieldsOf(opens.form)
      .filter(isLocked)
      .map((field) => ({ label: labelText(field.label, locale, field.path), value: ownName })),
    notes: [
      ...(isAsked && preset === undefined ? [openText(locale, 'company_later')] : []),
      ...(isAsked && preset !== undefined && preset.locked !== true
        ? [openText(locale, 'company_own', { name: ownName })]
        : []),
      bindText(locale, 'open_note'),
    ],
    save: { label: openText(locale, 'open_it'), isByEnter: true },
  }
  return <RecordFormDialog {...{ locale, form, save, opening, start }} onClose={close} />
}

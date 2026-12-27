import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import type {
  FieldOptions,
  NearNumbers,
  OptionsAsked,
  RecordsClient,
} from '../api/records-client.ts'
import { cellText, cellView, type CellContext } from '../grid/cell-value.ts'
import { backToTable } from '../grid/write/back-to-table.ts'
import type { ChosenName } from '../grid/write/cell-names.ts'
import type { CellWrites } from '../grid/write/cell-writes.ts'
import { openText } from '../grid/write/messages-open.ts'
import type { MissingRecord } from '../grid/write/openings.ts'
import { labelText } from '../ui/show.ts'
import { fieldsOf } from './draft.ts'
import { useFoundNumbers, type Found } from './found-numbers.ts'
import { asIfTyped, asTyped, isLink, linkedIn, type ResolveNames } from './linked-fields.ts'
import { RecordFormDialog, type OpeningParts } from './RecordFormDialog.tsx'
import type { WindowLock } from './locked.ts'
import type { FormDefinition, FormField, FormOption } from './types.ts'
import { unusedIn } from './unused.ts'
import type { SaveRecord, SaveResult } from './use-record-form.ts'
import { isOutcomeUnknown } from './value-reader.ts'

// The window a record is opened in whose number was typed in a table and is not there yet (decision 0024, sections
// 10.3 to 10.5). It is the window every record is added in, with the number in its title and, under the fields, what
// the number may have been meant to be. It writes into no cell: whatever waits for the number is looked up again.

export interface OpenRecordDialogProps {
  readonly context: CellContext
  readonly missing: MissingRecord
  /** The rows that wait for it. */
  readonly records: readonly string[]
  readonly writes: CellWrites
  readonly client: Pick<RecordsClient, 'createRecord' | 'record'>
  readonly projectId: string
  readonly person: string
  /** Of the table; null: it could not be asked. */
  readonly near: (missing: MissingRecord) => Promise<NearNumbers | null>
  readonly options: (type: string, asked: OptionsAsked) => Promise<FieldOptions | null>
  readonly resolve: ResolveNames
  /** The form is not that of this person any more; null: it is. */
  readonly lock: WindowLock | null
  readonly onClose: () => void
}

/** The companies of each field, as they come; null: they could not be read. */
type Companies = ReadonlyMap<string, FieldOptions['options'] | null>

const isCompany = ({ rule }: FormField): boolean => rule.type === 'party'

function useCompanies(
  { missing: { opens }, options }: Pick<OpenRecordDialogProps, 'missing' | 'options'>,
  isLooking: boolean,
): Companies {
  const [companies, setCompanies] = useState<Companies>(new Map())
  const asked = useRef({ opens, options })
  useEffect(() => {
    // The numbers first: the window waits for those.
    if (isLooking) return undefined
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
  }, [isLooking])
  return companies
}

/** A company is chosen from a list as any other option; `offered`: that of the rows, to be taken with one press. */
function asChoice(
  field: FormField,
  { companies, offered, context: { locale } }: Choices,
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
    ...(offered === null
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
}

const withFields = (
  form: FormDefinition,
  change: (field: FormField) => readonly FormField[],
): FormDefinition => ({
  ...form,
  sections: form.sections
    .map((section) => ({ ...section, fields: section.fields.flatMap(change) }))
    .filter(({ fields }) => fields.length > 0),
})

export function OpenRecordDialog(props: OpenRecordDialogProps): ReactElement {
  const { context, missing, records, writes, client, projectId, person, onClose } = props
  const { locale } = context
  const { opens, number, ground } = missing
  const { preset } = opens
  const found = useFoundNumbers(() => props.near(missing))
  const companies = useCompanies(props, found.is === 'looking')
  // As the rows are when it is opened: nothing that comes later changes what the window says.
  const [offered] = useState(() => (preset === undefined ? writes.companyOf(records) : null))
  /** Sent, and nobody knows what came of it: it may be there. A later attempt that is refused says nothing of that. */
  const unsure = useRef<string | null>(null)

  /** It can be no other: it is said, and not asked. */
  const isLocked = ({ path }: FormField): boolean => preset?.locked === true && preset.path === path
  const form = useMemo(
    () =>
      withFields(opens.form, (field) => {
        if (isLink(field)) return [asTyped(field)]
        if (!isCompany(field)) return [field]
        if (preset?.locked === true && preset.path === field.path) return []
        return [asChoice(field, { companies, offered, context })]
      }),
    [opens, preset, companies, offered, context],
  )
  const type = labelText(opens.label, locale, opens.type)
  const ownName =
    companies.get(preset?.path ?? '')?.find(({ id }) => id === preset?.value)?.label ?? '…'

  /** Told before anything is linked to it: what is linked is undone first. */
  const added = (record: string, operation: string | null, canDelete?: boolean): void => {
    writes.store.added({
      ...{ record, operation, canDelete, name: number, view: writes.view.id },
      of: { type: opens.type, label: opens.label },
    })
  }
  const save: SaveRecord = async ({ requestId, id, values: typed }): Promise<SaveResult> => {
    const linked = await linkedIn(opens.form, typed, props.resolve)
    const wasUnsure = unsure.current !== null
    // Nothing is sent. Of one that was sent before it is still not known whether it is there.
    if ('fields' in linked)
      return { ok: false, code: wasUnsure ? 'network_error' : 'not_saved', fields: linked.fields }
    const { values } = linked
    unsure.current = id
    const all = {
      ...values,
      [opens.number.path]: number,
      ...(opens.on === undefined || ground === null ? {} : { [opens.on]: { id: ground.id } }),
      ...(preset?.locked === true ? { [preset.path]: preset.value } : {}),
    }
    const asked = { requestId, person, id, values: all, columns: [] }
    const result = await client.createRecord(projectId, opens.type, asked)
    if (result.ok) {
      const { operationId, record } = result.data
      added(id, operationId, record?.can?.delete)
      if (record === null) {
        const told = { view: writes.view.id, how: 'unseen', number, label: opens.label } as const
        writes.store.openedUnseen(missing.key, { ...told, unused: [] })
      } else writes.seek(missing, 'opened')
      return { ok: true }
    }
    const { code, recordRefusal } = result.error
    const holder = recordRefusal?.holder?.id
    const there = code === 'id_taken' ? id : code === 'key_taken' ? holder : undefined
    if (there !== undefined) {
      // An earlier attempt of theirs has arrived after all.
      if (there === id) added(id, null)
      const isTyped = Object.keys(typed).length > 0
      const read = isTyped ? await client.record(projectId, opens.type, there) : null
      const now =
        read?.ok === true ? asIfTyped(opens.form, read.data, { typed, sent: values }) : null
      const unused = unusedIn(form, typed, now, locale)
      writes.seek(missing, 'stood', { unused })
      return { ok: true }
    }
    if (!isOutcomeUnknown(code) && !wasUnsure) unsure.current = null
    const fields = recordRefusal?.fields
    return { ok: false, code, ...(fields === undefined ? {} : { fields }) }
  }
  const close = (mayBeSaved: boolean): void => {
    if (mayBeSaved && unsure.current !== null) {
      added(unsure.current, null)
      writes.seek(missing, 'again')
    }
    onClose()
  }
  const use = (chosen: ChosenName): void => {
    if (unsure.current !== null) added(unsure.current, null)
    writes.seek(missing, 'chosen', { chosen })
    onClose()
  }

  const offers = found.is === 'found' ? [...found.numbers.same, ...found.numbers.meant] : []
  const isAsked = fieldsOf(opens.form).some((field) => isCompany(field) && !isLocked(field))
  const waiting = openText(locale, records.length === 1 ? 'window_one' : 'window_rows', {
    n: records.length,
  })
  const opening: OpeningParts = {
    title: openText(locale, 'title', { type, number }),
    fixed: [
      ...(ground === null ? [] : [{ label: writes.groundOf(missing.column), value: ground.name }]),
      ...fieldsOf(opens.form)
        .filter(isLocked)
        .map((field) => ({ label: labelText(field.label, locale, field.path), value: ownName })),
    ],
    notes: [
      ...(isAsked && preset === undefined ? [openText(locale, 'company_later')] : []),
      ...(isAsked && preset !== undefined && preset.locked !== true
        ? [openText(locale, 'company_own', { name: ownName })]
        : []),
      waiting,
    ],
    found: (isClosed) => <FoundNumbers {...{ found, context, isClosed }} onUse={use} />,
    save:
      found.is === 'looking'
        ? null
        : {
            label: openText(locale, offers.length === 0 ? 'open_it' : 'open_anyway'),
            isByEnter: offers.length === 0,
          },
  }
  return (
    <>
      <RecordFormDialog {...{ locale, form, save, opening, lock: props.lock }} onClose={close} />
      <BackToTable />
    </>
  )
}

/**
 * Whatever has closed the window, they are where they stood before it was opened, and not at the number that was asked
 * about. It stands behind the window: that keeps the focus until it is gone.
 */
function BackToTable(): null {
  useLayoutEffect(() => backToTable, [])
  return null
}

interface FoundNumbersProps {
  readonly found: Found
  readonly context: CellContext
  /** Nothing is taken now. */
  readonly isClosed: (isByPointer: boolean) => boolean
  readonly onUse: (chosen: ChosenName) => void
}

/** What the number may have been meant to be. None of it takes the focus, nor does Enter choose any. */
function FoundNumbers({ found, context, isClosed, onUse }: FoundNumbersProps): ReactElement | null {
  const { locale } = context
  if (found.is !== 'found') {
    return (
      <p role="status" className="form-help">
        {openText(locale, found.is === 'looking' ? 'looking' : 'not_looked')}
      </p>
    )
  }
  const { same, meant, like, describe } = found.numbers
  const offers = same.length > 0 ? same : meant
  if (offers.length === 0) {
    return like === null ? null : (
      <p role="status" className="form-like">
        {openText(locale, 'like', { number: like })}
      </p>
    )
  }
  return (
    <div
      className="form-alike"
      role="group"
      aria-label={openText(locale, same.length > 0 ? 'same' : 'meant')}
    >
      <p role="status">{openText(locale, same.length > 0 ? 'same' : 'meant')}</p>
      <ul>
        {offers.map(({ id, label, values = {} }) => (
          <li key={id}>
            <span>
              <b>{label}</b>
              <span>{aboutText(values, describe, context)}</span>
            </span>
            <button
              type="button"
              className="button-primary"
              aria-label={openText(locale, 'use_number', { number: label })}
              aria-disabled={isClosed(true)}
              onClick={({ detail }) => {
                if (!isClosed(detail > 0)) onUse({ id, name: label })
              }}
            >
              {openText(locale, 'use')}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** "Revision 2": the value alone would say nothing here. */
function aboutText(
  values: Readonly<Record<string, unknown>>,
  { columns = [], lists = {} }: Partial<NonNullable<NearNumbers['describe']>> = {},
  context: CellContext,
): string {
  const row = { id: '', version: 0, key: '', closed: [], values }
  return columns
    .flatMap(({ path, label, type, unit, list }) => {
      const view = cellView(
        row,
        { path, label, name: label, type, unit, list },
        { ...context, lists },
      )
      const text = cellText(view, context)
      return text === null ? [] : [`${labelText(label, context.locale, path)} ${text}`]
    })
    .join(context.t('list_separator'))
}

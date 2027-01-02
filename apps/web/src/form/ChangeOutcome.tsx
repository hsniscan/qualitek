import type { ReactElement } from 'react'
import type { SpotValue } from '../grid/write/cell-spot.ts'
import type { Locale } from '../messages.ts'
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx'
import { labelText } from '../ui/show.ts'
import type { ChangeRun, ChangeSeen } from './change-run.ts'
import { formText } from './messages-form.ts'
import { fieldsOf, keyOf } from './over-record.ts'
import { shownValue } from './shown-value.ts'
import type { FormDefinition } from './types.ts'

export interface ChangeOutcomeProps {
  readonly locale: Locale
  readonly form: FormDefinition
  readonly run: Pick<ChangeRun, 'take' | 'finish'>
  readonly seen: Pick<ChangeSeen, 'told' | 'isHeld'>
  /** What the record is called. */
  readonly called: string
}

/** In place of the window once some of what was typed waits for a yes (decision 0034 §7): what is saved and what is not. */
export function ChangeOutcome(props: ChangeOutcomeProps): ReactElement {
  const { locale, form, run, seen, called } = props
  const fields = new Map(fieldsOf(form).map((field) => [keyOf(field), field]))
  const lines = (values: readonly SpotValue[]): ReactElement => (
    <ul>
      {values.flatMap(({ spot, value }) => {
        const key = keyOf({ path: spot.field, item: spot.item, slot: spot.slot })
        const field = fields.get(key)
        if (field === undefined) return []
        const name = labelText(field.name ?? field.label, locale, field.path)
        return [
          <li key={key}>
            {name}: <b>{shownValue(field, value, locale)}</b>
          </li>,
        ]
      })}
    </ul>
  )
  const { written, asked, waited, withdrawn } = seen.told
  const parts = [
    ['told_written', written],
    ['told_asked', asked],
    ['told_waited', waited],
    ['told_withdrawn', withdrawn],
  ] as const
  return (
    <ConfirmDialog
      title={formText(locale, 'told_title', { name: called })}
      confirmLabel={null}
      cancelLabel={formText(locale, 'told_close')}
      pending={false}
      held={{ isHeld: seen.isHeld, take: run.take }}
      isCancelHeld
      onConfirm={run.finish}
      onCancel={run.finish}
    >
      {parts.map(([key, values]) =>
        values.length === 0 ? null : (
          <div key={key} className="form-told">
            <p>{formText(locale, key)}</p>
            {lines(values)}
          </div>
        ),
      )}
    </ConfirmDialog>
  )
}

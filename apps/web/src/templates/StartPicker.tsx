import type { ReactElement } from 'react'
import type { AccountTemplate } from '../api/templates-client.ts'
import type { AuthForm } from '../auth/use-auth-form.ts'
import type { Locale, MessageKey, Translate } from '../messages.ts'
import { SelectField } from '../people/SelectField.tsx'
import { PackagePicker } from '../projects/PackagePicker.tsx'
import { browserTimeZone } from '../projects/TimeZoneField.tsx'
import { LoadError, Placeholder } from '../ui/parts.tsx'
import { chosenText } from './template-text.ts'
import type { StartChoice, StartKind } from './use-start-choice.ts'

export interface StartPickerProps {
  readonly t: Translate
  readonly locale: Locale
  readonly formId: string
  readonly form: AuthForm
  readonly choice: StartChoice
}

const KINDS: readonly {
  readonly kind: StartKind
  readonly text: MessageKey
  readonly hint: MessageKey
}[] = [
  { kind: 'packages', text: 'start_with_packages', hint: 'start_with_packages_hint' },
  { kind: 'template', text: 'start_with_template', hint: 'start_with_template_hint' },
]

/**
 * "Proje neyle başlasın?" (decision 0033, "Ekranlar" 4 and 5). Without a template in the company account it is the
 * list of packages and nothing else.
 */
export function StartPicker(props: StartPickerProps): ReactElement {
  const { t, locale, formId, form, choice } = props
  const { templates, catalog, selected, kind } = choice
  const { loaded } = templates
  return (
    <>
      {loaded.kind === 'error' ? (
        <div className="field">
          <LoadError
            t={t}
            error={loaded.error}
            text={t('templates_unread')}
            onRetry={templates.retry}
          />
        </div>
      ) : null}
      {choice.isOffered ? <KindField {...props} /> : null}
      {kind === 'packages' ? (
        <PackagePicker
          t={t}
          locale={locale}
          formId={formId}
          catalog={catalog}
          selected={selected}
          onSelected={(next) => {
            choice.setSelected(next)
            form.clearField('packages')
          }}
          rule={form.fieldRules.packages}
          invalid={form.invalid.has('packages')}
          inputRef={form.fieldRef}
        />
      ) : loaded.kind === 'ready' ? (
        <TemplateField {...props} list={loaded.data} />
      ) : loaded.kind === 'loading' ? (
        <Placeholder t={t} className="templates-placeholder" />
      ) : null}
    </>
  )
}

function KindField({ t, formId, choice }: StartPickerProps): ReactElement {
  const name = `${formId}-start`
  return (
    <fieldset className="field choice">
      <legend>{t('start_with_heading')}</legend>
      <ul className="package-options">
        {KINDS.map(({ kind, text, hint }) => {
          const hintId = `${name}-${kind}-hint`
          return (
            <li key={kind} className="package-option">
              <label className="choice-option">
                <input
                  type="radio"
                  name={name}
                  value={kind}
                  checked={choice.kind === kind}
                  aria-describedby={hintId}
                  onChange={() => {
                    choice.setKind(kind)
                  }}
                />
                {t(text)}
              </label>
              <div className="package-info">
                <p id={hintId}>{t(hint)}</p>
              </div>
            </li>
          )
        })}
      </ul>
    </fieldset>
  )
}

function TemplateField({
  t,
  locale,
  formId,
  form,
  choice,
  list,
}: StartPickerProps & { readonly list: readonly AccountTemplate[] }): ReactElement {
  const { template } = choice
  const aboutId = `${formId}-template-about`
  return (
    <div className="template-field">
      <SelectField
        t={t}
        formId={formId}
        field="templateId"
        label={t('template_label')}
        value={template?.id ?? ''}
        options={list.map(({ id, name }) => ({ value: id, text: name }))}
        empty={t('template_choose')}
        onValue={(id) => {
          choice.setTemplate(id)
          form.clearField('templateId')
        }}
        rule={form.fieldRules.templateId}
        invalid={form.invalid.has('templateId')}
        inputRef={form.fieldRef}
        describedBy={template === undefined ? null : aboutId}
      />
      {template === undefined ? null : (
        <div id={aboutId}>
          <p className="field-hint">{chosenText(t, template, locale, browserTimeZone())}</p>
          <p className="field-hint">{t('template_chosen_note')}</p>
        </div>
      )}
    </div>
  )
}

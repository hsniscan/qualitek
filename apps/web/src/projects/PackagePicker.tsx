import type { ReactElement } from 'react'
import type { FieldRule, FormField } from '../api/contract.ts'
import type { CatalogPackage } from '../api/install-client.ts'
import { AlertBox } from '../auth/FormAlert.tsx'
import { fieldErrorKey, type Locale, type Translate } from '../messages.ts'
import { LoadError, Placeholder } from '../ui/parts.tsx'
import { joinNames, packageLabel, packageNames } from './install-text.ts'
import { effectiveSelection, lockedBy, toggle } from './package-selection.ts'
import type { Catalog } from './use-packages.ts'

export interface PackagePickerProps {
  readonly t: Translate
  readonly locale: Locale
  readonly formId: string
  readonly catalog: Catalog
  /** Null until the person changes something: then every package is selected. */
  readonly selected: ReadonlySet<string> | null
  readonly onSelected: (selected: ReadonlySet<string>) => void
  readonly rule: FieldRule | undefined
  readonly invalid: boolean
  readonly inputRef: (field: FormField) => (element: HTMLElement | null) => void
}

/** "Hazır paketler": the same choice in the new project form and on a project without packages. */
export function PackagePicker(props: PackagePickerProps): ReactElement {
  const { t, formId, catalog, rule } = props
  const { state, offered, retry } = catalog
  const id = `${formId}-packages`
  const errorId = `${id}-error`
  return (
    <fieldset className="field choice">
      <legend>{t('packages_heading')}</legend>
      <p className="field-hint">{t('packages_hint')}</p>
      {state.kind === 'loading' ? <Placeholder t={t} className="packages-placeholder" /> : null}
      {state.kind === 'error' ? <LoadError t={t} error={state.error} onRetry={retry} /> : null}
      {state.kind === 'ready' && offered.length === 0 ? (
        <AlertBox lines={[t('packages_none')]} />
      ) : null}
      {offered.length > 0 ? (
        <ul className="package-options">
          {offered.map((item, index) => (
            <PackageOption
              key={item.id}
              {...props}
              id={id}
              errorId={errorId}
              item={item}
              first={index === 0}
              packages={offered}
            />
          ))}
        </ul>
      ) : null}
      {rule === undefined ? null : (
        <p id={errorId} className="field-error">
          {t(fieldErrorKey('packages', rule))}
        </p>
      )}
    </fieldset>
  )
}

interface PackageOptionProps extends PackagePickerProps {
  readonly id: string
  readonly errorId: string
  readonly item: CatalogPackage
  /** Carries the focus hook of the field. */
  readonly first: boolean
  readonly packages: readonly CatalogPackage[]
}

function PackageOption(props: PackageOptionProps): ReactElement {
  const { t, locale, id, errorId, item, first, packages, onSelected, rule, invalid, inputRef } =
    props
  const selected = effectiveSelection(packages, props.selected)
  const holders = lockedBy(packages, selected, item.id)
  const locked = selected.has(item.id) && holders.length > 0
  const name = packageNames(packages, locale)
  const inputId = `${id}-${item.id}`
  const infoId = `${inputId}-info`
  const lockId = `${inputId}-lock`
  const describedBy = [infoId, locked ? lockId : null, rule === undefined ? null : errorId]
    .filter((part) => part !== null)
    .join(' ')
  return (
    <li className="package-option">
      <label className="choice-option">
        <input
          ref={first ? inputRef('packages') : undefined}
          id={inputId}
          type="checkbox"
          data-field={first ? 'packages' : undefined}
          checked={selected.has(item.id)}
          // Not `disabled`: it stays reachable with the keyboard, so the reason can be read.
          aria-disabled={locked}
          onChange={() => {
            if (!locked) onSelected(toggle(packages, selected, item.id))
          }}
          aria-invalid={invalid}
          aria-describedby={describedBy}
        />
        {packageLabel(item, locale)}
      </label>
      <div className="package-info">
        <p id={infoId}>
          <span>{t('package_version', { version: item.version })}</span>{' '}
          {item.requires.length === 0 ? null : (
            <span>
              {t('package_requires', { packages: joinNames(t, item.requires.map(name)) })}
            </span>
          )}
        </p>
        {locked ? (
          <p id={lockId}>
            {t('package_locked', {
              packages: joinNames(
                t,
                holders.map((holder) => packageLabel(holder, locale)),
              ),
            })}
          </p>
        ) : null}
      </div>
    </li>
  )
}

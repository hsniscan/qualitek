import { useMemo, useState, type ReactElement } from 'react'
import { ChevronRightIcon } from '../ui/icons.tsx'
import { CannotGive, Disclosure, RightBox } from './boxes.tsx'
import { BULK_ACTIONS, bulkTypes, shareOf } from './closing.ts'
import { actionsOf, hasModule, withAction, withModule } from './grants.ts'
import { ACTION_KEY } from './names.ts'
import type { RightsEditorProps } from './RightsEditor.tsx'
import { search, type FoundType } from './search.ts'
import { TypeRights } from './TypeRights.tsx'

const HEADING = 'role-modules-heading'

/** Modules one under the other, closed until somebody opens one or searches for what is in it. */
export function ModulesSection(props: RightsEditorProps): ReactElement {
  const { t, locale, roles, names } = props
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  const found = useMemo(() => search(query, roles, names, locale), [query, roles, names, locale])
  const shown = roles.modules.filter(({ id }) => found === null || found.has(id))
  const count = [...(found?.values() ?? [])].reduce((sum, types) => sum + types.length, 0)
  const toggle = (id: string): void => {
    setOpen((all) =>
      all.has(id) ? new Set([...all].filter((one) => one !== id)) : new Set([...all, id]),
    )
  }
  const everything = (module: string): readonly FoundType[] =>
    roles.types.filter((type) => type.module === module).map((type) => ({ type, fields: null }))
  return (
    <section className="role-part" aria-labelledby={HEADING}>
      <h3 id={HEADING}>{t('roles_modules_heading')}</h3>
      <div className="field role-search">
        <label htmlFor="role-search">{t('roles_search_label')}</label>
        <div className="input-row">
          <input
            id="role-search"
            type="search"
            autoComplete="off"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
            }}
          />
        </div>
        <p role="status" className="role-hint">
          {found === null
            ? null
            : shown.length === 0
              ? t('roles_search_nothing')
              : t('roles_search_found', { n: count })}
        </p>
      </div>
      {found === null ? <BulkActions {...props} /> : null}
      <ul className="modules">
        {shown.map(({ id }) => (
          <ModuleRow
            key={id}
            {...props}
            module={id}
            types={found?.get(id) ?? everything(id)}
            open={found !== null || open.has(id)}
            searching={found !== null}
            onToggle={() => {
              toggle(id)
            }}
            onOpen={() => {
              setOpen((all) => new Set([...all, id]))
            }}
          />
        ))}
      </ul>
    </section>
  )
}

/** One box for an action in every table: closing "export" everywhere is one press, not thirty. */
function BulkActions(props: RightsEditorProps): ReactElement | null {
  const { t, roles, rights, closing, onRights } = props
  const boxes = BULK_ACTIONS.map((action) => ({
    action,
    types: bulkTypes(rights, roles, action, closing),
  }))
  if (boxes.every(({ types }) => types.length === 0)) return null
  return (
    <div role="group" aria-labelledby="role-bulk" className="bulk">
      <span id="role-bulk" className="type-name">
        {t('roles_bulk_heading')}
      </span>
      <div className="right-boxes">
        {boxes.map(({ action, types }) => (
          <RightBox
            key={action}
            label={t(ACTION_KEY[action])}
            share={shareOf(
              types.filter(({ id }) => actionsOf(rights, id).includes(action)).length,
              types.length,
            )}
            closedBy={closing.all}
            onChange={(on) => {
              // Taken away, it goes from closed modules too: opened later, they would bring it back.
              const pressed = on ? types : roles.types
              onRights(pressed.reduce((all, type) => withAction(all, type, action, on), rights))
            }}
          />
        ))}
      </div>
    </div>
  )
}

interface ModuleRowProps extends RightsEditorProps {
  readonly module: string
  readonly types: readonly FoundType[]
  readonly open: boolean
  /** Everything that matches is open; there is nothing to press for it. */
  readonly searching: boolean
  readonly onToggle: () => void
  readonly onOpen: () => void
}

function ModuleRow(props: ModuleRowProps): ReactElement {
  const { t, roles, names, rights, closing, onRights, module, types, open, searching } = props
  const name = names.module(module)
  const isOn = hasModule(rights, module)
  const own = roles.types.filter((type) => type.module === module)
  const seen = own.filter(({ id }) => actionsOf(rights, id).includes('read')).length
  const bodyId = `module-${module}`
  const reason = `${bodyId}-reason`
  const cannot = closing.all === null && closing.module(module)
  const summary = !isOn
    ? t('roles_module_closed')
    : own.length === 0
      ? t('roles_module_no_tables')
      : t('roles_module_summary', { n: seen, all: own.length })
  const press = (on: boolean): void => {
    const opened = withModule(rights, module, on)
    const readable = own.filter((type) => !closing.action(type, 'read', opened))
    onRights(withModule(rights, module, on, readable))
    if (on && own.length > 0) props.onOpen()
  }
  return (
    <li className="module">
      <div className="module-head">
        <RightBox
          label={name}
          share={shareOf(isOn ? 1 : 0, 1)}
          closedBy={closing.all ?? (cannot ? reason : null)}
          onChange={press}
        />
        {own.length === 0 || searching ? (
          <span className="module-summary">{summary}</span>
        ) : (
          <Disclosure
            open={open}
            controls={bodyId}
            about={t('roles_module_details', { module: name })}
            onToggle={props.onToggle}
          >
            <span className="module-summary">{summary}</span>
            <ChevronRightIcon />
          </Disclosure>
        )}
      </div>
      {cannot ? <CannotGive t={t} id={reason} /> : null}
      {open && types.length > 0 ? (
        <div id={bodyId} className="module-body">
          {isOn ? null : <p className="role-hint">{t('roles_module_closed_hint')}</p>}
          {types.map(({ type, fields }) => (
            <TypeRights key={type.id} {...props} type={type} isOn={isOn} found={fields} />
          ))}
        </div>
      ) : null}
    </li>
  )
}

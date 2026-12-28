import { useId, type ReactElement } from 'react'
import type { ColumnRight, ColumnType } from '../api/views-client.ts'
import type { Locale } from '../messages.ts'
import { labelText } from '../ui/show.ts'
import { sayDesign, type DesignMessageKey } from './messages-design.ts'
import type { OpenedRole, OutsideRole } from './opening.ts'

/** A sentence about a role; what stands between `**` in the message is bold. */
function Marked({ text, name }: { readonly text: string; readonly name: string }): ReactElement {
  return (
    <>
      {text.split('**').map((part, i) => {
        const own = part.replace('{name}', () => name)
        return i % 2 === 1 ? <b key={i}>{own}</b> : own
      })}
    </>
  )
}

const REACH_NOTES = {
  own: { write: 'own_write', see: 'own_see' },
  assigned: { write: 'assigned_write', see: 'assigned_see' },
} as const
/** What is good to know of a role the column was opened to: in which records it has it, and what it reads besides. */
function notesOf(
  { reach }: Pick<OutsideRole, 'reach'>,
  may: ColumnRight,
  type: ColumnType | null,
): readonly DesignMessageKey[] {
  return [
    ...(reach === 'all' ? [] : [REACH_NOTES[reach][may]]),
    ...(may === 'write' && type === 'party' ? (['sees_companies'] as const) : []),
    ...(may === 'write' && type === 'user' && reach !== 'all'
      ? (['sees_own_people'] as const)
      : []),
  ]
}

const RIGHTS = [
  [null, 'gets_nothing'],
  ['see', 'gets_see'],
  ['write', 'gets_write'],
] as const satisfies readonly (readonly [ColumnRight | null, DesignMessageKey])[]

export interface OutsidePartProps {
  readonly locale: Locale
  readonly outside: readonly OutsideRole[]
  readonly open: readonly OpenedRole[]
  /** What is written in the column. */
  readonly type: ColumnType | null
  readonly isShut: boolean
  readonly onOpen: (role: string, may: ColumnRight | null) => void
}

/** The roles of other companies, and what each gets of a new column: nothing, unless somebody chooses so here. */
export function OutsidePart(props: OutsidePartProps): ReactElement {
  const { locale, outside, open, type, isShut, onOpen } = props
  const say = sayDesign(locale)
  const own = useId()
  const { compare } = new Intl.Collator(locale, { numeric: true })
  const roles = outside
    .map((one) => ({
      ...one,
      name: labelText(one.label, locale, one.role),
      given: open.find(({ role }) => role === one.role)?.may ?? null,
    }))
    .toSorted((a, b) => compare(a.name, b.name))
  const notes = roles.flatMap(({ role, name, reach, given }) => {
    const keys = given === null ? [] : notesOf({ reach }, given, type)
    return keys.length === 0 ? [] : [{ role, name, keys }]
  })
  return (
    <section className="design-part">
      <h3>{say('outside')}</h3>
      <p className="muted">{say('outside_text')}</p>
      <ul className="design-roles">
        {roles.map(({ role, name, may, given }) => (
          <li key={role} className={given === null ? undefined : 'is-open'}>
            <label htmlFor={`${own}-${role}`}>{name}</label>
            {may.length === 0 ? (
              <span id={`${own}-${role}`} className="design-closed">
                {say('gets_nothing')}
              </span>
            ) : (
              <span className="input-row">
                <select
                  id={`${own}-${role}`}
                  value={given ?? ''}
                  disabled={isShut}
                  onChange={({ target: { value } }) => {
                    onOpen(role, value === 'see' || value === 'write' ? value : null)
                  }}
                >
                  {RIGHTS.filter(([right]) => right === null || may.includes(right)).map(
                    ([right, key]) => (
                      <option key={key} value={right ?? ''}>
                        {say(key)}
                      </option>
                    ),
                  )}
                </select>
              </span>
            )}
          </li>
        ))}
      </ul>
      <div role="status">
        {notes.map(({ role, name, keys }) => (
          <div key={role} className="design-fact design-about-role">
            {keys.map((key) => {
              const text = say(key)
              return (
                <p key={key}>
                  {/* Where the first sentence does not say whom it is about. */}
                  {text.includes('{name}') || keys[0] !== key ? null : (
                    <>
                      <b>{name}</b>:{' '}
                    </>
                  )}
                  <Marked {...{ text, name }} />
                </p>
              )
            })}
          </div>
        ))}
      </div>
    </section>
  )
}

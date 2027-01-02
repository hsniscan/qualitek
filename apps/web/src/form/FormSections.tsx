import { useId, type ReactElement, type ReactNode } from 'react'
import type { Locale } from '../messages.ts'
import { idList } from '../people/parts.tsx'
import { labelText } from '../ui/show.ts'
import { blocksOf, type Block } from './blocks.ts'
import { Chips, NumberBox, OptionList, TextBox, type ControlProps } from './controls.tsx'
import { keyOf, sectionOfOne } from './draft.ts'
import { BOXES, partId } from './ids.ts'
import { formText } from './messages-form.ts'
import { useOptionNews } from './option-news.ts'
import type { Mark } from './over-record.ts'
import { problemText } from './problem-text.ts'
import { NameBox } from './NameBox.tsx'
import type { FormField, FormSection, Label } from './types.ts'
import type { RecordForm } from './use-record-form.ts'

interface Shared {
  readonly locale: Locale
  readonly state: RecordForm
}

/** `lackId`: of the element that says one of the values of this section is needed; null while none is. */
interface InSection extends Shared {
  readonly lackId: string | null
}

function Wrong({
  id,
  children,
}: {
  readonly id: string
  readonly children: ReactNode
}): ReactElement {
  return (
    <p id={id} className="field-error">
      {children}
    </p>
  )
}

function markText(mark: Mark, locale: Locale, isEnd: boolean): string {
  if (mark.is === 'other')
    return formText(locale, isEnd ? 'mark_other_end' : 'mark_other', { value: mark.now })
  return mark.before === null
    ? formText(locale, 'mark_new_empty')
    : formText(locale, 'mark_new', { value: mark.before })
}

/** What somebody else has made of it. `end`: which end of a range it is about. */
function Marked({
  id,
  mark,
  locale,
  end,
}: {
  readonly id: string
  readonly mark: Mark
  readonly locale: Locale
  readonly end?: string
}): ReactElement {
  const text = markText(mark, locale, end !== undefined)
  return (
    <p id={id} className="form-mark">
      {end === undefined ? text : `${end}: ${text}`}
    </p>
  )
}

/** What waits there for a yes (decision 0034 §7). */
function Waiting({
  id,
  text,
  end,
}: {
  readonly id: string
  readonly text: string | null
  readonly end?: string
}): ReactElement | null {
  return text === null ? null : (
    <p id={id} className="form-waits">
      {end === undefined ? text : `${end}: ${text}`}
    </p>
  )
}

/** Its name, and beside it whether it is needed and what helps. */
function Name({
  id,
  label,
  help,
  needed,
  locale,
}: {
  readonly id: string
  readonly label: string
  readonly needed: boolean
  readonly help: Label | undefined
  readonly locale: Locale
}): ReactElement {
  return (
    <p className="form-name">
      <span id={id} className="form-label">
        {label}
      </span>
      {needed ? (
        <span id={partId(id, 'needed')} className="form-help">
          {formText(locale, 'needed')}
        </span>
      ) : null}
      {help === undefined ? null : (
        <span id={partId(id, 'help')} className="form-help">
          {labelText(help, locale, '')}
        </span>
      )}
    </p>
  )
}

function controlOf(
  { locale, state, lackId }: InSection,
  field: FormField,
): Pick<ControlProps, 'locale' | 'field' | 'entry' | 'readOnly' | 'onEntry' | 'onLeave'> & {
  readonly problem: string | null
  readonly mark: Mark | null
  readonly waits: string | null
  /** `lackId`, if this is one of those values. */
  readonly lacks: string | null
} {
  const key = keyOf(field)
  const code = state.problemOf(key)
  return {
    ...{ locale, field, entry: state.draft[key], readOnly: state.isLocked },
    mark: state.markOf(field),
    waits: state.takesBack(key)
      ? [state.waitsOf(field), formText(locale, 'waits_back')].join('. ')
      : state.waitsOf(field),
    problem: code === null ? null : problemText(code, field.rule, locale),
    lacks: state.form.oneOf.includes(field.path) ? lackId : null,
    onEntry: (entry) => {
      state.change(key, entry)
    },
    onLeave: () => {
      state.leave(key)
    },
  }
}

function RangeBlock({
  block,
  ...shared
}: InSection & {
  readonly block: Extract<Block, { readonly kind: 'range' }>
}): ReactElement {
  const id = useId()
  const { locale, state } = shared
  const { range, from, to } = block
  const isReversed = state.isReversed(range.from, range.to)
  const ends = [
    { field: from, word: formText(locale, 'from'), id: partId(id, 'from') },
    { field: to, word: formText(locale, 'to'), id: partId(id, 'to') },
  ].map((end) => ({ ...end, ...controlOf(shared, end.field) }))
  const help = from.help ?? to.help
  return (
    <div role="group" aria-labelledby={id} className="form-block">
      <Name
        id={id}
        label={labelText(range.label, locale, '')}
        help={help}
        needed={from.rule.required || to.rule.required}
        locale={locale}
      />
      <div className="form-range">
        {ends.map(({ word, problem, mark, waits, lacks, id: endId, ...control }) => (
          <div key={endId} className="form-end">
            <label id={partId(endId, 'word')} htmlFor={endId} className="form-side">
              {word}
            </label>
            <NumberBox
              {...control}
              id={endId}
              end={word.toLocaleLowerCase(locale)}
              labelledBy={[id, partId(endId, 'word')].join(' ')}
              describedBy={idList(
                help === undefined ? null : partId(id, 'help'),
                problem === null ? null : partId(endId, 'wrong'),
                mark === null ? null : partId(endId, 'mark'),
                waits === null ? null : partId(endId, 'waits'),
                isReversed ? partId(id, 'wrong') : null,
                lacks,
              )}
              invalid={problem !== null || isReversed || lacks !== null}
            />
          </div>
        ))}
      </div>
      {ends.map(({ problem, id: endId }) =>
        problem === null ? null : (
          <Wrong key={endId} id={partId(endId, 'wrong')}>
            {problem}
          </Wrong>
        ),
      )}
      {ends.map(({ mark, word, id: endId }) =>
        mark === null ? null : (
          <Marked
            key={endId}
            id={partId(endId, 'mark')}
            end={capital(word, locale)}
            {...{ mark, locale }}
          />
        ),
      )}
      {ends.map(({ waits, word, id: endId }) => (
        <Waiting key={endId} id={partId(endId, 'waits')} text={waits} end={capital(word, locale)} />
      ))}
      {isReversed ? (
        <Wrong id={partId(id, 'wrong')}>{formText(locale, 'range_reversed')}</Wrong>
      ) : null}
    </div>
  )
}

const capital = (word: string, locale: Locale): string =>
  `${word.slice(0, 1).toLocaleUpperCase(locale)}${word.slice(1)}`

/** The help all of them have, said once under them. */
function commonHelp(fields: readonly FormField[], locale: Locale): string | null {
  const [first, ...others] = fields.map(({ help }) => help && labelText(help, locale, ''))
  return first !== undefined && others.every((one) => one === first) ? first : null
}

/** `help`: of the element that says it for all of them; null: this one says its own. */
function NumberCell({
  field,
  help,
  ...shared
}: InSection & { readonly field: FormField; readonly help: string | null }): ReactElement {
  const id = useId()
  const { locale } = shared
  const { problem, mark, waits, lacks, ...control } = controlOf(shared, field)
  const own = help === null && field.help !== undefined ? partId(id, 'help') : null
  return (
    <div>
      <Name
        id={id}
        label={labelText(field.label, locale, field.path)}
        help={own === null ? undefined : field.help}
        needed={field.rule.required}
        locale={locale}
      />
      <NumberBox
        {...control}
        id={partId(id, 'box')}
        labelledBy={id}
        describedBy={idList(
          own ?? help,
          problem === null ? null : partId(id, 'wrong'),
          mark === null ? null : partId(id, 'mark'),
          waits === null ? null : partId(id, 'waits'),
          lacks,
        )}
        invalid={problem !== null || lacks !== null}
      />
      {problem === null ? null : <Wrong id={partId(id, 'wrong')}>{problem}</Wrong>}
      {mark === null ? null : <Marked id={partId(id, 'mark')} {...{ mark, locale }} />}
      <Waiting id={partId(id, 'waits')} text={waits} />
    </div>
  )
}

/** `more`: what stands on the line of the help under them. */
function NumbersBlock({
  fields,
  more,
  ...shared
}: InSection & {
  readonly fields: readonly FormField[]
  readonly more: ReactNode
}): ReactElement {
  const id = useId()
  const help = commonHelp(fields, shared.locale)
  return (
    <div className="form-block form-wide">
      <div className="form-numbers">
        {fields.map((field) => (
          <NumberCell
            key={keyOf(field)}
            field={field}
            help={help === null ? null : id}
            {...shared}
          />
        ))}
      </div>
      {help === null && more === null ? null : (
        <div className="form-notes">
          {help === null ? null : (
            <p id={id} className="form-help">
              {help}
            </p>
          )}
          {more}
        </div>
      )}
    </div>
  )
}

/** Of options side by side: that several may be on, and what none of them means. */
function chipsHelp(field: FormField, isEmpty: boolean, locale: Locale): Label {
  if (field.help !== undefined) return field.help
  const empty = isEmpty && field.emptyLabel ? `${labelText(field.emptyLabel, locale, '')}; ` : ''
  return { [locale]: `${empty}${formText(locale, 'several')}` }
}

function FieldBlock({
  block,
  ...shared
}: InSection & {
  readonly block: Extract<Block, { readonly field: FormField }>
}): ReactElement {
  const id = useId()
  const { locale } = shared
  const { kind, field } = block
  const { problem, mark, waits, lacks, ...control } = controlOf(shared, field)
  const { state } = shared
  const left = state.textOf(field)
  const agree = state.agree(field)
  const news = useOptionNews(field, control.entry, locale)
  const isEmpty = (control.entry ?? []).length === 0
  const help = kind === 'chips' ? chipsHelp(field, isEmpty, locale) : field.help
  // Two of them share a line.
  const isHalf =
    kind === 'list' ||
    // A day, a number of a record: short ones.
    (field.column !== undefined && field.rule.type !== 'long_text' && field.rule.many !== true) ||
    field.isShort === true ||
    (kind === 'fixed' && field.rule.type !== 'long_text')
  const props: ControlProps = {
    ...control,
    labelledBy: id,
    describedBy: idList(
      // a group cannot be said to be needed in any other way
      field.rule.required ? partId(id, 'needed') : null,
      help === undefined ? null : partId(id, 'help'),
      problem === null ? null : partId(id, 'wrong'),
      mark === null ? null : partId(id, 'mark'),
      waits === null ? null : partId(id, 'waits'),
      news === null ? null : partId(id, 'news'),
      left === null ? null : partId(id, 'left'),
      lacks,
    ),
    invalid: problem !== null || lacks !== null,
  }
  return (
    <div className={isHalf ? 'form-block form-half' : 'form-block form-wide'}>
      <Name
        id={id}
        label={labelText(field.label, locale, field.path)}
        help={kind === 'fixed' ? undefined : help}
        needed={field.rule.required && kind !== 'fixed'}
        locale={locale}
      />
      {kind === 'fixed' ? <p className="form-value">{field.fixed}</p> : null}
      {kind === 'chips' ? <Chips {...props} /> : null}
      {kind === 'list' ? <OptionList {...props} /> : null}
      {kind === 'text' ? <TextBox {...props} /> : null}
      {kind === 'names' ? (
        <NameBox
          {...props}
          beside={state.besideOf(field)}
          isSeveral={state.problemOf(keyOf(field)) === 'several_found'}
          onWhole={() => state.meant(field)}
        />
      ) : null}
      {left === null ? null : (
        <p id={partId(id, 'left')} className="field-error">
          {formText(locale, 'left_text', { text: left })}
        </p>
      )}
      {field.offer === undefined ? null : (
        <button
          type="button"
          className="form-more form-offer"
          onClick={() => {
            if (field.offer !== undefined) control.onEntry(field.offer.entry)
          }}
        >
          {field.offer.text}
        </button>
      )}
      {kind === 'closed' ? <p className="form-help">{formText(locale, 'not_here')}</p> : null}
      {problem === null ? null : <Wrong id={partId(id, 'wrong')}>{problem}</Wrong>}
      {agree === null ? null : (
        <button
          type="button"
          className="form-more"
          onClick={({ currentTarget }) => {
            // It goes with the press, and the keyboard with it.
            currentTarget.closest('.form-block')?.querySelector<HTMLElement>(BOXES)?.focus()
            agree()
          }}
        >
          {formText(locale, 'left_agree')}
        </button>
      )}
      {mark === null ? null : <Marked id={partId(id, 'mark')} {...{ mark, locale }} />}
      <Waiting id={partId(id, 'waits')} text={waits} />
      {news === null ? null : (
        <p id={partId(id, 'news')} role="status" className="form-mark">
          {news}
        </p>
      )}
    </div>
  )
}

function Section({
  section,
  index,
  more,
  ...shared
}: Shared & {
  readonly section: FormSection
  readonly index: number
  readonly more: ReactNode
}): ReactElement {
  const id = useId()
  const { locale, state } = shared
  const { form } = state
  const isLacking = state.lacksOne && index === sectionOfOne(form)
  const inside = { ...shared, lackId: isLacking ? partId(id, 'lacks') : null }
  const blocks = blocksOf(section, form.ranges)
  const isLastNumbers = blocks.at(-1)?.kind === 'numbers'
  return (
    <section
      className="form-section"
      data-section={index}
      aria-labelledby={section.label === undefined ? undefined : id}
    >
      {section.label === undefined ? null : <h3 id={id}>{labelText(section.label, locale, '')}</h3>}
      {isLacking ? <Wrong id={partId(id, 'lacks')}>{formText(locale, 'one_needed')}</Wrong> : null}
      <div className="form-grid">
        {blocks.map((block, at) => {
          if (block.kind === 'range')
            return <RangeBlock key={block.range.from} block={block} {...inside} />
          if (block.kind !== 'numbers')
            return <FieldBlock key={keyOf(block.field)} block={block} {...inside} />
          const key = block.fields.map(keyOf).join(' ')
          const isLast = at === blocks.length - 1
          return (
            <NumbersBlock key={key} fields={block.fields} more={isLast ? more : null} {...inside} />
          )
        })}
      </div>
      {isLastNumbers || more === null ? null : <div className="form-notes">{more}</div>}
    </section>
  )
}

/** Every section; the folded ones as buttons on the last line of the last one that never is. */
export function FormSections(shared: Shared): ReactElement {
  const { locale, state } = shared
  const { form } = state
  const last = form.sections.findLastIndex(({ folded }) => folded !== true)
  const isFolded = (index: number): boolean =>
    // where there is no other, there is no line for the buttons either
    last >= 0 && form.sections[index]?.folded === true && !state.unfolded.has(index)
  const folded = form.sections.flatMap((section, index) =>
    isFolded(index) ? [{ section, index }] : [],
  )
  const more =
    folded.length === 0
      ? null
      : folded.map(({ section, index }) => (
          <button
            key={index}
            type="button"
            className="form-more"
            onClick={() => {
              state.unfold(index)
            }}
          >
            {labelText(section.label ?? section.fields[0]?.label ?? {}, locale, '')}
          </button>
        ))
  return (
    <>
      {form.sections.map((section, index) =>
        isFolded(index) ? null : (
          <Section
            key={index}
            section={section}
            index={index}
            more={index === last ? more : null}
            {...shared}
          />
        ),
      )}
    </>
  )
}

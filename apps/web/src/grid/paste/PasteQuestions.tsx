import { useId, type ReactElement } from 'react'
import type { Locale } from '../../messages.ts'
import type { ToldOrder } from './column.ts'
import { inWords, ORDERS, toldText, type NameOf } from './how-read.ts'
import type { Say } from './messages-paste.ts'
import type { Asked, Question } from './questions.ts'

export interface PasteQuestionsProps {
  readonly say: Say
  readonly locale: Locale
  readonly asked: Asked
  readonly nameOf: NameOf
  /** Somebody wanted to go on: the open ones are marked. */
  readonly isPressed: boolean
  readonly onChoice: (question: Question, choice: string) => void
  /** A column whose order nobody had to be asked about is read the other way round. */
  readonly onTurn: (path: string, told: ToldOrder, order: 'day' | 'month') => void
}

interface OneProps extends Omit<PasteQuestionsProps, 'asked' | 'onTurn'> {
  readonly question: Question
  readonly number: number
}

function OneQuestion(props: OneProps): ReactElement {
  const { say, locale, nameOf, question, number, isPressed, onChoice } = props
  const { doubt, marked } = question
  const { title, choices } = inWords(doubt, nameOf, locale)
  const group = useId()
  const isOpen = isPressed && marked === null
  return (
    <fieldset className={isOpen ? 'paste-question paste-open' : 'paste-question'}>
      <legend>{say('question', { n: number, title })}</legend>
      <div className="paste-choices">
        {choices.map(({ id, label, help }) => (
          <label key={id} className="paste-choice">
            <input
              type="radio"
              name={group}
              checked={marked === id}
              aria-label={label}
              aria-describedby={`${group}${id}`}
              onChange={() => {
                onChoice(question, id)
              }}
            />
            <strong>{label}</strong>
            <span id={`${group}${id}`}>{help}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function PasteQuestions(props: PasteQuestionsProps): ReactElement {
  const { say, locale, asked, nameOf, onTurn, ...rest } = props
  const { doubts, questions } = asked
  const told = doubts.columns.flatMap(({ path }) => {
    const reading = doubts.readings[path]
    const text = reading === undefined ? null : toldText(path, reading, nameOf, locale)
    if (reading === undefined || reading.told === null || text === null) return []
    const other: 'day' | 'month' = reading.dateOrder === 'day' ? 'month' : 'day'
    return [{ path, text, other, told: reading.told }]
  })
  return (
    <>
      {questions.map((question, i) => (
        <OneQuestion
          key={`${question.doubt.kind} ${question.doubt.columns.join(' ')}`}
          {...{ ...rest, say, locale, nameOf, question }}
          number={i + 2}
        />
      ))}
      {told.length === 0 ? null : (
        <ul className="paste-told">
          {told.map(({ path, text, other, told: said }) => (
            <li key={path}>
              <span>{text}</span>
              <button
                type="button"
                className="paste-link"
                onClick={() => {
                  onTurn(path, said, other)
                }}
              >
                {say('read_as', { order: say(ORDERS[other]).toLocaleLowerCase(locale) })}
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

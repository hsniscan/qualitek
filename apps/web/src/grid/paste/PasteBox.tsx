import { useEffect, useRef, type ReactElement } from 'react'
import type { Say } from './messages-paste.ts'

export interface PasteBoxProps {
  readonly say: Say
  /** The parts of the number of a record, by their names. */
  readonly numberNames: string
  /** Why what was pasted last could not be read; null: nothing was yet. */
  readonly problem: string | null
}

/**
 * Where Ctrl+V is pressed. The page never reads the clipboard by itself, for which a browser would ask; the window
 * takes what is pasted (PasteDialog) and nothing of it ever stands in the box.
 */
export function PasteBox({ say, numberNames, problem }: PasteBoxProps): ReactElement {
  const boxRef = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    boxRef.current?.focus()
  }, [])
  return (
    <div className="paste-body">
      <p>{say('box_steps')}</p>
      <ul className="paste-hints">
        <li>{say('box_number', { names: numberNames })}</li>
        <li>{say('box_headings')}</li>
      </ul>
      <div role="alert" className="alert paste-alert">
        {problem}
      </div>
      <label className="paste-box">
        <span aria-hidden="true">{say('box_label')}</span>
        <textarea
          ref={boxRef}
          aria-label={say('box_label')}
          rows={1}
          value=""
          autoComplete="off"
          spellCheck={false}
          // Typed letters go nowhere: only what is pasted is read.
          onChange={() => undefined}
        />
      </label>
      <p className="paste-help">{say('box_safe')}</p>
    </div>
  )
}

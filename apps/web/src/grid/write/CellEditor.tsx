import type { ReactElement } from 'react'
import type { CellEditorProps } from '../writing.ts'
import { ListEditor } from './editors/ListEditor.tsx'
import { LongTextEditor, TextEditor } from './editors/TextEditor.tsx'

/**
 * The box of an open cell, by the kind of its value. A cell that points to a record gets its own here (the
 * second half of 6-3c); until then cell-use.ts says that it cannot be opened.
 */
export function CellEditor(props: CellEditorProps): ReactElement {
  switch (props.column.type) {
    case 'choice':
    case 'boolean':
      return <ListEditor {...props} />
    case 'long_text':
      return <LongTextEditor {...props} />
    default:
      return <TextEditor {...props} />
  }
}

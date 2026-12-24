import type { ReactElement } from 'react'
import type { CellEditorProps } from '../writing.ts'
import { ListEditor } from './editors/ListEditor.tsx'
import { NameEditor } from './editors/NameEditor.tsx'
import { LongTextEditor, TextEditor } from './editors/TextEditor.tsx'

/** The box of an open cell, by the kind of its value; cell-use.ts says which are opened at all. */
export function CellEditor(props: CellEditorProps): ReactElement {
  switch (props.column.type) {
    case 'choice':
    case 'boolean':
      return <ListEditor {...props} />
    case 'link':
    case 'party':
    case 'user':
      return <NameEditor {...props} />
    case 'long_text':
      return <LongTextEditor {...props} />
    default:
      return <TextEditor {...props} />
  }
}

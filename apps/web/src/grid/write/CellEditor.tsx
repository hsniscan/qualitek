import { useState, type ReactElement } from 'react'
import type { CellEditorProps } from '../writing.ts'
import { ListEditor } from './editors/ListEditor.tsx'
import { LinksEditor } from './editors/LinksEditor.tsx'
import { NameEditor } from './editors/NameEditor.tsx'
import { LongTextEditor, TextEditor } from './editors/TextEditor.tsx'

/**
 * The box of an open cell. One edit has one box: where another begins in the same place, that of the one before is
 * over and would take letters without ever writing them (decision 0024, section 1).
 */
export function CellEditor(props: CellEditorProps): ReactElement {
  const { start } = props
  const [box, setBox] = useState({ start, count: 0 })
  if (box.start !== start) setBox({ start, count: box.count + 1 })
  return <EditorOf key={box.count} {...props} />
}

/** By the kind of its value; cell-use.ts says which are opened at all. */
function EditorOf(props: CellEditorProps): ReactElement {
  if (props.start.isList === true) return <LinksEditor {...props} />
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

import { CellEditor } from './CellEditor.tsx'
import { CellTip } from './CellTip.tsx'
import { createCellWrites, dayIn, spotOf } from './cell-writes.ts'
import { LeavingTable, SigningOut } from './LeavingQuestions.tsx'
import { NewRowPage } from './NewRowPage.tsx'
import { NewRowsBand } from './NewRowsBand.tsx'
import { ProblemList } from './ProblemList.tsx'
import { ValueWhy } from './ValueWhy.tsx'
import { WaitsNote } from './WaitsNote.tsx'
import { UnsavedStrip } from './UnsavedStrip.tsx'
import { OtherSession, WriteNotes } from './WriteNotes.tsx'
import { WriteStatus } from './WriteStatus.tsx'
import { writeStoresOf } from './write-stores.ts'

// All that writing in a table takes, in one piece that is loaded when it is needed (session/write-desk.ts):
// the page that comes first does not wait for it. Nothing else imports what is in here, types apart.

export const writeKit = {
  ...{ writeStoresOf, createCellWrites, dayIn, spotOf },
  parts: {
    CellEditor,
    CellTip,
    WriteStatus,
    ProblemList,
    NewRowsBand,
    NewRowPage,
    ValueWhy,
    WaitsNote,
  },
  ...{ WriteNotes, OtherSession, LeavingTable, SigningOut, UnsavedStrip },
} as const

export type WriteKit = typeof writeKit

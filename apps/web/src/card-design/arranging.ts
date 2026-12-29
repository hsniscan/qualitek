import { createCardRun } from './card-run.ts'
import { doneText } from './card-text.ts'
import { CardDesignPanel } from './CardDesignPanel.tsx'
import { SavedStrip } from './LastChange.tsx'

// What arranging a card for everybody takes, in one piece that is loaded when somebody asks for it and not with the card
// (modules/use-card-design.tsx). Nothing else imports what is in here, types apart.

export const arranging = { CardDesignPanel, SavedStrip, createCardRun, doneText } as const
export type CardArranging = typeof arranging

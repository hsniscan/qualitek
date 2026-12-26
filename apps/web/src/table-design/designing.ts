import { createDesignRun } from './design-run.ts'
import { DesignPanel } from './DesignPanel.tsx'

// What changing a table for everybody takes, in one piece that is loaded when somebody asks for it and not with the
// first page (modules/use-design-panel.tsx). Nothing else imports what is in here, types apart.

export const designing = { DesignPanel, createDesignRun } as const
export type TableDesigning = typeof designing

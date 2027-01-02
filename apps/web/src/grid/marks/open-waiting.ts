import { createContext } from 'react'

/** From a cell to the list of what waits for a yes (modules/use-proposals.tsx); null: there is none from here. */
export const OpenWaiting = createContext<(() => void) | null>(null)

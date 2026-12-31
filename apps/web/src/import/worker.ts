import { serveWork, type WorkerSide } from './work-port.ts'

// Holds the rows of the file while it is uploaded (decision 0034 §9). The reader has a Worker of its own, which it
// starts from here and ends when the sheet is read.
serveWork(self as unknown as WorkerSide)

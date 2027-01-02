/*!
 * This file contains fflate 0.8.4 (https://github.com/101arrowz/fflate), under the MIT License; its text stands in the
 * file that reads workbooks (import/read/worker.ts).
 */
import { serveSheet, type WorkerSide } from './port.ts'

serveSheet(self as unknown as WorkerSide)

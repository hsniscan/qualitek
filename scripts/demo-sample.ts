// `node scripts/demo-sample.ts`: writes packages/_samples/weld_log.json, the sample that `pnpm demo:records` and the
// trial project are filled with (decision 0026 §5). The file is never edited by hand: scripts/demo/weld-log.ts is.
import { writeFileSync } from 'node:fs'
import { sampleText, weldLogSample } from './demo/weld-log.ts'

const FILE = new URL('../packages/_samples/weld_log.json', import.meta.url)
writeFileSync(FILE, sampleText(weldLogSample()))

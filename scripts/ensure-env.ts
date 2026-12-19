// .env yoksa .env.example'dan kopyalar; varsa dokunmaz. Yalnız yerel geliştirme içindir.
import { copyFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root: string = join(dirname(fileURLToPath(import.meta.url)), '..')
const target: string = join(root, '.env')
const example: string = join(root, '.env.example')

if (existsSync(target)) {
  process.stdout.write('.env mevcut; dokunulmadı.\n')
} else if (!existsSync(example)) {
  process.stderr.write('.env.example bulunamadı.\n')
  process.exit(1)
} else {
  copyFileSync(example, target)
  process.stdout.write('.env, .env.example dosyasından oluşturuldu.\n')
}

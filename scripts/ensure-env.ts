// .env yoksa .env.example'dan oluşturur (APP_SECRET için rastgele bir değer üretir). Varsa
// .env.example'da olup .env'de olmayan anahtarları sona ekler; var olan satırları değiştirmez,
// silmez. Eklenen anahtarların yalnız adlarını yazar. Yalnız yerel geliştirme içindir.
// Var olan .env İş 2'den önce kopyalanmışsa (APP_DB_USER yönetici hesapla aynı) uyarır.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseEnv } from 'node:util'
import { appendMissingKeys, envFromExample, newSecret } from './env-file.ts'

const root: string = join(dirname(fileURLToPath(import.meta.url)), '..')
const target: string = join(root, '.env')
const example: string = join(root, '.env.example')

function warnIfAppRoleIsOwner(): void {
  const values = parseEnv(readFileSync(target, 'utf8'))
  const app = values['APP_DB_USER']
  if (app !== undefined && app === values['POSTGRES_USER']) {
    process.stderr.write(
      'Uyarı: .env içinde APP_DB_USER, POSTGRES_USER ile aynı. Uygulama tablo sahibi olmayan ayrı ' +
        'bir rolle bağlanır (İş 2); APP_DB_USER ve APP_DB_PASSWORD satırlarını .env.example ' +
        'dosyasındaki gibi güncelleyin, sonra pnpm db:migrate çalıştırın.\n' +
        'Warning: APP_DB_USER equals POSTGRES_USER in .env; refresh both APP_DB_* lines from ' +
        '.env.example, then run pnpm db:migrate.\n',
    )
  }
}

if (!existsSync(example)) {
  process.stderr.write('.env.example bulunamadı.\n')
  process.exit(1)
}
const exampleText = readFileSync(example, 'utf8')

if (existsSync(target)) {
  const { text, added } = appendMissingKeys(readFileSync(target, 'utf8'), exampleText, newSecret())
  if (added.length === 0) {
    process.stdout.write('.env mevcut; dokunulmadı.\n')
  } else {
    writeFileSync(target, text)
    process.stdout.write(
      `.env mevcut; eksik anahtarlar eklendi / missing keys added: ${added.join(', ')}\n`,
    )
  }
  warnIfAppRoleIsOwner()
} else {
  writeFileSync(target, envFromExample(exampleText, newSecret()))
  process.stdout.write('.env, .env.example dosyasından oluşturuldu.\n')
}

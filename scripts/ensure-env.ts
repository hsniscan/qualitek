// .env yoksa .env.example'dan kopyalar; varsa dokunmaz. Yalnız yerel geliştirme içindir.
// Var olan .env İş 2'den önce kopyalanmışsa (APP_DB_USER yönetici hesapla aynı) uyarır; dosyayı
// değiştirmez.
import { copyFileSync, existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseEnv } from 'node:util'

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

if (existsSync(target)) {
  process.stdout.write('.env mevcut; dokunulmadı.\n')
  warnIfAppRoleIsOwner()
} else if (!existsSync(example)) {
  process.stderr.write('.env.example bulunamadı.\n')
  process.exit(1)
} else {
  copyFileSync(example, target)
  process.stdout.write('.env, .env.example dosyasından oluşturuldu.\n')
}

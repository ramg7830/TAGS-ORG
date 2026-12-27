import { generateKeyPairSync } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const mode = process.argv[2]
if (!['--publish', '--dry-run'].includes(mode)) throw Error('Choose --publish or --dry-run.')

// A Worker version shares one private key across isolates. Nothing is written into dist/.
const directory = mkdtempSync(join(tmpdir(), 'tags-deploy-'))
try {
  const file = join(directory, 'secrets.json')
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 3072 })
  const secrets = { LOGIN_PRIVATE_JWK: JSON.stringify(privateKey.export({ format: 'jwk' })) }
  if (process.env.RESEND_API_KEY) secrets.RESEND_API_KEY = process.env.RESEND_API_KEY
  else if (mode === '--publish')
    console.warn('RESEND_API_KEY missing. Check the existing Worker email secret.')
  writeFileSync(file, JSON.stringify(secrets), { mode: 0o600, flag: 'wx' })
  execFileSync(
    'node_modules/.bin/wrangler',
    ['deploy', '--secrets-file', file, ...(mode === '--dry-run' ? ['--dry-run'] : [])],
    { stdio: 'inherit' },
  )
} finally {
  rmSync(directory, { recursive: true, force: true })
}

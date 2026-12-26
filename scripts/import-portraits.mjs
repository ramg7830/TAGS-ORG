import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import { portraitSize } from '../src/content/portrait.js'

// Seed the original artwork once. Never overwrite an upload or resurrect a deleted image.
const target = process.argv[2]
if (!['--local', '--remote'].includes(target)) throw Error('Specify --local or --remote')
const folder = 'src/portraits'
function execute(...args) {
  return execFileSync('node_modules/.bin/wrangler', ['d1', 'execute', 'DB', target, '--json', ...args], {
    encoding: 'utf8',
    env: { ...process.env, WRANGLER_HIDE_BANNER: 'true' },
  })
}
const pending = new Set(
  JSON.parse(execute('--command', 'SELECT id FROM trustees WHERE photo_version=0 AND photo IS NULL'))
    .at(-1)
    .results.map((row) => row.id),
)
const statements = []
for (const file of readdirSync(folder)) {
  const id = /^([a-z0-9-]+)\.(?:jpe?g|webp|png|avif)$/.exec(file)?.[1]
  if (!id || !pending.has(id)) continue
  const picture = sharp(join(folder, file))
    .rotate()
    .resize(portraitSize, portraitSize, {
      fit: 'cover',
      position: 'centre',
    })
    .flatten({ background: '#fffbf2' })
  // A hex literal uses two SQL bytes per JPEG byte. Stay under D1's SQL statement limit.
  let bytes
  for (const quality of [90, 82, 72, 60]) {
    bytes = await picture.clone().jpeg({ quality }).toBuffer()
    if (bytes.length <= 48000) break
  }
  if (bytes.length > 48000) throw Error('Could not optimize ' + file)
  statements.push(`UPDATE trustees SET photo=X'${bytes.toString('hex')}',photo_version=1
    WHERE id='${id}' AND photo_version=0 AND photo IS NULL;`)
}
if (statements.length) {
  mkdirSync('.wrangler', { recursive: true })
  const temp = mkdtempSync('.wrangler/portraits-')
  try {
    const file = join(temp, 'portraits.sql')
    writeFileSync(file, statements.join('\n'), { mode: 0o600 })
    execute('--file', file, '--yes')
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
}
console.log('Original trustee portraits to import:', statements.length)

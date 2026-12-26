import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises'
import sharp from 'sharp'
import { photos } from '../src/content/photos.js'

const destination = 'public/media'
const manifestPath = 'src/content/media.json'
const previous = await readFile(manifestPath, 'utf8').then(JSON.parse).catch(error => {
  if (error.code !== 'ENOENT') throw error
  return {}
})
await mkdir(destination, { recursive: true })
const manifest = {}
let total = 0

for (const { id, file, trim } of photos) {
  if (!/^[a-z0-9-]+$/.test(id) || manifest[id]) {
    throw new Error('Use a unique lowercase ID of letters, numbers and dashes for ' + file)
  }
  const original = sharp('originals/' + file).autoOrient()
  const { width, height: nativeHeight } = (await original.metadata()).autoOrient
  const usableWidth = trim ? width - trim.left - trim.right : width
  if (trim) original.extract({ left: trim.left, top: 0, width: usableWidth, height: nativeHeight })
  const max = Math.min(usableWidth, 2048)
  const widths = [440, 768, 1080, 1440].filter(w => w < max * 0.92).concat(max)
  let height
  for (const width of widths) {
    const result = await original.clone()
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: width < 1000 ? 79 : 82, effort: 5, smartSubsample: true })
      .toFile(destination + '/' + id + '-' + width + '.webp')
    height = result.height
    total += result.size
  }
  manifest[id] = { widths, height }
  console.log(id.padEnd(15), widths.join(' / '))
}

console.log('Responsive WebP photos:', Math.round(total / 1024) + ' KiB across all sizes')

// These assets have predictable names so the header, favicon and social card stay in sync.
const logo = sharp('originals/tags-logo.jpg').autoOrient()
await Promise.all([
  logo.clone().resize(192, 192).webp({ quality: 94 }).toFile(destination + '/tags-logo.webp'),
  logo.clone().resize(64, 64)
    .composite([{
      input: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><circle cx="32" cy="32" r="31.5"/></svg>'),
      blend: 'dest-in',
    }])
    .png().toFile('public/favicon.png'),
  logo.clone().resize(512, 512).jpeg({ quality: 90, mozjpeg: true }).toFile(destination + '/tags-social.jpg'),
  sharp('originals/lamp.png').resize({ width: 270 }).webp({ quality: 89 }).toFile(destination + '/lamp.webp'),
  sharp('originals/landmarks.png').resize({ width: 1400 }).webp({ quality: 82 }).toFile(destination + '/landmarks.webp'),
  sharp('originals/landmarks.png').resize({ width: 760 }).webp({ quality: 80 }).toFile(destination + '/landmarks-small.webp'),
])

// Remove only obsolete outputs named in the previous manifest. Never touch originals.
for (const [id, { widths }] of Object.entries(previous)) {
  if (!/^[a-z0-9-]+$/.test(id)) continue
  for (const width of widths) {
    if (!Number.isInteger(width) || manifest[id]?.widths.includes(width)) continue
    await unlink(destination + '/' + id + '-' + width + '.webp').catch(error => {
      if (error.code !== 'ENOENT') throw error
    })
  }
}
await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n')

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdir } from 'node:fs/promises'
import sharp from 'sharp'
import { photos } from '../src/content/photos.js'
import { getSiteContent } from '../src/content/index.js'
import manifest from '../src/content/media.json' with { type: 'json' }

test('responsive images match their manifest and never upscale a source', async () => {
  const { images } = getSiteContent()
  assert.equal(photos.length, images.length)
  assert.deepEqual(Object.keys(manifest).sort(), images.map(p => p.id).sort())
  const generated = []
  for (const image of images) {
    const original = (await sharp('originals/' + image.file).metadata()).autoOrient
    const usable = original.width - (image.trim?.left ?? 0) - (image.trim?.right ?? 0)
    const entries = image.srcSet.split(', ').map(entry => entry.split(' '))
    assert.ok(entries.some(([path]) => path === image.src))
    let last = 0
    for (const [path, descriptor] of entries) {
      const actual = await sharp('public' + path).metadata()
      assert.equal(actual.format, 'webp')
      assert.equal(actual.width + 'w', descriptor, image.id)
      assert.ok(actual.width > last && actual.width <= Math.min(2048, usable), path)
      assert.ok(Math.abs(actual.height - actual.width * original.height / usable) < 1, path)
      assert.ok(!actual.exif, path + ' still has EXIF metadata')
      generated.push(path.split('/').at(-1))
      last = actual.width
    }
    assert.equal(last, image.width)
    assert.equal((await sharp('public' + entries.at(-1)[0]).metadata()).height, image.height)
  }
  const outputs = (await readdir('public/media')).filter(file => /-\d+\.webp$/.test(file))
  assert.deepEqual(outputs.sort(), generated.sort(), 'Run npm run images to refresh the generated files')
})

test('the crest, favicon and sharing card have the intended dimensions', async () => {
  const { organization } = getSiteContent()
  for (const [path, side] of [[organization.logo, 192], ['/favicon.png', 64], ['/media/tags-social.jpg', 512]]) {
    const { width, height } = await sharp('public' + path).metadata()
    assert.deepEqual([width, height], [side, side], path)
  }
})

test('the tab icon has a solid crest and transparent corners', async () => {
  const alpha = await sharp('public/favicon.png').extractChannel('alpha').raw().toBuffer()
  for (const [x, y] of [[8, 8], [55, 8], [8, 55], [55, 55]]) {
    assert.equal(alpha[y * 64 + x], 0)
  }
  assert.equal(alpha[32 * 64 + 32], 255)
})

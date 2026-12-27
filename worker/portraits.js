import { query, requireThat } from './common.js'
import { jpegPrefix, maxPortraitBytes, portraitSize } from '../src/content/portrait.js'

// Accept only the square, single-scan JPEG format produced by the photo editor.
// Inspect the JPEG structure without decoding a full image in the Worker.
function isPortrait(bytes) {
  const n = bytes.length
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[n - 2] !== 0xff || bytes[n - 1] !== 0xd9) return false
  const word = (i) => (bytes[i] << 8) | bytes[i + 1]
  let frame = false,
    quantization = false,
    huffman = false
  let i = 2
  while (i + 4 < n && bytes[i] === 0xff) {
    const marker = bytes[i + 1]
    const size = word(i + 2)
    if (size < 2 || i + size + 2 >= n) return false
    if (marker === 0xc0) {
      if (
        frame ||
        size !== 17 ||
        bytes[i + 4] !== 8 ||
        word(i + 5) !== portraitSize ||
        word(i + 7) !== portraitSize ||
        bytes[i + 9] !== 3
      )
        return false
      frame = true
    } else if (marker === 0xdb) quantization = true
    else if (marker === 0xc4) huffman = true
    else if (marker === 0xda) {
      if (!frame || !quantization || !huffman || size !== 12 || bytes[i + 4] !== 3) return false
      const start = i + 2 + size
      if (start >= n - 2) return false
      for (let j = start; j < n - 2; j++) {
        if (bytes[j] === 0xff && bytes[j + 1] !== 0 && (bytes[j + 1] < 0xd0 || bytes[j + 1] > 0xd7))
          return false
      }
      return true
    } else if (marker !== 0xdd && !(marker >= 0xe0 && marker <= 0xef)) return false
    i += 2 + size
  }
  return false
}

export function decodePortrait(value) {
  const invalid = 'Choose a valid photo and try again.'
  requireThat(typeof value === 'string' && value.startsWith(jpegPrefix), invalid)
  const encoded = value.slice(jpegPrefix.length)
  requireThat(encoded.length <= Math.ceil(maxPortraitBytes / 3) * 4, 'Photo exceeds 100 KB.', 413)
  let binary
  try {
    binary = atob(encoded)
  } catch {
    requireThat(false, invalid)
  }
  requireThat(binary.length <= maxPortraitBytes, 'Photo exceeds 100 KB.', 413)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  requireThat(isPortrait(bytes), invalid)
  return bytes.buffer
}

export async function savePortrait(db, id, body, adminId, remove) {
  requireThat(Number.isSafeInteger(body.version) && body.version >= 0, 'Refresh the trustee list.')
  const photo = remove ? null : decodePortrait(body.photo)
  const updated = await query(
    db,
    `UPDATE trustees SET photo=?, photo_version=photo_version+1, updated_by=?, updated_at=unixepoch()
     WHERE id=? AND active=1 AND photo_version=? RETURNING id`,
    photo,
    adminId,
    id,
    body.version,
  ).first()
  requireThat(updated, 'The trustee or photo changed. Refresh before editing.', 409)
}

export function portraitUrl(id, version) {
  return `/api/trustees/${id}/photo/${version}.jpg`
}

export async function servePortrait(db, id, version) {
  const row = await query(
    db,
    `SELECT photo FROM trustees WHERE id=? AND active=1 AND photo_version=? AND photo IS NOT NULL`,
    id,
    version,
  ).first()
  requireThat(row, 'Photo unavailable.', 404)
  return new Response(new Uint8Array(row.photo), {
    headers: {
      'Content-Type': 'image/jpeg',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cache-Control': 'public, max-age=3600',
    },
  })
}

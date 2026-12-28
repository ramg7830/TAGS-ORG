export function lookupDetail(value) {
  const text = value.trim()
  // Older approved members keep their original reference and private codes.
  const card = /^TAGS-(?:[0-9a-f]{10}|\d{4}-\p{L}{2}[1-9]\d{3})(\.[0-9a-f]{32})?$/iu.exec(text)
  if (card) return card[1] ? { type: 'code', value: text } : { type: 'id', value: text.toUpperCase() }
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return { type: 'email', value: text.toLowerCase() }
  const digits = text.replace(/[\s().+-]/g, '').replace(/^1(?=\d{10}$)/, '')
  if (/^\d{7,15}$/.test(digits)) return { type: 'phone', value: digits }
  return null
}

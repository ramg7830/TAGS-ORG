export function lookupDetail(value) {
  const text = value.trim()
  if (/^TAGS-[0-9a-f]{10}\.[0-9a-f]{32}$/i.test(text)) return { type: 'code', value: text }
  if (/^TAGS-[0-9a-f]{10}$/i.test(text)) return { type: 'id', value: text.toUpperCase() }
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return { type: 'email', value: text.toLowerCase() }
  const digits = text.replace(/[\s().+-]/g, '').replace(/^1(?=\d{10}$)/, '')
  if (/^\d{7,15}$/.test(digits)) return { type: 'phone', value: digits }
  return null
}

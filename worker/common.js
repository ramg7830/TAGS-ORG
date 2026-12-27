export class Problem extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

export function requireThat(ok, message = 'Please check your entries.', status = 400) {
  if (!ok) throw new Problem(status, message)
}

export function field(value, name, max, required = true) {
  if (!required && value == null) return ''
  requireThat(
    typeof value === 'string' && (!required || value.trim()) && value.length <= max && !value.includes('\0'),
    'Check ' + name + '.',
  )
  return value.trim()
}

export function emailOf(value) {
  const email = field(value, 'email', 254).toLowerCase()
  requireThat(
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && !/[\x00-\x1f\x7f<>,;:"]/.test(email),
    'Enter a valid email address.',
  )
  return email
}

export function numberOf(value, max = Number.MAX_SAFE_INTEGER) {
  const n = Number(value)
  requireThat(['string', 'number'].includes(typeof value) && Number.isSafeInteger(n) && n > 0 && n <= max)
  return n
}

export function query(db, sql, ...args) {
  const statement = db.prepare(sql)
  return args.length ? statement.bind(...args) : statement
}

export function json(data, status = 200, cookie) {
  const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
  if (cookie) headers['Set-Cookie'] = cookie
  return Response.json(data, { status, headers })
}

export function hex(bytes) {
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('')
}

export function digest(value) {
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
}

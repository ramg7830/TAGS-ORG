import { encryptLogin } from './login.js'

export function pledgeRequestId(source = globalThis.crypto) {
  if (typeof source?.randomUUID === 'function') return source.randomUUID()
  if (!source?.getRandomValues) throw new Error('Please update your browser to submit a pledge.')

  // UUID v4 for browsers that only expose getRandomValues.
  const bytes = source.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  return Array.from(bytes, (byte, index) => {
    const separator = [4, 6, 8, 10].includes(index) ? '-' : ''
    return separator + byte.toString(16).padStart(2, '0')
  }).join('')
}

export async function api(path, method = 'GET', data) {
  if (['login', 'password/setup', 'password/reset', 'admin/password'].includes(path)) {
    const challenge = await api('login/challenge', 'POST', {})
    data = await encryptLogin(challenge, data, path)
  }
  const response = await fetch('/api/' + path, {
    method,
    headers: data ? { 'Content-Type': 'application/json', 'X-TAGS-Request': '1' } : {},
    body: data && JSON.stringify(data),
    cache: 'no-store',
    redirect: 'error',
  })
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw new Error('The TAGS service is unavailable. Please try again later.')
  const result = await response.json()
  if (!response.ok)
    throw Object.assign(new Error(result.error || 'Please try again.'), { status: response.status })
  return result
}

export function clockTime(time) {
  if (!/^\d\d:\d\d$/.test(time)) return time
  const [h, m] = time.split(':')
  return `${Number(h) % 12 || 12}:${m} ${h >= 12 ? 'PM' : 'AM'}`
}

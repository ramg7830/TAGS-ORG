import { encryptLogin } from './login.js'

export async function api(path, method = 'GET', data) {
  if (path === 'login') {
    const challenge = await api('login/challenge', 'POST', {})
    data = await encryptLogin(challenge, data)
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

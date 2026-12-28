import { loginAlgorithm, loginParams } from '../src/login.js'
import { digest, hex, json, query, requireThat } from './common.js'

const ttl = 90
const expired = 'Sign-in expired or invalid. Please try again.'
let localPair

async function keys(env) {
  if (env.LOGIN_PRIVATE_JWK) {
    const jwk = JSON.parse(env.LOGIN_PRIVATE_JWK)
    const privateKey = await crypto.subtle.importKey('jwk', jwk, loginAlgorithm, false, ['decrypt'])
    const { kty, n, e } = jwk
    return { privateKey, publicKey: { kty, n, e } }
  }
  // Local preview only. Production must have a shared Worker secret across isolates.
  requireThat(env.LOCAL_LOGIN === '1', 'Secure sign-in is unavailable. Contact an administrator.', 503)
  localPair ??= crypto.subtle.generateKey(
    { ...loginAlgorithm, modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]) },
    false,
    ['encrypt', 'decrypt'],
  )
  const pair = await localPair
  const { kty, n, e } = await crypto.subtle.exportKey('jwk', pair.publicKey)
  return { privateKey: pair.privateKey, publicKey: { kty, n, e } }
}

export async function issueChallenge(env) {
  const { publicKey } = await keys(env)
  const binding = hex(crypto.getRandomValues(new Uint8Array(32)))
  const nonce = hex(await digest(binding))
  await env.DB.batch([
    query(env.DB, 'DELETE FROM login_challenges WHERE expires_at <= unixepoch()'),
    query(env.DB, 'INSERT INTO login_challenges(nonce,expires_at) VALUES(?,unixepoch()+?)', nonce, ttl),
  ])
  const cookie = `__Host-tags-login=${binding}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${ttl}`
  return json({ publicKey, nonce }, 200, cookie)
}

export async function openLogin(request, env, body, email, path = 'login') {
  requireThat(
    !['key', 'password', 'newPassword', 'token'].some((key) => Object.hasOwn(body, key)) &&
      typeof body.encryptedKey === 'string' &&
      (path === 'login' || typeof body.encryptedPassword === 'string'),
    'Refresh the page before signing in.',
    400,
  )
  const binding = /(?:^|;\s*)__Host-tags-login=([0-9a-f]{64})(?:;|$)/.exec(
    request.headers.get('Cookie') || '',
  )?.[1]
  requireThat(binding, expired, 401)
  const nonce = hex(await digest(binding))
  // Consume before decryption so even simultaneous submissions can only use this challenge once.
  const used = await query(
    env.DB,
    'DELETE FROM login_challenges WHERE nonce=? AND expires_at>unixepoch() RETURNING nonce',
    nonce,
  ).first()
  requireThat(used, expired, 401)
  const { privateKey } = await keys(env)
  async function open(value, purpose) {
    const encrypted = Uint8Array.from(atob(value), (c) => c.charCodeAt(0))
    const bytes = await crypto.subtle.decrypt(loginParams(nonce, email, purpose), privateKey, encrypted)
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  }
  try {
    const key = await open(body.encryptedKey, path)
    if (path === 'login') return key
    return { key, newPassword: await open(body.encryptedPassword, path + '/new') }
  } catch {
    requireThat(false, expired, 401)
  }
}

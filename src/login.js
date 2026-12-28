const encoder = new TextEncoder()

export const loginAlgorithm = { name: 'RSA-OAEP', hash: 'SHA-256' }

export function loginParams(nonce, email, purpose = 'login') {
  return {
    name: 'RSA-OAEP',
    label: encoder.encode(JSON.stringify(['TAGS ' + purpose, nonce, email.trim().toLowerCase()])),
  }
}

export const minPasswordLength = 8
export const passwordHint =
  `Use at least ${minPasswordLength} characters, including a number and a special character such as !, @ or #.`

export function passwordError(password) {
  if (!password || Array.from(password).length < minPasswordLength ||
      !/\p{Nd}/u.test(password) || !/[\p{P}\p{S}]/u.test(password))
    return passwordHint
  if (encoder.encode(password).length > 128) return 'Use at most 128 bytes for your new password.'
}

export async function encryptLogin({ publicKey, nonce }, { email = '', key, newPassword }, path = 'login') {
  if (!globalThis.crypto?.subtle || !/^[0-9a-f]{64}$/.test(nonce))
    throw new Error('Secure sign-in unavailable. Reload this page over HTTPS.')
  const recipient = await crypto.subtle.importKey('jwk', publicKey, loginAlgorithm, false, ['encrypt'])
  async function seal(value, purpose) {
    const bytes = encoder.encode(value)
    if (bytes.length > 128) throw new Error('Password is too long. Use at most 128 bytes.')
    const encrypted = await crypto.subtle.encrypt(loginParams(nonce, email, purpose), recipient, bytes)
    return btoa(String.fromCharCode(...new Uint8Array(encrypted)))
  }
  const data = { email, encryptedKey: await seal(key, path) }
  if (path !== 'login') data.encryptedPassword = await seal(newPassword, path + '/new')
  return data
}

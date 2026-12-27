const encoder = new TextEncoder()

export const loginAlgorithm = { name: 'RSA-OAEP', hash: 'SHA-256' }

export function loginParams(nonce, email) {
  return {
    name: 'RSA-OAEP',
    label: encoder.encode(JSON.stringify(['TAGS login', nonce, email.trim().toLowerCase()])),
  }
}

export async function encryptLogin({ publicKey, nonce }, { email, key }) {
  if (!globalThis.crypto?.subtle || !/^[0-9a-f]{64}$/.test(nonce))
    throw new Error('Secure sign-in unavailable. Reload this page over HTTPS.')
  const recipient = await crypto.subtle.importKey('jwk', publicKey, loginAlgorithm, false, ['encrypt'])
  const encrypted = await crypto.subtle.encrypt(loginParams(nonce, email), recipient, encoder.encode(key))
  return { email, encryptedKey: btoa(String.fromCharCode(...new Uint8Array(encrypted))) }
}

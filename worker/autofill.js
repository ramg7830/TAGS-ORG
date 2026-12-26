import { digest, hex, query } from './common.js'

const lifetime = 30 * 60
const cookie = (token, seconds) =>
  `__Host-tags-autofill=${token}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${seconds}`

export async function sessionHash(request) {
  const token = /(?:^|;\s*)__Host-tags-autofill=([a-f0-9]{64})(?:;|$)/.exec(
    request.headers.get('Cookie') || '',
  )?.[1]
  return token ? digest(token) : null
}

export async function forget(db, previous) {
  if (previous) await query(db, 'DELETE FROM member_autofill_sessions WHERE token_hash=?', previous).run()
  return cookie('', 0)
}

// Bind to the exact card version checked by the lookup. A replacement or
// cancellation invalidates existing sessions and prevents stale issuance.
export async function remember(db, previous, cardHash) {
  const token = hex(crypto.getRandomValues(new Uint8Array(32)))
  const result = await db.batch([
    query(db, 'DELETE FROM member_autofill_sessions WHERE expires_at<=unixepoch()'),
    ...(previous ? [query(db, 'DELETE FROM member_autofill_sessions WHERE token_hash=?', previous)] : []),
    query(
      db,
      `INSERT INTO member_autofill_sessions(token_hash,user_id,expires_at)
      SELECT ?,user_id,unixepoch()+? FROM member_cards WHERE lookup_hash=? RETURNING user_id`,
      await digest(token),
      lifetime,
      new Uint8Array(cardHash),
    ),
  ])
  return result.at(-1).results.length ? cookie(token, lifetime) : cookie('', 0)
}

-- Only public challenge identifiers are persisted. The corresponding cookie is HttpOnly.
CREATE TABLE login_challenges (
  nonce TEXT PRIMARY KEY CHECK (length(nonce)=64),
  expires_at INTEGER NOT NULL
) STRICT, WITHOUT ROWID;
CREATE INDEX login_challenges_expiry ON login_challenges(expires_at);

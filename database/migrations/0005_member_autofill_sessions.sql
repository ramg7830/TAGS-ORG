-- An autofill session authorizes a single contact, independently of admin login.
CREATE TABLE member_autofill_sessions (
  token_hash BLOB PRIMARY KEY CHECK(length(token_hash)=32),
  user_id INTEGER NOT NULL REFERENCES member_cards(user_id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
) STRICT, WITHOUT ROWID;
CREATE INDEX autofill_expiry ON member_autofill_sessions(expires_at);
CREATE INDEX autofill_by_member ON member_autofill_sessions(user_id);

CREATE TRIGGER revoke_autofill AFTER UPDATE OF lookup_hash ON member_cards
WHEN NEW.lookup_hash IS NOT OLD.lookup_hash
BEGIN
  DELETE FROM member_autofill_sessions WHERE user_id=OLD.user_id;
END;

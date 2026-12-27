-- Delegated access never confers the Admin role. An empty grant set suspends login.
CREATE TABLE staff_access (
  user_id INTEGER PRIMARY KEY REFERENCES user_accounts(user_id),
  permissions TEXT NOT NULL CHECK(json_valid(permissions) AND json_type(permissions)='object'),
  revision INTEGER NOT NULL DEFAULT 1,
  updated_by INTEGER NOT NULL REFERENCES user_accounts(user_id),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
) STRICT;

CREATE TRIGGER revoke_staff_sessions AFTER UPDATE ON staff_access
BEGIN
  UPDATE login_sessions SET ended_at=unixepoch(),end_reason='revoked'
    WHERE user_id=OLD.user_id AND ended_at IS NULL
      AND unixepoch() < min(expires_at,last_seen_at+idle_timeout_seconds);
END;

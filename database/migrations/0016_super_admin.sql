-- Match the verified sign-in only. Public profiles may share a contact email.
-- Keep any existing Admin membership compatible with the previous Worker during rollout.
INSERT INTO roles(name) VALUES ('Super-Admin');

CREATE TRIGGER grant_super_admin AFTER INSERT ON user_roles
WHEN NEW.role_id=(SELECT id FROM roles WHERE name='Super-Admin')
BEGIN
  UPDATE login_sessions SET ended_at=unixepoch(),end_reason='revoked'
  WHERE user_id=NEW.user_id AND ended_at IS NULL
    AND unixepoch() < min(expires_at,last_seen_at+idle_timeout_seconds);
END;

INSERT INTO user_roles(user_id,role_id)
SELECT user_id,id FROM user_accounts,roles
WHERE login_email='tags.stl@gmail.com' AND verified_at IS NOT NULL AND name='Super-Admin';

-- A provisioned Admin may have no staff grants to fall back to after demotion.
INSERT OR IGNORE INTO staff_access(user_id,permissions,updated_by)
SELECT a.user_id,'{}',a.user_id FROM user_accounts a
JOIN user_roles ur ON ur.user_id=a.user_id JOIN roles r ON r.id=ur.role_id
WHERE r.name='Admin';

-- Changing a role invalidates the previous revision and active sessions.
-- Updating staff_access invokes revoke_staff_sessions.
CREATE TRIGGER grant_admin AFTER INSERT ON user_roles
WHEN NEW.role_id=(SELECT id FROM roles WHERE name='Admin')
  AND EXISTS(SELECT 1 FROM user_accounts WHERE user_id=NEW.user_id)
BEGIN
  INSERT INTO staff_access(user_id,permissions,updated_by) VALUES(NEW.user_id,'{}',NEW.user_id)
  ON CONFLICT(user_id) DO UPDATE SET revision=revision+1, updated_at=unixepoch();
END;

DROP TRIGGER revoke_admin;
CREATE TRIGGER revoke_admin AFTER DELETE ON user_roles
WHEN OLD.role_id IN (SELECT id FROM roles WHERE name IN ('Admin','Super-Admin'))
BEGIN
  UPDATE staff_access SET revision=revision+1,updated_at=unixepoch() WHERE user_id=OLD.user_id;
  UPDATE login_sessions SET ended_at=unixepoch(),end_reason='revoked'
  WHERE user_id=OLD.user_id AND ended_at IS NULL
    AND unixepoch() < min(expires_at,last_seen_at+idle_timeout_seconds);
END;

-- Retain the user ID for review, session and attribution history. Retire the
-- credential and release the email so a new invitation gets a separate ID.
CREATE TRIGGER retire_staff_login AFTER DELETE ON staff_access
BEGIN
  DELETE FROM user_roles WHERE user_id=OLD.user_id AND role_id=(SELECT id FROM roles WHERE name='Admin');
  UPDATE user_accounts SET disabled_at=unixepoch(),verified_at=NULL,password_hash=NULL,
    trustee_id=NULL,login_email='deleted-' || OLD.user_id || '@invalid'
  WHERE user_id=OLD.user_id;
END;

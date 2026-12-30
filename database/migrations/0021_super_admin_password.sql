-- Keep the credential already in use. Provisioning sets the initial key
-- before granting the Super-Admin role.
CREATE TRIGGER protect_super_admin_password BEFORE UPDATE OF password_hash ON user_accounts
WHEN NEW.password_hash IS NOT OLD.password_hash AND EXISTS (
  SELECT 1 FROM user_roles ur JOIN roles r ON r.id=ur.role_id
  WHERE ur.user_id=OLD.user_id AND r.name='Super-Admin'
)
BEGIN
  SELECT RAISE(ABORT, 'Super-Admin passwords cannot be changed');
END;

-- Invalidate outstanding recovery links without disrupting active sessions.
UPDATE auth_tokens SET revoked_at=max(issued_at,unixepoch())
WHERE purpose='reset_password' AND consumed_at IS NULL AND revoked_at IS NULL
  AND user_id IN (SELECT user_id FROM user_roles JOIN roles ON roles.id=role_id
                  WHERE name='Super-Admin');

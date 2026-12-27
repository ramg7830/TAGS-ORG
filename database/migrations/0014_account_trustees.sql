-- Portraits only. A link never grants access or changes committee roles.
ALTER TABLE user_accounts ADD COLUMN trustee_id TEXT REFERENCES trustees(id);

-- name_key is unique. Keep the shared TAGS sign-in independent of any one trustee.
UPDATE user_accounts SET trustee_id=(
  SELECT t.id FROM users u JOIN trustees t
    ON t.name_key=lower(trim(u.first_name) || ' ' || trim(u.last_name))
  WHERE u.id=user_accounts.user_id AND t.active=1
) WHERE login_email <> 'tags.stl@gmail.com';

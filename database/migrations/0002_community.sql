-- A guest contact never claims an existing login by entering its email.
ALTER TABLE users ADD COLUMN guest_key TEXT;
CREATE UNIQUE INDEX unique_guest ON users(guest_key);

ALTER TABLE memberships ADD COLUMN submitted_at INTEGER;
ALTER TABLE memberships ADD COLUMN reviewed_at INTEGER;
ALTER TABLE memberships ADD COLUMN reviewed_by INTEGER REFERENCES user_accounts(user_id);
CREATE INDEX review_queue ON memberships(status, id);
CREATE TRIGGER grant_member AFTER UPDATE OF status ON memberships
WHEN NEW.status = 'approved' AND OLD.status = 'pending'
BEGIN
  INSERT OR IGNORE INTO user_roles(user_id, role_id)
    SELECT NEW.user_id, id FROM roles WHERE name = 'Member';
END;

ALTER TABLE events ADD COLUMN event_time TEXT;
ALTER TABLE events ADD COLUMN details TEXT;
ALTER TABLE events ADD COLUMN published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0,1));
ALTER TABLE events ADD COLUMN asks_bathukamma INTEGER NOT NULL DEFAULT 0 CHECK (asks_bathukamma IN (0,1));
ALTER TABLE events ADD COLUMN revision TEXT;
CREATE UNIQUE INDEX event_revision ON events(revision);
CREATE INDEX upcoming ON events(published, event_date);
ALTER TABLE event_volunteer_groups ADD COLUMN is_open INTEGER NOT NULL DEFAULT 1 CHECK (is_open IN (0,1));

-- Expressions of intent must never be counted as received funds.
CREATE TABLE contribution_pledges (
  id INTEGER PRIMARY KEY,
  request_id TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  event_id INTEGER REFERENCES events(id),
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  comments TEXT,
  submitted_at INTEGER NOT NULL DEFAULT (unixepoch())
) STRICT;
CREATE INDEX pledges_by_event ON contribution_pledges(event_id);

-- These are public offices, independent of application permissions.
-- IDs are the stable portrait IDs in src/content/organization.js.
CREATE TABLE trustee_offices (
  title TEXT PRIMARY KEY,
  trustee_id TEXT UNIQUE,
  revision INTEGER NOT NULL DEFAULT 1,
  updated_by INTEGER REFERENCES user_accounts(user_id)
) STRICT;
INSERT INTO trustee_offices(title,trustee_id) VALUES
 ('President','sharath-rao'), ('Vice President','rakesh-mora'),
 ('Secretary','vinay-bele'), ('Treasurer','rameshwar-gudimalla'),
 ('Parliamentarian','sridhar-nadhikudi'), ('Cultural Committee Chair','kavitha-palle');

CREATE TRIGGER revoke_admin AFTER DELETE ON user_roles
WHEN OLD.role_id = (SELECT id FROM roles WHERE name='Admin')
BEGIN
  UPDATE login_sessions SET ended_at=unixepoch(),end_reason='revoked'
  WHERE user_id=OLD.user_id AND ended_at IS NULL
    AND unixepoch() < min(expires_at, last_seen_at + idle_timeout_seconds);
END;

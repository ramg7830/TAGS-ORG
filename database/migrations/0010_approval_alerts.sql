-- Extend the kind constraint without changing existing jobs or sending historical alerts.
CREATE TABLE membership_emails_new (
  id INTEGER PRIMARY KEY,
  membership_id INTEGER NOT NULL REFERENCES memberships(id),
  kind TEXT NOT NULL CHECK (kind IN ('receipt','review','confirmation','approval')),
  send_key TEXT NOT NULL UNIQUE DEFAULT (lower(hex(randomblob(16)))),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at INTEGER DEFAULT (unixepoch()),
  accepted_at INTEGER,
  provider_id TEXT,
  approver_name TEXT,
  approver_email TEXT,
  CHECK (kind <> 'approval' OR (approver_name IS NOT NULL AND approver_email IS NOT NULL)),
  UNIQUE(membership_id,kind)
) STRICT;

INSERT INTO membership_emails_new
  (id,membership_id,kind,send_key,created_at,attempts,next_attempt_at,accepted_at,provider_id)
SELECT id,membership_id,kind,send_key,created_at,attempts,next_attempt_at,accepted_at,provider_id
FROM membership_emails;

DROP TRIGGER queue_membership_registration;
DROP TRIGGER queue_membership_confirmation;
DROP TABLE membership_emails;
ALTER TABLE membership_emails_new RENAME TO membership_emails;

CREATE INDEX membership_email_due ON membership_emails(next_attempt_at)
  WHERE next_attempt_at IS NOT NULL;

CREATE TRIGGER queue_membership_registration AFTER INSERT ON memberships
WHEN NEW.status='pending' AND NEW.submitted_at IS NOT NULL
BEGIN
  INSERT INTO membership_emails(membership_id,kind)
    VALUES (NEW.id,'receipt'), (NEW.id,'review');
END;

CREATE TRIGGER queue_membership_confirmation AFTER UPDATE OF status ON memberships
WHEN OLD.status='pending' AND NEW.status='approved' AND NEW.reviewed_by IS NOT NULL
BEGIN
  INSERT INTO membership_emails(membership_id,kind) VALUES (NEW.id,'confirmation');
  -- Snapshot the authenticated login at approval, even if the account is edited before delivery.
  INSERT INTO membership_emails(membership_id,kind,approver_name,approver_email)
  SELECT NEW.id,'approval',u.first_name || ' ' || u.last_name,a.login_email
  FROM user_accounts a JOIN users u ON u.id=a.user_id WHERE a.user_id=NEW.reviewed_by;
END;

-- Preserve earlier decisions, including declines made before reasons were collected.
ALTER TABLE memberships ADD COLUMN decline_reason TEXT
  CHECK (decline_reason IS NULL OR (status='cancelled' AND length(trim(decline_reason)) BETWEEN 1 AND 500));

CREATE TRIGGER require_decline_reason BEFORE UPDATE OF status ON memberships
WHEN OLD.status='pending' AND NEW.status='cancelled'
  AND (NEW.decline_reason IS NULL OR NEW.reviewed_by IS NULL)
BEGIN
  SELECT RAISE(ABORT,'An administrator and a reason are required to decline a membership');
END;

-- Keep the existing approver columns for compatibility. They snapshot the reviewer for either decision.
CREATE TABLE membership_emails_new (
  id INTEGER PRIMARY KEY,
  membership_id INTEGER NOT NULL REFERENCES memberships(id),
  kind TEXT NOT NULL CHECK (kind IN ('receipt','review','confirmation','approval','decline','decline_alert')),
  send_key TEXT NOT NULL UNIQUE DEFAULT (lower(hex(randomblob(16)))),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at INTEGER DEFAULT (unixepoch()),
  accepted_at INTEGER,
  provider_id TEXT,
  approver_name TEXT,
  approver_email TEXT,
  CHECK (kind NOT IN ('approval','decline_alert') OR (approver_name IS NOT NULL AND approver_email IS NOT NULL)),
  UNIQUE(membership_id,kind)
) STRICT;

INSERT INTO membership_emails_new
  (id,membership_id,kind,send_key,created_at,attempts,next_attempt_at,accepted_at,provider_id,approver_name,approver_email)
SELECT id,membership_id,kind,send_key,created_at,attempts,next_attempt_at,accepted_at,provider_id,approver_name,approver_email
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

CREATE TRIGGER queue_membership_decision AFTER UPDATE OF status ON memberships
WHEN OLD.status='pending' AND NEW.status IN ('approved','cancelled') AND NEW.reviewed_by IS NOT NULL
BEGIN
  INSERT INTO membership_emails(membership_id,kind)
  VALUES (NEW.id,CASE NEW.status WHEN 'approved' THEN 'confirmation' ELSE 'decline' END);
  INSERT INTO membership_emails(membership_id,kind,approver_name,approver_email)
  SELECT NEW.id,CASE NEW.status WHEN 'approved' THEN 'approval' ELSE 'decline_alert' END,
    u.first_name || ' ' || u.last_name,a.login_email
  FROM user_accounts a JOIN users u ON u.id=a.user_id WHERE a.user_id=NEW.reviewed_by;
END;

-- A card belongs to the primary contact. Keep approved and imported cards
-- stable through renewals, including cards with the original random format.
DROP TRIGGER new_member_card;

-- Retire provisional cards from the old submission flow. Preserve signups
-- and their contacts, but remove the unverified member attribution.
CREATE VIEW provisional_cards AS
SELECT c.member_ref FROM member_cards c
WHERE NOT EXISTS (SELECT 1 FROM memberships m WHERE m.user_id=c.user_id AND m.status='approved')
  AND NOT EXISTS (SELECT 1 FROM user_roles r JOIN roles ON roles.id=r.role_id
                  WHERE r.user_id=c.user_id AND roles.name='Member');

UPDATE volunteers SET member_id=NULL WHERE member_id IN provisional_cards;
UPDATE event_rsvps SET member_id=NULL WHERE member_id IN provisional_cards;
UPDATE contribution_pledges SET member_id=NULL WHERE member_id IN provisional_cards;
DELETE FROM member_cards WHERE member_ref IN provisional_cards;
DROP VIEW provisional_cards;

-- Allocate in the same write as approval. A failed or repeated decision
-- cannot consume a number or leave a partial card or email behind.
CREATE TABLE member_sequences (
  membership_year INTEGER PRIMARY KEY,
  last_number INTEGER NOT NULL CHECK(last_number BETWEEN 1000 AND 9999)
) STRICT;

ALTER TABLE memberships ADD COLUMN member_initials TEXT CHECK(length(member_initials)=2);

CREATE TRIGGER issue_approved_card AFTER UPDATE OF status ON memberships
WHEN OLD.status='pending' AND NEW.status='approved'
  AND NOT EXISTS (SELECT 1 FROM member_cards WHERE user_id=NEW.user_id)
BEGIN
  SELECT RAISE(ABORT,'Member number limit reached')
    WHERE (SELECT last_number FROM member_sequences WHERE membership_year=NEW.membership_year)=9999;
  INSERT INTO member_sequences(membership_year,last_number) VALUES(NEW.membership_year,1000)
    ON CONFLICT(membership_year) DO UPDATE SET last_number=last_number+1;
  -- The random value identifies the autofill version. No private code is
  -- issued until an authorized reviewer explicitly requests one.
  INSERT INTO member_cards(user_id,member_ref,lookup_hash,autofill_address_id)
  SELECT NEW.user_id, 'TAGS-' || NEW.membership_year || '-' ||
         coalesce(NEW.member_initials,upper(substr(u.first_name,1,1)||substr(u.last_name,1,1))) ||
         s.last_number, randomblob(32), NEW.address_id
  FROM users u JOIN member_sequences s ON s.membership_year=NEW.membership_year
  WHERE u.id=NEW.user_id;
END;

-- Keep delivery history, but never retry a pending internal approval alert.
UPDATE membership_emails SET next_attempt_at=NULL WHERE kind='approval' AND accepted_at IS NULL;
DROP TRIGGER queue_membership_decision;
CREATE TRIGGER queue_membership_decision AFTER UPDATE OF status ON memberships
WHEN OLD.status='pending' AND NEW.status IN ('approved','cancelled') AND NEW.reviewed_by IS NOT NULL
BEGIN
  INSERT INTO membership_emails(membership_id,kind)
  VALUES (NEW.id,CASE NEW.status WHEN 'approved' THEN 'confirmation' ELSE 'decline' END);
  INSERT INTO membership_emails(membership_id,kind,approver_name,approver_email)
  SELECT NEW.id,'decline_alert',u.first_name || ' ' || u.last_name,a.login_email
  FROM user_accounts a JOIN users u ON u.id=a.user_id
  WHERE NEW.status='cancelled' AND a.user_id=NEW.reviewed_by;
END;

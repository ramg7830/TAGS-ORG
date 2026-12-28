-- Keep shared event links and application numbers from pointing at future records
-- if the highest SQLite rowid is removed. Only the high water marks are saved.
CREATE TABLE retired_numbers (
  kind TEXT PRIMARY KEY,
  highest INTEGER NOT NULL
) STRICT;
INSERT INTO retired_numbers VALUES ('events',0),('memberships',0);

-- A replacement signup by the same person must have a different delete target.
ALTER TABLE events ADD COLUMN signup_version INTEGER NOT NULL DEFAULT 0;
ALTER TABLE event_rsvps ADD COLUMN signup_key TEXT;
ALTER TABLE volunteers ADD COLUMN signup_key TEXT;
ALTER TABLE contribution_pledges ADD COLUMN signup_key TEXT;
UPDATE event_rsvps SET signup_key=lower(hex(randomblob(16)));
UPDATE volunteers SET signup_key=lower(hex(randomblob(16)));
UPDATE contribution_pledges SET signup_key=lower(hex(randomblob(16)));
CREATE UNIQUE INDEX rsvp_key ON event_rsvps(signup_key);
CREATE UNIQUE INDEX volunteer_key ON volunteers(signup_key);
CREATE UNIQUE INDEX pledge_key ON contribution_pledges(signup_key);

-- Never remove a shared contact, a login, an imported profile or a donor.
CREATE VIEW unused_guests AS SELECT u.id FROM users u
WHERE u.guest_key IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM memberships WHERE user_id=u.id)
  AND NOT EXISTS (SELECT 1 FROM user_accounts WHERE user_id=u.id)
  AND NOT EXISTS (SELECT 1 FROM user_roles WHERE user_id=u.id)
  AND NOT EXISTS (SELECT 1 FROM member_cards WHERE user_id=u.id)
  AND NOT EXISTS (SELECT 1 FROM event_rsvps WHERE user_id=u.id)
  AND NOT EXISTS (SELECT 1 FROM volunteers WHERE user_id=u.id)
  AND NOT EXISTS (SELECT 1 FROM contribution_pledges WHERE user_id=u.id)
  AND NOT EXISTS (SELECT 1 FROM contributions WHERE user_id=u.id);
CREATE INDEX pledges_by_user ON contribution_pledges(user_id);

CREATE TRIGGER register_rsvp AFTER INSERT ON event_rsvps BEGIN
  UPDATE event_rsvps SET signup_key=lower(hex(randomblob(16))) WHERE rowid=NEW.rowid;
  UPDATE events SET signup_version=signup_version+1 WHERE id=NEW.event_id;
END;
CREATE TRIGGER unregister_rsvp AFTER DELETE ON event_rsvps BEGIN
  UPDATE events SET signup_version=signup_version+1 WHERE id=OLD.event_id;
  DELETE FROM users WHERE id=(SELECT id FROM unused_guests WHERE id=OLD.user_id);
END;
CREATE TRIGGER register_volunteer AFTER INSERT ON volunteers BEGIN
  UPDATE volunteers SET signup_key=lower(hex(randomblob(16))) WHERE rowid=NEW.rowid;
  UPDATE events SET signup_version=signup_version+1
    WHERE id=(SELECT event_id FROM event_volunteer_groups WHERE id=NEW.event_volunteer_group_id);
END;
CREATE TRIGGER unregister_volunteer AFTER DELETE ON volunteers BEGIN
  UPDATE events SET signup_version=signup_version+1
    WHERE id=(SELECT event_id FROM event_volunteer_groups WHERE id=OLD.event_volunteer_group_id);
  DELETE FROM users WHERE id=(SELECT id FROM unused_guests WHERE id=OLD.user_id);
END;
CREATE TRIGGER register_pledge AFTER INSERT ON contribution_pledges BEGIN
  UPDATE contribution_pledges SET signup_key=lower(hex(randomblob(16))) WHERE id=NEW.id;
  UPDATE events SET signup_version=signup_version+1 WHERE id=NEW.event_id;
END;
CREATE TRIGGER unregister_pledge AFTER DELETE ON contribution_pledges BEGIN
  UPDATE events SET signup_version=signup_version+1 WHERE id=OLD.event_id;
  DELETE FROM users WHERE id=(SELECT id FROM unused_guests WHERE id=OLD.user_id);
END;

-- AFTER triggers run within the same statement, before foreign key checks.
-- Recorded contributions are separate from pledges and remain protected.
CREATE TRIGGER remove_event_records AFTER DELETE ON events BEGIN
  UPDATE retired_numbers SET highest=max(highest,OLD.id) WHERE kind='events';
  DELETE FROM event_rsvps WHERE event_id=OLD.id;
  DELETE FROM volunteers WHERE event_volunteer_group_id IN
    (SELECT id FROM event_volunteer_groups WHERE event_id=OLD.id);
  DELETE FROM contribution_pledges WHERE event_id=OLD.id;
  DELETE FROM event_volunteer_groups WHERE event_id=OLD.id;
END;

CREATE TRIGGER detach_member_signups BEFORE DELETE ON member_cards BEGIN
  UPDATE event_rsvps SET member_id=NULL WHERE member_id=OLD.member_ref;
  UPDATE volunteers SET member_id=NULL WHERE member_id=OLD.member_ref;
  UPDATE contribution_pledges SET member_id=NULL WHERE member_id=OLD.member_ref;
END;

CREATE TRIGGER remove_membership_records AFTER DELETE ON memberships BEGIN
  UPDATE retired_numbers SET highest=max(highest,OLD.id) WHERE kind='memberships';
  DELETE FROM membership_emails WHERE membership_id=OLD.id;
  DELETE FROM membership_family_members WHERE membership_id=OLD.id;
  DELETE FROM membership_payments WHERE membership_id=OLD.id;
  -- Deleting the last approved term retires only membership access.
  DELETE FROM user_roles WHERE user_id=OLD.user_id AND role_id=(SELECT id FROM roles WHERE name='Member')
    AND OLD.status='approved' AND NOT EXISTS
      (SELECT 1 FROM memberships WHERE user_id=OLD.user_id AND status='approved');
  DELETE FROM member_cards WHERE user_id=OLD.user_id AND OLD.status='approved' AND NOT EXISTS
      (SELECT 1 FROM memberships WHERE user_id=OLD.user_id AND status='approved');
  UPDATE users SET address_id=(
    SELECT address_id FROM memberships WHERE user_id=OLD.user_id AND status='approved'
      AND address_id IS NOT NULL ORDER BY reviewed_at DESC,id DESC LIMIT 1
  ) WHERE id=OLD.user_id AND address_id=OLD.address_id;
  UPDATE member_cards SET autofill_address_id=NULL
    WHERE user_id=OLD.user_id AND autofill_address_id=OLD.address_id;
  DELETE FROM addresses WHERE id=OLD.address_id AND registration_ref IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM users WHERE address_id=OLD.address_id)
    AND NOT EXISTS (SELECT 1 FROM memberships WHERE address_id=OLD.address_id)
    AND NOT EXISTS (SELECT 1 FROM member_cards WHERE autofill_address_id=OLD.address_id);
  DELETE FROM users WHERE id=(SELECT id FROM unused_guests WHERE id=OLD.user_id);
END;

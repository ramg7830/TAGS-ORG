-- Keep guest, staff and historical records intact. Compare contacts only in
-- the scope of a new application, event RSVP or volunteer group assignment.
-- The Worker supplies NFC, case-folded names. Normalize older names in place
-- in a separate key without altering the displayed names.
ALTER TABLE users ADD COLUMN name_key TEXT;
WITH RECURSIVE names(id, first, last) AS (
  SELECT id, lower(trim(replace(first_name,char(9),' '))), lower(trim(replace(last_name,char(9),' ')))
  FROM users
  UNION ALL
  SELECT id, replace(first,'  ',' '), replace(last,'  ',' ') FROM names
  WHERE instr(first,'  ') OR instr(last,'  ')
)
UPDATE users SET name_key=(
  SELECT json_array(first,last) FROM names WHERE id=users.id AND NOT instr(first,'  ') AND NOT instr(last,'  ')
);

-- Imported contacts may have formatted numbers or no phone. Ignore the
-- optional US country code and never match two missing values.
CREATE VIEW contact_keys AS
WITH contacts AS (
  SELECT id, nullif(lower(trim(email)),'') AS email,
    coalesce(name_key,json_array(lower(trim(first_name)),lower(trim(last_name)))) AS name_key,
    replace(replace(replace(replace(replace(replace(phone,' ',''),'+',''),'(',''),')',''),'-',''),'.','') AS digits
  FROM users
)
SELECT id, email, name_key, CASE WHEN length(digits)=11 AND substr(digits,1,1)='1'
  THEN substr(digits,2) ELSE nullif(digits,'') END AS phone
FROM contacts;

CREATE VIEW matching_contacts AS
SELECT a.id AS applicant, b.id AS existing FROM contact_keys a JOIN contact_keys b
  ON a.email=b.email OR a.phone=b.phone OR a.name_key=b.name_key;

-- Verified renewals reuse the primary contact and retain the per-year limit.
CREATE TRIGGER unique_application BEFORE INSERT ON memberships
WHEN NEW.linked_member=0 AND NEW.status<>'cancelled'
BEGIN
  SELECT RAISE(ABORT,'Duplicate membership contact') WHERE EXISTS (
    SELECT 1 FROM matching_contacts WHERE applicant=NEW.user_id AND existing IN (
      SELECT user_id FROM memberships WHERE status<>'cancelled'
      UNION SELECT user_id FROM user_roles WHERE role_id=(SELECT id FROM roles WHERE name='Member')
    )
  );
END;

CREATE TRIGGER unique_rsvp BEFORE INSERT ON event_rsvps BEGIN
  SELECT RAISE(ABORT,'Duplicate RSVP') WHERE EXISTS (
    SELECT 1 FROM event_rsvps r JOIN matching_contacts c ON c.existing=r.user_id
    WHERE c.applicant=NEW.user_id AND r.event_id=NEW.event_id
  );
END;
CREATE TRIGGER unique_rsvp_edit BEFORE UPDATE OF user_id,event_id ON event_rsvps
WHEN NEW.user_id<>OLD.user_id OR NEW.event_id<>OLD.event_id
BEGIN
  SELECT RAISE(ABORT,'Duplicate RSVP') WHERE EXISTS (
    SELECT 1 FROM event_rsvps r JOIN matching_contacts c ON c.existing=r.user_id
    WHERE c.applicant=NEW.user_id AND r.event_id=NEW.event_id AND r.rowid<>OLD.rowid
  );
END;

CREATE TRIGGER unique_volunteer BEFORE INSERT ON volunteers BEGIN
  SELECT RAISE(ABORT,'Duplicate volunteer') WHERE EXISTS (
    SELECT 1 FROM volunteers v JOIN matching_contacts c ON c.existing=v.user_id
    WHERE c.applicant=NEW.user_id AND v.event_volunteer_group_id=NEW.event_volunteer_group_id
  );
END;
CREATE TRIGGER unique_volunteer_edit BEFORE UPDATE OF user_id,event_volunteer_group_id ON volunteers
WHEN NEW.user_id<>OLD.user_id OR NEW.event_volunteer_group_id<>OLD.event_volunteer_group_id
BEGIN
  SELECT RAISE(ABORT,'Duplicate volunteer') WHERE EXISTS (
    SELECT 1 FROM volunteers v JOIN matching_contacts c ON c.existing=v.user_id
    WHERE c.applicant=NEW.user_id AND v.event_volunteer_group_id=NEW.event_volunteer_group_id AND v.rowid<>OLD.rowid
  );
END;

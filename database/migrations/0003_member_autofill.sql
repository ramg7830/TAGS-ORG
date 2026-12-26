-- Keep an applicant's reference separate from verified payments. Existing
-- applications retain their original history, including missing references.
ALTER TABLE memberships ADD COLUMN payment_transaction_id TEXT COLLATE NOCASE;
CREATE UNIQUE INDEX membership_payment_reference ON memberships(payment_transaction_id)
  WHERE status <> 'cancelled';
CREATE TRIGGER require_payment_reference BEFORE INSERT ON memberships
WHEN NEW.submitted_at IS NOT NULL AND
  (NEW.payment_transaction_id IS NULL OR length(trim(NEW.payment_transaction_id)) NOT BETWEEN 1 AND 128)
BEGIN
  SELECT RAISE(ABORT, 'Payment transaction ID required');
END;

-- A submission keeps its own address while the public form is under review.
ALTER TABLE addresses ADD COLUMN registration_ref TEXT;
CREATE UNIQUE INDEX registration_address ON addresses(registration_ref);
ALTER TABLE memberships ADD COLUMN address_id INTEGER REFERENCES addresses(id);
ALTER TABLE memberships ADD COLUMN linked_member INTEGER NOT NULL DEFAULT 0 CHECK(linked_member IN (0,1));
CREATE TRIGGER approve_address AFTER UPDATE OF status ON memberships
WHEN NEW.status = 'approved' AND OLD.status = 'pending' AND NEW.address_id IS NOT NULL
BEGIN
  UPDATE users SET address_id=NEW.address_id WHERE id=NEW.user_id;
END;

-- A stable reference survives renewals and private code rotation. The reference
-- alone cannot authorize a lookup. Existing members can request a private code.
CREATE TABLE member_cards (
  user_id INTEGER PRIMARY KEY REFERENCES users(id),
  member_ref TEXT NOT NULL UNIQUE DEFAULT ('TAGS-' || upper(hex(randomblob(5)))),
  lookup_hash BLOB UNIQUE CHECK (lookup_hash IS NULL OR length(lookup_hash)=32),
  autofill_address_id INTEGER REFERENCES addresses(id)
) STRICT, WITHOUT ROWID;

INSERT INTO member_cards(user_id)
SELECT user_id FROM memberships
UNION SELECT user_id FROM user_roles JOIN roles ON roles.id=role_id WHERE roles.name='Member';

CREATE TRIGGER new_member_card AFTER INSERT ON user_roles
WHEN NEW.role_id=(SELECT id FROM roles WHERE name='Member')
BEGIN
  INSERT OR IGNORE INTO member_cards(user_id) VALUES(NEW.user_id);
END;

-- A matching guest contact is not proof of possession. Only update the
-- autofill address on a renewal made with a verified ID.
CREATE TRIGGER approved_autofill_address AFTER UPDATE OF status ON memberships
WHEN NEW.status='approved' AND OLD.status='pending' AND NEW.address_id IS NOT NULL AND NEW.linked_member=1
BEGIN
  UPDATE member_cards SET autofill_address_id=NEW.address_id WHERE user_id=NEW.user_id;
END;

-- A new submission must never revive a previously declined private code.
CREATE TRIGGER close_member_lookup AFTER UPDATE OF status ON memberships
WHEN NEW.status='cancelled' AND NOT EXISTS (
  SELECT 1 FROM memberships WHERE user_id=NEW.user_id AND status<>'cancelled'
)
BEGIN
  UPDATE member_cards SET lookup_hash=NULL,autofill_address_id=NULL WHERE user_id=NEW.user_id;
END;

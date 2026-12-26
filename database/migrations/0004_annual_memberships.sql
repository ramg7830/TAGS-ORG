-- Replace just the plan column to expand its CHECK without dropping the
-- memberships table, its IDs, payment references, or approval triggers.
DROP VIEW membership_summary;
DROP INDEX one_annual_per_year;
DROP INDEX one_life_per_user;
ALTER TABLE memberships ADD COLUMN plan TEXT NOT NULL DEFAULT 'family_annual'
  CHECK(plan IN ('family_annual','single_annual','life'));
UPDATE memberships SET plan=membership_type;
ALTER TABLE memberships DROP COLUMN membership_type;
ALTER TABLE memberships RENAME COLUMN plan TO membership_type;
CREATE UNIQUE INDEX one_annual_per_year ON memberships(user_id,membership_year)
  WHERE membership_type IN ('family_annual','single_annual') AND status <> 'cancelled';
CREATE UNIQUE INDEX one_life_per_user ON memberships(user_id)
  WHERE membership_type='life' AND status <> 'cancelled';

-- Age and gender describe this year's application, never a guessed birth date.
ALTER TABLE memberships ADD COLUMN applicant_age INTEGER CHECK(applicant_age BETWEEN 0 AND 125);
ALTER TABLE memberships ADD COLUMN applicant_gender TEXT
  CHECK(applicant_gender IN ('Female','Male','Non-binary','Other','Prefer not to say'));
CREATE TRIGGER annual_applications BEFORE INSERT ON memberships
WHEN NEW.membership_type='life' OR
  (NEW.submitted_at IS NOT NULL AND (NEW.applicant_age IS NULL OR NEW.applicant_gender IS NULL))
BEGIN
  SELECT RAISE(ABORT, 'Choose an annual plan and enter age and gender');
END;

-- The primary applicant occupies the first place. Positions 2–4 cannot repeat.
CREATE TABLE membership_family_members (
  membership_id INTEGER NOT NULL REFERENCES memberships(id),
  position INTEGER NOT NULL CHECK(position BETWEEN 2 AND 4),
  first_name TEXT NOT NULL CHECK(length(trim(first_name)) BETWEEN 1 AND 60),
  last_name TEXT NOT NULL CHECK(length(trim(last_name)) BETWEEN 1 AND 60),
  age INTEGER NOT NULL CHECK(age BETWEEN 0 AND 125),
  gender TEXT NOT NULL CHECK(gender IN ('Female','Male','Non-binary','Other','Prefer not to say')),
  PRIMARY KEY(membership_id,position)
) STRICT, WITHOUT ROWID;

CREATE TRIGGER require_family_plan BEFORE INSERT ON membership_family_members
WHEN (SELECT membership_type FROM memberships WHERE id=NEW.membership_id) <> 'family_annual'
BEGIN
  SELECT RAISE(ABORT, 'Additional members require Family Annual');
END;
CREATE TRIGGER check_family_move BEFORE UPDATE OF membership_id ON membership_family_members
WHEN (SELECT membership_type FROM memberships WHERE id=NEW.membership_id) <> 'family_annual'
BEGIN
  SELECT RAISE(ABORT, 'Additional members require Family Annual');
END;
CREATE TRIGGER protect_family_plan BEFORE UPDATE OF membership_type ON memberships
WHEN NEW.membership_type <> 'family_annual' AND
  EXISTS(SELECT 1 FROM membership_family_members WHERE membership_id=OLD.id)
BEGIN
  SELECT RAISE(ABORT, 'Remove additional members before changing the plan');
END;

-- Preserve the original coverage rules for legacy Life members.
CREATE VIEW membership_summary AS
WITH totals AS (
    SELECT membership_id, sum(amount_cents) AS paid_cents
    FROM membership_payments WHERE status = 'settled'
    GROUP BY membership_id
), balances AS (
    SELECT m.*, coalesce(t.paid_cents, 0) AS paid_cents,
           coalesce(coalesce(t.paid_cents, 0) >= m.amount_due_cents, 0) AS paid,
           CAST(strftime('%Y', 'now', '-6 hours') AS INTEGER) AS current_year
    FROM memberships AS m
    LEFT JOIN totals AS t ON t.membership_id = m.id
)
SELECT id, user_id, membership_type, membership_year, status, amount_due_cents,
       paid_cents, paid, comments,
       (status = 'approved' AND paid AND
         (membership_year = current_year OR
          (membership_type = 'life' AND membership_year < current_year))) AS is_active
FROM balances;

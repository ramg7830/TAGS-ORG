-- Existing public registrations used Zelle. Cash has no transaction ID at submission.
ALTER TABLE memberships ADD COLUMN payment_method TEXT NOT NULL DEFAULT 'zelle'
  CHECK(payment_method IN ('zelle','cash'));
ALTER TABLE memberships ADD COLUMN cash_event TEXT
  CHECK(cash_event IS NULL OR (payment_method='cash' AND length(trim(cash_event)) BETWEEN 1 AND 120));

DROP TRIGGER require_payment_reference;
CREATE TRIGGER require_payment_reference BEFORE INSERT ON memberships
WHEN NEW.submitted_at IS NOT NULL
BEGIN
  SELECT RAISE(ABORT,'Payment transaction ID required')
    WHERE NEW.payment_method='zelle' AND
      (NEW.payment_transaction_id IS NULL OR length(trim(NEW.payment_transaction_id)) NOT BETWEEN 1 AND 128);
  SELECT RAISE(ABORT,'Invalid cash application')
    WHERE NEW.payment_method='cash' AND (NEW.payment_transaction_id IS NOT NULL OR NEW.status<>'pending'
      OR coalesce(NEW.amount_due_cents,0)<=0);
END;

-- The approval, payment, member card and notification commit as one transaction.
ALTER TABLE membership_payments ADD COLUMN received_by INTEGER REFERENCES user_accounts(user_id);
CREATE UNIQUE INDEX one_cash_receipt ON membership_payments(membership_id)
  WHERE payment_type='cash' AND received_by IS NOT NULL;

CREATE TABLE cash_receipt_sequences (
  membership_year INTEGER PRIMARY KEY,
  last_number INTEGER NOT NULL CHECK(last_number>=1001)
) STRICT;

CREATE TRIGGER settle_cash_membership AFTER UPDATE OF status ON memberships
WHEN OLD.status='pending' AND NEW.status='approved' AND NEW.payment_method='cash'
BEGIN
  SELECT RAISE(ABORT,'Cash receipt requires confirmation')
    WHERE NEW.reviewed_by IS NULL OR NEW.reviewed_at IS NULL OR NEW.approval_reason IS NOT 'Amount Received';
  SELECT RAISE(ABORT,'Payment already recorded')
    WHERE EXISTS (SELECT 1 FROM membership_payments WHERE membership_id=NEW.id AND status='settled');
  INSERT INTO cash_receipt_sequences(membership_year,last_number) VALUES(NEW.membership_year,1001)
    ON CONFLICT(membership_year) DO UPDATE SET last_number=last_number+1;
  INSERT INTO membership_payments(membership_id,transaction_id,amount_cents,payment_type,status,created_at,received_by)
  SELECT NEW.id, 'CASH-' || NEW.membership_year || '-' || last_number, NEW.amount_due_cents,
         'cash', 'settled', datetime(NEW.reviewed_at,'unixepoch'), NEW.reviewed_by
  FROM cash_receipt_sequences WHERE membership_year=NEW.membership_year;
END;

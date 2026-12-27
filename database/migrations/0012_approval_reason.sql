-- Earlier approvals did not ask the reviewer to confirm receipt.
ALTER TABLE memberships ADD COLUMN approval_reason TEXT
  CHECK (approval_reason IS NULL OR (status='approved' AND approval_reason='Amount Received'));

-- Public roster only. Trustee status does not change sign-in privileges.
-- Keep the original portrait IDs and leave existing office assignments in place.
CREATE TABLE trustees (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 120),
  name_key TEXT NOT NULL UNIQUE,
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  updated_by INTEGER REFERENCES user_accounts(user_id),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
) STRICT;

INSERT INTO trustees(id,name,name_key) VALUES
  ('sharath-rao','Sharath Rao','sharath rao'),
  ('rakesh-mora','Rakesh Mora','rakesh mora'),
  ('vinay-bele','Vinay Bele','vinay bele'),
  ('rameshwar-gudimalla','Rameshwar Gudimalla','rameshwar gudimalla'),
  ('sridhar-nadhikudi','Sridhar Nadhikudi','sridhar nadhikudi'),
  ('kavitha-palle','Kavitha Palle','kavitha palle'),
  ('venkat-chintal','Venkat Chintal','venkat chintal'),
  ('srinivas-sade','Srinivas Sade','srinivas sade'),
  ('praveen-chinta','Praveen Chinta','praveen chinta'),
  ('praveen-singirikonda','Praveen Singirikonda','praveen singirikonda'),
  ('naveen-chepuri','Naveen Chepuri','naveen chepuri'),
  ('nand-rai','Nand K. Rai','nand k. rai'),
  ('vinay-kantha-rao','Vinay Kanth Rao','vinay kanth rao');

-- All six offices share a revision. Invalidate stale forms even when the
-- removed trustee was not assigned an office when the list was loaded.
CREATE TRIGGER vacate_trustee_office AFTER UPDATE OF active ON trustees
WHEN OLD.active=1 AND NEW.active=0
BEGIN
  UPDATE trustee_offices SET
    trustee_id=CASE WHEN trustee_id=OLD.id THEN NULL ELSE trustee_id END,
    updated_by=CASE WHEN trustee_id=OLD.id THEN NEW.updated_by ELSE updated_by END,
    revision=revision+1;
END;

CREATE TRIGGER require_active_officer BEFORE UPDATE OF trustee_id ON trustee_offices
WHEN NEW.trustee_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM trustees WHERE id=NEW.trustee_id AND active=1
)
BEGIN
  SELECT RAISE(ABORT, 'Select an active trustee');
END;

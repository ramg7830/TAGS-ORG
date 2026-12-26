-- One compressed portrait per trustee. A nonzero revision and NULL photo
-- mean the picture was deliberately removed and must not be re-imported.
ALTER TABLE trustees ADD COLUMN photo BLOB CHECK (length(photo) BETWEEN 1 AND 100000);
ALTER TABLE trustees ADD COLUMN photo_version INTEGER NOT NULL DEFAULT 0 CHECK (photo_version>=0);

-- Your own reference for a property (spreadsheet row id, broker code, old system id).
-- The CSV import uses it so loading the same file twice never creates duplicates.
ALTER TABLE properties ADD COLUMN external_ref TEXT;
CREATE UNIQUE INDEX uq_prop_external_ref ON properties(external_ref) WHERE external_ref IS NOT NULL;

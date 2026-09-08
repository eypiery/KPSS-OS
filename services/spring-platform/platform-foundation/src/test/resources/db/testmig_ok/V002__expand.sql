-- EXPAND: additive, backward-compatible.
ALTER TABLE it_widget ADD COLUMN IF NOT EXISTS note TEXT;

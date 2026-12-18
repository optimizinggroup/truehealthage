-- Which video or post sent the user (utm_content on the bio link).
-- Nullable and additive: existing rows and older app builds are unaffected.
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS utm_content text;

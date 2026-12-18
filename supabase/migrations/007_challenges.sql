-- Friend challenges: "Can you beat my score?"
-- A user who opts in creates a row; the share link carries only the random
-- token. A friend's browser reads the row through get_challenge(), which
-- returns first name and score gap only: never answers, age or email.
CREATE TABLE IF NOT EXISTS public.challenges (
  token            text PRIMARY KEY CHECK (token ~ '^[A-Za-z0-9]{12,32}$'),
  user_id          uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  first_name       text CHECK (char_length(first_name) <= 40),
  age_diff         integer NOT NULL CHECK (age_diff BETWEEN -30 AND 30),
  reversible_years integer CHECK (reversible_years BETWEEN 0 AND 30),
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS challenges_user_id_idx ON public.challenges(user_id);

ALTER TABLE public.challenges ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS challenges_insert_own ON public.challenges;
CREATE POLICY challenges_insert_own ON public.challenges
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS challenges_select_own ON public.challenges;
CREATE POLICY challenges_select_own ON public.challenges
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS challenges_delete_own ON public.challenges;
CREATE POLICY challenges_delete_own ON public.challenges
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- Public lookup by token (the token is the secret).
CREATE OR REPLACE FUNCTION public.get_challenge(p_token text)
RETURNS TABLE (first_name text, age_diff integer, reversible_years integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT c.first_name, c.age_diff, c.reversible_years
  FROM public.challenges c
  WHERE c.token = p_token
$$;
REVOKE ALL ON FUNCTION public.get_challenge(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_challenge(text) TO anon, authenticated;

-- Record the new share types so share counts can be measured per feature.
ALTER TABLE public.share_events DROP CONSTRAINT IF EXISTS share_events_platform_check;
ALTER TABLE public.share_events ADD CONSTRAINT share_events_platform_check
  CHECK (platform = ANY (ARRAY['twitter','facebook','linkedin','whatsapp','instagram','copy','native',
                               'picture','picture_download','challenge','invite_copy','invite_native']));

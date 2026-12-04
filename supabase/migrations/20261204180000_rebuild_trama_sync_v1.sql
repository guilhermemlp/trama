-- Trama: clean encrypted-sync schema
-- Recreates the only table used by the current app. Auth users are preserved.
DROP TABLE IF EXISTS public.diary_entry_metrics;
DROP TABLE IF EXISTS public.diary_entries;
DROP TABLE IF EXISTS public.diary_metric_catalog;
DROP TABLE IF EXISTS public.trama_records;
DROP TABLE IF EXISTS public.trama_sync_vault;
DROP TABLE IF EXISTS public.trama_sync_v1;

CREATE TABLE public.trama_sync_v1 (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  salt text NOT NULL CHECK (char_length(salt) BETWEEN 16 AND 128),
  iv text NOT NULL CHECK (char_length(iv) BETWEEN 12 AND 64),
  ciphertext text NOT NULL CHECK (char_length(ciphertext) BETWEEN 1 AND 5000000),
  revision bigint NOT NULL DEFAULT 1 CHECK (revision > 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.trama_sync_v1 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.trama_sync_v1 FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.trama_sync_v1 TO authenticated;

CREATE POLICY "Users can read their own encrypted snapshot"
  ON public.trama_sync_v1 FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);
CREATE POLICY "Users can create their own encrypted snapshot"
  ON public.trama_sync_v1 FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "Users can update their own encrypted snapshot"
  ON public.trama_sync_v1 FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "Users can delete their own encrypted snapshot"
  ON public.trama_sync_v1 FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

CREATE OR REPLACE FUNCTION public.trama_sync_save_v1(
  p_salt text, p_iv text, p_ciphertext text, p_expected_revision bigint
) RETURNS bigint
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_revision bigint;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_expected_revision IS NULL OR p_expected_revision < 0 THEN
    RAISE EXCEPTION 'Invalid expected revision' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_user_id::text, 0));
  SELECT revision INTO v_revision
    FROM public.trama_sync_v1 WHERE user_id = v_user_id FOR UPDATE;
  IF NOT FOUND THEN
    IF p_expected_revision <> 0 THEN
      RAISE EXCEPTION 'sync_conflict' USING ERRCODE = '40001';
    END IF;
    INSERT INTO public.trama_sync_v1(user_id,salt,iv,ciphertext,revision,updated_at)
      VALUES(v_user_id,p_salt,p_iv,p_ciphertext,1,now());
    RETURN 1;
  END IF;
  IF v_revision <> p_expected_revision THEN
    RAISE EXCEPTION 'sync_conflict' USING ERRCODE = '40001';
  END IF;
  UPDATE public.trama_sync_v1
    SET salt=p_salt, iv=p_iv, ciphertext=p_ciphertext,
        revision=v_revision+1, updated_at=now()
    WHERE user_id=v_user_id;
  RETURN v_revision+1;
END;
$function$;

REVOKE ALL ON FUNCTION public.trama_sync_save_v1(text,text,text,bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.trama_sync_save_v1(text,text,text,bigint) TO authenticated;

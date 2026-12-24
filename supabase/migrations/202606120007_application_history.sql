CREATE TABLE IF NOT EXISTS public.application_history (
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 event_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 application_id text NOT NULL,
 status text NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.application_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY history_owner_read ON public.application_history FOR SELECT TO authenticated USING (auth.uid() = user_id);
REVOKE ALL ON public.application_history FROM anon, authenticated;
GRANT SELECT ON public.application_history TO authenticated;
CREATE INDEX IF NOT EXISTS history_user_date ON public.application_history(user_id, occurred_at DESC);
CREATE FUNCTION public.capture_application_status() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
 IF TG_OP = 'INSERT' THEN
  INSERT INTO public.application_history(user_id,application_id,status) VALUES (NEW.user_id,NEW.id::text,coalesce(NEW.payload->>'status','Saved'));
 ELSIF NEW.payload->>'status' IS DISTINCT FROM OLD.payload->>'status' THEN
  INSERT INTO public.application_history(user_id,application_id,status) VALUES (NEW.user_id,NEW.id::text,coalesce(NEW.payload->>'status','Saved'));
 END IF;
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.capture_application_status() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER application_status_history AFTER INSERT OR UPDATE ON public.job_hunter_applications FOR EACH ROW EXECUTE FUNCTION public.capture_application_status();

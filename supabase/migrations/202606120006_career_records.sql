CREATE TABLE IF NOT EXISTS public.career_records (
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 id uuid NOT NULL, kind text NOT NULL CHECK (kind IN ('goal','milestone','certification','question','alert','progress')),
 title text NOT NULL CHECK (length(title) BETWEEN 1 AND 200), detail text NOT NULL CHECK (length(detail)<=8000),
 done boolean NOT NULL DEFAULT false, due text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,id)
);
ALTER TABLE public.career_records ENABLE ROW LEVEL SECURITY;
CREATE POLICY career_records_owner ON public.career_records FOR ALL TO authenticated USING (auth.uid()=user_id) WITH CHECK (auth.uid()=user_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.career_records TO authenticated;

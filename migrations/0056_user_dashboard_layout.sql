CREATE TABLE IF NOT EXISTS public.user_dashboard_layout (
  user_id varchar PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  layout jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_dashboard_layout ENABLE ROW LEVEL SECURITY;

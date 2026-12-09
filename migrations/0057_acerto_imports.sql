-- Separate reimbursement reconciliation from invoice/purchase import lifecycles.
CREATE TABLE IF NOT EXISTS public.acerto_imports (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id varchar NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  source_type text NOT NULL DEFAULT 'acerto_reembolso' CHECK (source_type = 'acerto_reembolso'),
  source_name text,
  status text NOT NULL DEFAULT 'acerto_preview' CHECK (status IN ('acerto_preview', 'acerto_confirmed')),
  request_payload text NOT NULL,
  preview_payload text NOT NULL,
  confirmed_payload text,
  total_items integer NOT NULL DEFAULT 0 CHECK (total_items >= 0),
  imported_items integer NOT NULL DEFAULT 0 CHECK (imported_items >= 0),
  skipped_items integer NOT NULL DEFAULT 0 CHECK (skipped_items >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  confirmed_at timestamptz
);
CREATE INDEX IF NOT EXISTS idx_acerto_imports_owner_history ON public.acerto_imports(user_id, status, confirmed_at DESC);
ALTER TABLE public.acerto_imports ENABLE ROW LEVEL SECURITY;

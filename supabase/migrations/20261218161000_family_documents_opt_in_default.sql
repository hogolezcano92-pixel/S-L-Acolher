-- Documents and photos are opt-in for family access.
ALTER TABLE public.patient_family_links
  ALTER COLUMN can_view_documents SET DEFAULT false;

UPDATE public.patient_family_links
SET can_view_documents = false,
    updated_at = now()
WHERE can_view_documents IS DISTINCT FROM false;

alter table public.patients
  add column if not exists deleted_at timestamptz;

create index if not exists patients_active_name_idx
  on public.patients (status, full_name)
  where deleted_at is null;

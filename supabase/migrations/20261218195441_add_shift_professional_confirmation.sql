alter table public.shifts
  add column if not exists professional_confirmation_requested_at timestamptz,
  add column if not exists professional_confirmed_at timestamptz;

create index if not exists shifts_pending_professional_confirmation_idx
  on public.shifts (start_at)
  where status = 'agendado'
    and professional_id is not null
    and professional_confirmed_at is null;

create table if not exists public.shift_absence_requests (
  id uuid primary key default gen_random_uuid(),
  shift_id uuid not null references public.shifts(id) on delete cascade,
  professional_id uuid not null references public.professionals(id) on delete restrict,
  requested_by_profile_id uuid not null references public.profiles(id) on delete restrict,
  reason text not null,
  status text not null default 'pendente' check (status in ('pendente','aprovada','recusada')),
  reviewed_by_profile_id uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  review_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists shift_absence_requests_shift_created_idx on public.shift_absence_requests(shift_id, created_at desc);
create index if not exists shift_absence_requests_status_created_idx on public.shift_absence_requests(status, created_at desc);
create unique index if not exists shift_absence_requests_one_pending_per_shift on public.shift_absence_requests(shift_id) where status = 'pendente';
alter table public.shift_absence_requests enable row level security;
revoke all on public.shift_absence_requests from anon, authenticated;
grant select, insert, update, delete on public.shift_absence_requests to service_role;

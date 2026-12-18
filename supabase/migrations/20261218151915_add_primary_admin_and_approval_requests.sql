alter table public.profiles
  add column if not exists is_primary_admin boolean not null default false;

create unique index if not exists profiles_single_primary_admin_idx
  on public.profiles (is_primary_admin)
  where is_primary_admin = true;

do $$
declare admin_count integer;
begin
  select count(*) into admin_count
  from public.profiles
  where role = 'gestao' and status = 'ativo';

  if admin_count <> 1 then
    raise exception 'Expected exactly one active gestao profile to promote, found %', admin_count;
  end if;

  update public.profiles
  set is_primary_admin = true, updated_at = now()
  where role = 'gestao' and status = 'ativo';
end $$;

create table if not exists public.admin_registration_requests (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null unique references public.profiles(id) on delete cascade,
  full_name text not null,
  email text not null,
  phone text,
  status text not null default 'pendente'
    check (status in ('pendente', 'aprovado', 'rejeitado')),
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists admin_registration_requests_status_created_idx
  on public.admin_registration_requests (status, created_at desc);

alter table public.admin_registration_requests enable row level security;

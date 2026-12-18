alter table public.documents
  add column if not exists expiration_date date;

create index if not exists documents_professional_expiration_idx
  on public.documents (expiration_date)
  where category = 'documento_profissional'
    and expiration_date is not null;

create or replace function app_private.protect_primary_admin_flag()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    if (tg_op = 'INSERT' and new.is_primary_admin = true)
      or (tg_op = 'UPDATE' and new.is_primary_admin is distinct from old.is_primary_admin) then
      raise exception 'Only the trusted server may change the primary admin flag';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists protect_primary_admin_flag on public.profiles;
create trigger protect_primary_admin_flag
before insert or update of is_primary_admin on public.profiles
for each row execute function app_private.protect_primary_admin_flag();

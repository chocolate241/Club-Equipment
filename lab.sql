create table public.lab_inventory(id int primary key check(id=1), revision bigint not null, payload jsonb not null, event jsonb not null);
create table public.lab_history(revision bigint primary key, happened timestamptz not null default now(), event jsonb not null);
alter table public.lab_inventory enable row level security;
alter table public.lab_history enable row level security;
revoke all on public.lab_inventory, public.lab_history from public,anon,authenticated,service_role;
grant select,insert,update on public.lab_inventory to service_role;
grant select,insert on public.lab_history to service_role;
create function public.lab_record() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='UPDATE' and new.revision<>old.revision+1 then raise exception 'stale'; end if;
 insert into public.lab_history(revision,event) values(new.revision,new.event);
 return new;
end $$;
revoke execute on function public.lab_record() from public,anon,authenticated;
create trigger lab_audit after insert or update on public.lab_inventory for each row execute function public.lab_record();

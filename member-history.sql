create table public.lab_member_history(id text primary key, at bigint not null, label text not null);
alter table public.lab_member_history enable row level security;
revoke all on public.lab_member_history from public,anon,authenticated,service_role;
grant select,insert on public.lab_member_history to service_role;
create index lab_member_history_time on public.lab_member_history(at desc);

create table public.lab_members(
id uuid primary key default gen_random_uuid(), student text unique not null, name text not null, digest text not null, blocked boolean not null default false, ai boolean not null default true, generation int not null default 0, created_at timestamptz not null default now());
alter table public.lab_members enable row level security;
revoke all on public.lab_members from public,anon,authenticated;
grant select,insert,update,delete on public.lab_members to service_role;

-- Sign-in allow-list. Anyone can request a magic link, but only e-mails listed
-- (and active) in app_users can read or change anything.
-- Add someone:   insert into app_users (email, role) values ('name@example.com', 'analyst');
-- Remove access: update app_users set active = false where email = 'name@example.com';

create table if not exists app_users (
  email text primary key check (email = lower(email)),
  role text not null default 'analyst' check (role in ('admin', 'analyst', 'viewer')),
  active boolean not null default true,
  added_at timestamptz default now()
);
alter table app_users enable row level security;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create or replace function private.is_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.app_users u
    where u.email = lower(coalesce(auth.jwt() ->> 'email', '')) and u.active
  );
$$;

create or replace function private.can_edit()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.app_users u
    where u.email = lower(coalesce(auth.jwt() ->> 'email', '')) and u.active and u.role in ('admin', 'analyst')
  );
$$;

revoke all on function private.is_member() from public;
revoke all on function private.can_edit() from public;
grant execute on function private.is_member() to authenticated;
grant execute on function private.can_edit() to authenticated;

-- A signed-in user can see their own allow-list row (the app uses it to show "no access yet").
create policy "see own membership" on app_users for select to authenticated
  using (email = lower(coalesce((select auth.jwt()) ->> 'email', '')));

-- Replace the open policies from 0001 with member-only ones.
drop policy if exists "read assets" on assets;
drop policy if exists "add assets" on assets;
drop policy if exists "edit assets" on assets;
drop policy if exists "read events" on events;
drop policy if exists "read alerts" on alerts;
drop policy if exists "update alert status" on alerts;
drop policy if exists "read briefs" on briefs;
drop policy if exists "read stream status" on stream_status;

create policy "members read assets" on assets for select to authenticated using ((select private.is_member()));
create policy "editors add assets" on assets for insert to authenticated with check ((select private.can_edit()));
create policy "editors edit assets" on assets for update to authenticated using ((select private.can_edit())) with check ((select private.can_edit()));
create policy "members read events" on events for select to authenticated using ((select private.is_member()));
create policy "members read alerts" on alerts for select to authenticated using ((select private.is_member()));
create policy "editors update alerts" on alerts for update to authenticated using ((select private.can_edit())) with check ((select private.can_edit()));
create policy "members read briefs" on briefs for select to authenticated using ((select private.is_member()));
create policy "members read stream status" on stream_status for select to authenticated using ((select private.is_member()));

-- The view must respect the caller's permissions (worker-only data).
alter view llm_usage_daily set (security_invoker = true);

-- Indexes for foreign keys used in joins.
create index if not exists raw_items_asset on raw_items (asset_id);
create index if not exists events_raw_item on events (raw_item_id);
create index if not exists briefs_asset on briefs (asset_id, week_start desc);

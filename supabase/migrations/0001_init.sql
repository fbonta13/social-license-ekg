-- Social License EKG: initial schema.
-- The browser reads with the anon key + RLS (signed-in users only).
-- The worker writes with the service-role key, which bypasses RLS.

create table if not exists assets (
  id text primary key,
  org_id uuid,                                  -- reserved for multi-tenant (phase 3)
  name text not null,
  commodity text default '',
  country text not null,
  region text default '',
  lat double precision default 0,
  lon double precision default 0,
  operator text default '',
  stage text default '',
  languages text[] default '{}',
  aliases text[] default '{}',
  actors jsonb default '[]',
  investors jsonb default '[]',
  deadlines jsonb default '[]',
  elections jsonb default '[]',
  summary text default '',
  considerations text default '',
  streams text[] default '{}',
  feeds text[] default '{}',
  demo boolean default false,
  created_at timestamptz default now()
);

create table if not exists raw_items (
  id uuid primary key default gen_random_uuid(),
  asset_id text not null references assets(id) on delete cascade,
  stream text not null,
  url text,
  title text not null,
  text text default '',
  source_name text default '',
  language text,
  published_at timestamptz,
  fetched_at timestamptz default now(),
  hash text not null,
  status text not null default 'new' check (status in ('new','irrelevant','classified','error')),
  unique (asset_id, hash)
);
create index if not exists raw_items_status on raw_items (status, fetched_at);

create table if not exists events (
  id text primary key,
  asset_id text not null references assets(id) on delete cascade,
  raw_item_id uuid references raw_items(id) on delete set null,
  cluster_id text not null,
  stream text not null,
  family text not null,
  channel text not null,
  occurred_at timestamptz not null,
  published_at timestamptz,
  title text not null,
  summary text default '',
  source_name text default '',
  source_url text,
  language text default 'und',
  actor text default '',
  actor_type text default '',
  procedural_stage text,
  issues text[] default '{}',
  stance text not null,
  authority text not null,
  reach text not null,
  dims jsonb not null,
  binding_type text,
  corporate_progress_claim boolean default false,
  confidence real default 0.5,
  is_novel boolean default true,
  doc_hash text,
  event_signature text,
  created_at timestamptz default now()
);
create index if not exists events_asset_time on events (asset_id, occurred_at desc);
create index if not exists events_cluster on events (cluster_id);

create table if not exists alerts (
  id text primary key,
  asset_id text not null references assets(id) on delete cascade,
  rule text not null,
  raised_at timestamptz not null,
  title text not null,
  explanation text default '',
  evidence text[] default '{}',
  families text[] default '{}',
  status text not null default 'open' check (status in ('open','acknowledged','closed')),
  notified_at timestamptz
);
create index if not exists alerts_asset on alerts (asset_id, raised_at desc);

create table if not exists briefs (
  id text primary key,
  asset_id text not null references assets(id) on delete cascade,
  week_start date not null,
  phase text not null,
  response text not null,
  headline text not null,
  body text not null,
  generated_by text default '',
  created_at timestamptz default now(),
  unique (asset_id, week_start)
);

create table if not exists stream_status (
  asset_id text not null references assets(id) on delete cascade,
  stream text not null,
  last_polled_at timestamptz,
  last_item_at timestamptz,
  items_7d int default 0,
  status text default 'ok',
  note text,
  primary key (asset_id, stream)
);

create table if not exists page_watch (
  asset_id text not null references assets(id) on delete cascade,
  url text not null,
  stream text not null,
  last_hash text,
  last_text text,
  last_checked timestamptz,
  primary key (asset_id, url)
);

-- Token accounting: the data you need to decide when self-hosting pays off.
create table if not exists llm_usage (
  id bigserial primary key,
  at timestamptz default now(),
  task text not null,
  model text not null,
  asset_id text,
  input_tokens int,
  output_tokens int
);
create or replace view llm_usage_daily as
  select date_trunc('day', at)::date as day, task, model, count(*) as calls,
         sum(input_tokens) as input_tokens, sum(output_tokens) as output_tokens
  from llm_usage group by 1, 2, 3 order by 1 desc;

-- Row-level security: signed-in users can read everything and add assets.
-- Tighten to per-organisation policies when org_id is introduced.
alter table assets enable row level security;
alter table raw_items enable row level security;
alter table events enable row level security;
alter table alerts enable row level security;
alter table briefs enable row level security;
alter table stream_status enable row level security;
alter table page_watch enable row level security;
alter table llm_usage enable row level security;

create policy "read assets" on assets for select to authenticated using (true);
create policy "add assets" on assets for insert to authenticated with check (true);
create policy "edit assets" on assets for update to authenticated using (true);
create policy "read events" on events for select to authenticated using (true);
create policy "read alerts" on alerts for select to authenticated using (true);
create policy "update alert status" on alerts for update to authenticated using (true);
create policy "read briefs" on briefs for select to authenticated using (true);
create policy "read stream status" on stream_status for select to authenticated using (true);
-- raw_items, page_watch and llm_usage stay worker-only (no policies = no browser access).

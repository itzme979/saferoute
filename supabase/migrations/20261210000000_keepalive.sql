-- Keep-alive heartbeat.
-- Supabase pauses free-tier projects after about a week without activity.
-- api/keepalive.ts (a daily Vercel cron) calls public.keepalive(), which
-- writes one row so the database sees real activity. The table holds no
-- user data: just a single timestamp.

create table if not exists public.app_heartbeat (
  id smallint primary key default 1 check (id = 1),
  last_seen timestamptz not null default now()
);
alter table public.app_heartbeat enable row level security;
-- No policies: the table is only touched through keepalive() below.

create or replace function public.keepalive()
returns timestamptz language sql volatile security definer set search_path = public as $$
  insert into public.app_heartbeat (id, last_seen) values (1, now())
  on conflict (id) do update set last_seen = excluded.last_seen
  returning last_seen;
$$;

revoke all on function public.keepalive() from public;
grant execute on function public.keepalive() to anon, authenticated;

-- Check-in monitor reliability.
--
-- 1. claim_due_checkins(): the monitor claims overdue check-ins in one
--    statement (FOR UPDATE SKIP LOCKED) before emailing anyone, so two
--    overlapping monitor runs can never email the same contacts twice.
--    The grace period is applied in SQL, so check-ins still inside their
--    grace period can no longer crowd overdue ones out of the batch.
-- 2. claim_all_clear_checkins(): when someone confirms arrival AFTER their
--    contacts were emailed, the monitor sends those contacts an all-clear.
-- 3. journeys.time_zone: emails show times in the traveller's local time
--    instead of UTC.

-- New notification state while emails are being sent.
alter table public.checkins drop constraint if exists checkins_notification_status_check;
alter table public.checkins add constraint checkins_notification_status_check
  check (notification_status in ('none', 'user_reminded', 'sending', 'contacts_notified', 'contacts_notify_failed', 'not_configured'));

alter table public.checkins add column if not exists all_clear_sent_at timestamptz;

alter table public.outbound_messages drop constraint if exists outbound_messages_kind_check;
alter table public.outbound_messages add constraint outbound_messages_kind_check
  check (kind in ('invite', 'journey_share', 'sos', 'missed_checkin', 'arrival_confirmed'));

-- IANA zone name such as 'America/Toronto', set by the browser.
alter table public.journeys add column if not exists time_zone text
  check (time_zone is null or time_zone ~ '^[A-Za-z0-9_+/-]{1,64}$');

create index if not exists checkins_all_clear_idx on public.checkins (updated_at)
  where status = 'confirmed' and notification_status = 'contacts_notified' and all_clear_sent_at is null;

-- Claims overdue check-ins (expected arrival + grace has passed) and marks them
-- missed/sending. Also reclaims any left in 'sending' for over 10 minutes by a
-- monitor run that crashed. Check-ins of journeys that already ended are
-- cancelled instead of claimed.
create or replace function public.claim_due_checkins(p_limit int default 100)
returns setof public.checkins language plpgsql security definer set search_path = public as $$
begin
  update public.checkins c set status = 'cancelled'
  from public.journeys j
  where j.id = c.journey_id and j.status <> 'active'
    and c.status in ('scheduled', 'reminded');

  return query
  update public.checkins c set status = 'missed', notification_status = 'sending'
  where c.id in (
    select d.id from public.checkins d
    join public.journeys j on j.id = d.journey_id and j.status = 'active'
    where (d.status in ('scheduled', 'reminded')
           and d.expected_arrival + make_interval(mins => d.grace_minutes) <= now())
       or (d.status = 'missed' and d.notification_status = 'sending'
           and d.updated_at < now() - interval '10 minutes')
    order by d.expected_arrival
    limit greatest(1, least(p_limit, 500))
    for update of d skip locked
  )
  returning c.*;
end $$;

-- Claims confirmed check-ins whose contacts were told about a missed check-in
-- and have not yet been sent an all-clear. Confirmations older than a day are
-- skipped: an all-clear that late would only confuse.
create or replace function public.claim_all_clear_checkins(p_limit int default 100)
returns setof public.checkins language plpgsql security definer set search_path = public as $$
begin
  return query
  update public.checkins c set all_clear_sent_at = now()
  where c.id in (
    select d.id from public.checkins d
    where d.status = 'confirmed' and d.notification_status = 'contacts_notified'
      and d.all_clear_sent_at is null and d.updated_at > now() - interval '1 day'
    order by d.updated_at
    limit greatest(1, least(p_limit, 500))
    for update of d skip locked
  )
  returning c.*;
end $$;

-- Only the service role (the monitor) may call these.
revoke all on function public.claim_due_checkins(int) from public, anon, authenticated;
revoke all on function public.claim_all_clear_checkins(int) from public, anon, authenticated;
grant execute on function public.claim_due_checkins(int) to service_role;
grant execute on function public.claim_all_clear_checkins(int) to service_role;

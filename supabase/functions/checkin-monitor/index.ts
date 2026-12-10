// Runs every minute via pg_cron (see supabase/cron.sql).
//
// 1. Claims SafeArrival check-ins whose expected arrival time + grace period
//    has passed without confirmation (claim_due_checkins, which locks each row
//    so overlapping runs never email the same contacts twice), then follows
//    each user's own preferences: an in-app notice for the user, and (only if
//    they opted in and selected contacts) a calm email to those contacts.
// 2. If someone confirms arrival after their contacts were emailed, sends
//    those contacts a short all-clear (claim_all_clear_checkins).
//
// It never contacts emergency services and never states that the user is in danger.
import { adminClient, appUrl, formatLocalTime, json, sendEmail } from '../_shared/common.ts';

type Admin = ReturnType<typeof adminClient>;
type CheckinRow = {
  id: string;
  journey_id: string;
  user_id: string;
  expected_arrival: string;
  notify_contacts: boolean;
  contact_ids: string[];
  status: string;
};

const BATCH = 100;

async function context(admin: Admin, c: CheckinRow) {
  const [{ data: journey }, { data: profile }] = await Promise.all([
    admin.from('journeys').select('id, status, destination, share_token, share_enabled, time_zone').eq('id', c.journey_id).single(),
    admin.from('profiles').select('full_name').eq('id', c.user_id).single(),
  ]);
  const name = ((profile?.full_name as string | undefined) || 'Your contact').trim().split(' ')[0];
  return { journey, name };
}

/** Contacts the user picked for this check-in who accepted and allow check-in alerts. */
async function alertContacts(admin: Admin, c: CheckinRow) {
  if (!c.notify_contacts || c.contact_ids.length === 0) return [];
  const { data } = await admin.from('trusted_contacts').select('id, name, email')
    .in('id', c.contact_ids).eq('owner_id', c.user_id).eq('invite_status', 'accepted').eq('can_receive_checkin_alerts', true);
  return (data ?? []).filter((x) => !!x.email) as { id: string; name: string; email: string }[];
}

async function handleMissed(admin: Admin, c: CheckinRow) {
  let notificationStatus = 'not_configured';
  const contacts = await alertContacts(admin, c);
  if (c.notify_contacts && c.contact_ids.length > 0) {
    const { journey, name } = await context(admin, c);
    const destination = journey?.destination?.label ?? 'their destination';
    const when = formatLocalTime(c.expected_arrival, journey?.time_zone);
    let delivered = 0;
    for (const contact of contacts) {
      const ok = await sendEmail({
        to: contact.email,
        subject: `${name} hasn't confirmed their arrival yet`,
        heading: `${name} hasn't checked in yet`,
        paragraphs: [
          `${name} planned to arrive at ${destination} by ${when} and asked SafeRoute to let you know if they didn't confirm arrival.`,
          'This does not necessarily mean anything is wrong. They may have forgotten to check in, lost signal, or their phone battery may have run out.',
          'You may want to try contacting them directly. If they confirm arrival, SafeRoute will email you again.',
        ],
        button: journey?.share_enabled && journey?.share_token ? { label: 'View shared journey', url: `${appUrl()}/s/${journey.share_token}` } : undefined,
      });
      if (ok) delivered++;
    }
    notificationStatus = delivered > 0 ? 'contacts_notified' : 'contacts_notify_failed';
    await admin.from('outbound_messages').insert({ user_id: c.user_id, kind: 'missed_checkin', recipient_count: contacts.length, delivered_count: delivered });
  }
  // Only the notification status: if the user confirmed while emails were
  // going out, their 'confirmed' status must stay (and triggers the all-clear).
  await admin.from('checkins').update({ notification_status: notificationStatus }).eq('id', c.id);
  await admin.from('notifications').insert({
    user_id: c.user_id,
    type: 'checkin',
    title: 'Arrival check-in missed',
    body: notificationStatus === 'contacts_notified'
      ? 'Your selected contacts were emailed that you have not confirmed arrival. Confirm now and they will be told you arrived.'
      : 'You have not confirmed your arrival. You can still confirm now.',
    link: '/journey',
  });
}

async function handleAllClear(admin: Admin, c: CheckinRow) {
  const contacts = await alertContacts(admin, c);
  if (contacts.length === 0) return;
  const { journey, name } = await context(admin, c);
  const destination = journey?.destination?.label ?? 'their destination';
  let delivered = 0;
  for (const contact of contacts) {
    const ok = await sendEmail({
      to: contact.email,
      subject: `${name} has confirmed they arrived`,
      heading: `${name} has checked in`,
      paragraphs: [
        `Good news: ${name} has now confirmed their arrival at ${destination} (${formatLocalTime(new Date(), journey?.time_zone)}).`,
        'You do not need to do anything else.',
      ],
    });
    if (ok) delivered++;
  }
  await admin.from('outbound_messages').insert({ user_id: c.user_id, kind: 'arrival_confirmed', recipient_count: contacts.length, delivered_count: delivered });
}

Deno.serve(async (req) => {
  const secret = Deno.env.get('CRON_SECRET');
  if (!secret || req.headers.get('x-cron-secret') !== secret) return json({ error: 'Forbidden' }, 403);

  const admin = adminClient();
  const { data: due, error } = await admin.rpc('claim_due_checkins', { p_limit: BATCH });
  if (error) return json({ error: error.message }, 500);

  let processed = 0;
  let failed = 0;
  for (const c of (due ?? []) as CheckinRow[]) {
    try {
      await handleMissed(admin, c);
      processed++;
    } catch (e) {
      // Left in 'sending'; claim_due_checkins retries it after 10 minutes.
      failed++;
      console.error('missed check-in', c.id, e);
    }
  }

  let allClear = 0;
  const { data: confirmed, error: acErr } = await admin.rpc('claim_all_clear_checkins', { p_limit: BATCH });
  if (acErr) console.error('all-clear claim', acErr.message);
  for (const c of (confirmed ?? []) as CheckinRow[]) {
    try {
      await handleAllClear(admin, c);
      allClear++;
    } catch (e) {
      console.error('all-clear', c.id, e);
    }
  }

  return json({ processed, failed, allClear });
});

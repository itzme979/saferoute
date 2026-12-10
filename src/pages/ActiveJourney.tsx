import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  IconCheckCircle, IconClock, IconCopy, IconCrosshair, IconEyeOff, IconNavigation, IconPin, IconRoute, IconShare, IconSos, IconStop, IconUsers,
} from '@/components/icons';
import { LazyMap, type MapMarker } from '@/components/map/LazyMap';
import { ImThereButton, LateTextButtons, TextButton } from '@/components/TextButton';
import { ManeuverIcon, NavigationView, readMuted } from '@/components/routes/NavigationView';
import { TransitLegList } from '@/components/routes/TransitLegs';
import { Badge, Button, ButtonLink, Card, Checkbox, EmptyState, Modal, Notice, Skeleton, Toggle } from '@/components/ui';
import { useJourney } from '@/context/JourneyContext';
import { useToast } from '@/context/ToastContext';
import { useAsync } from '@/hooks/useAsync';
import { config } from '@/lib/config';
import { cx, formatDistance, formatDuration, formatTime, minutesUntil } from '@/lib/format';
import { progressAlong } from '@/lib/geo';
import { journeyMessage, reachable } from '@/lib/sms';
import { PageContainer } from '@/layouts/AppLayout';
import { holdScreenAwake } from '@/lib/screenAwake';
import { speak } from '@/lib/speech';
import { backend, errorMessage } from '@/services';
import type { CheckinStatus } from '@/types';

const CHECKIN_LABEL: Record<CheckinStatus, { label: string; tone: 'teal' | 'navy' | 'amber' | 'grey' }> = {
  scheduled: { label: 'Scheduled', tone: 'navy' },
  reminded: { label: 'Reminder sent', tone: 'navy' },
  confirmed: { label: 'Confirmed', tone: 'teal' },
  missed: { label: 'Not yet confirmed', tone: 'amber' },
  cancelled: { label: 'Turned off', tone: 'grey' },
};

export default function ActiveJourney() {
  const { journey, checkin, loading, position, tracking, trackingError, setTracking, confirmArrival, extend, endJourney, setSharing, refresh } = useJourney();
  const toast = useToast();
  const contacts = useAsync(() => backend.listContacts(), []);
  const [endOpen, setEndOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareIds, setShareIds] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [directions, setDirections] = useState<'gps' | 'simulated' | null>(null);
  const [awake, setAwake] = useState(true);
  const trackingBefore = useRef(false);
  const releaseScreen = useRef<(() => void) | null>(null);
  useEffect(() => () => releaseScreen.current?.(), []);

  const progress = useMemo(() => (journey && position ? progressAlong(position, journey.route.coordinates) : null), [journey, position]);

  if (loading) {
    return <PageContainer><Skeleton className="h-80 rounded-2xl" /><Skeleton className="mt-4 h-40 rounded-2xl" /></PageContainer>;
  }

  if (!journey) {
    return (
      <PageContainer>
        <Card className="p-2">
          <EmptyState
            icon={<IconNavigation />}
            title="No active journey"
            description="When you start a journey, you'll see your route, arrival check-in and sharing status here."
            action={<ButtonLink to="/plan" variant="teal" icon={<IconRoute size={18} />}>Plan a Journey</ButtonLink>}
          />
        </Card>
      </PageContainer>
    );
  }

  const run = async (key: string, fn: () => Promise<void>, ok?: string) => {
    if (busy) return;
    setBusy(key);
    try {
      await fn();
      if (ok) toast.success(ok);
    } catch (e) {
      toast.error('Something went wrong', errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const shareUrl = journey.shareToken ? `${window.location.origin}/s/${journey.shareToken}` : null;
  const sharedNames = (contacts.data ?? []).filter((c) => journey.sharedContactIds.includes(c.id)).map((c) => c.name);
  const shareable = (contacts.data ?? []).filter((c) => reachable(c) && c.canReceiveJourneys);
  const withPhone = (contacts.data ?? []).filter((c) => c.phone);
  const textable = withPhone.filter((c) => journey.sharedContactIds.includes(c.id));
  const etaMins = minutesUntil(journey.expectedArrival);
  const totalM = journey.route.distanceM;
  const pctDone = progress ? Math.min(1, progress.along / Math.max(1, totalM)) : null;
  const checkinActive = checkin && ['scheduled', 'reminded', 'missed'].includes(checkin.status);

  const markers: MapMarker[] = [
    { id: 'o', lat: journey.origin.lat, lng: journey.origin.lng, kind: 'origin', label: `Start: ${journey.origin.label}` },
    { id: 'd', lat: journey.destination.lat, lng: journey.destination.lng, kind: 'destination', label: `Destination: ${journey.destination.label}` },
    ...(position ? [{ id: 'me', lat: position.lat, lng: position.lng, kind: 'user' as const, label: 'Your current position' }] : []),
  ];

  const steps = journey.route.steps ?? [];
  const isSampleRoute = journey.route.provider === 'Sample data';

  // Speaking and holding the screen from the tap itself is what lets phones do both later.
  const startDirections = (kind: 'gps' | 'simulated') => {
    if (kind === 'gps') {
      trackingBefore.current = tracking;
      setTracking(true);
    }
    if (!readMuted()) speak('Starting directions.');
    releaseScreen.current = holdScreenAwake(setAwake);
    setDirections(kind);
  };

  const exitDirections = () => {
    if (directions === 'gps' && !trackingBefore.current && !journey.shareLiveLocation) setTracking(false);
    releaseScreen.current?.();
    releaseScreen.current = null;
    setDirections(null);
  };

  const startSharing = () => run('share', async () => {
    await backend.updateJourneySharing(journey.id, { enabled: true, contactIds: shareIds });
    if (!config.emailInvites) {
      await refresh();
      setShareOpen(false);
      toast.success('Sharing started', 'Text your private link to let them know.');
      return;
    }
    const r = await backend.notifyJourneyShare(journey.id, shareIds);
    await refresh();
    setShareOpen(false);
    if (r.simulated) toast.info('Sharing started (no messages sent)', r.message);
    else toast.success('Sharing started', `${r.sent} contact${r.sent === 1 ? '' : 's'} received a private link.`);
  });

  return (
    <div className="lg:grid lg:h-[calc(100dvh-4rem-var(--banner-h,0px))] lg:grid-cols-[1fr_minmax(360px,440px)]">
      <div className="relative h-72 sm:h-96 lg:h-full">
        {!directions && <LazyMap className="absolute inset-0" routes={[{ id: 'route', coordinates: journey.route.coordinates, selected: true }]} markers={markers} fitKey={journey.id} ariaLabel="Map of your journey" />}
      </div>

      <div className="space-y-4 px-4 py-6 sm:px-6 lg:overflow-y-auto lg:border-l lg:border-navy/[0.06]">
        <div>
          <Badge tone="teal" icon={<span className="h-1.5 w-1.5 rounded-full bg-teal-600" />}>Journey in progress</Badge>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-navy">To {journey.destination.label.split(',')[0]}</h1>
          <p className="text-sm text-slate-600">{journey.route.name} · {formatDistance(totalM)} · started {formatTime(journey.startedAt)}</p>
        </div>

        {steps.length < 2 && (
          <Notice tone="info" title="No directions for this journey">
            It started before directions were available. End this journey and start a new one to get spoken, turn-by-turn directions.
          </Notice>
        )}

        {steps.length > 1 && (
          <Card className="p-4">
            <h2 className="flex items-center gap-2 font-bold text-navy"><IconNavigation size={18} /> Directions</h2>
            <p className="mt-1 text-sm text-slate-600">Spoken and on-screen directions. Keep SafeRoute open with your screen on, because they stop if you lock your phone or switch apps.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {!isSampleRoute && <Button variant="teal" icon={<IconNavigation size={18} />} onClick={() => startDirections('gps')}>Start directions</Button>}
              {config.isDemo && <Button variant={isSampleRoute ? 'teal' : 'secondary'} icon={<IconNavigation size={18} />} onClick={() => startDirections('simulated')}>Watch a simulated trip</Button>}
            </div>
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer font-semibold text-teal-700">See all {steps.length} steps</summary>
              <ol className="mt-2 space-y-2">
                {steps.map((s, i) => <li key={i} className="flex items-start gap-2 text-slate-700"><span className="mt-0.5 shrink-0 text-slate-500"><ManeuverIcon maneuver={s.maneuver} size={18} /></span>{s.instruction}</li>)}
              </ol>
            </details>
          </Card>
        )}

        {journey.route.legs && <Card className="p-4"><TransitLegList legs={journey.route.legs} /></Card>}

        <Card className="p-4">
          <dl className="grid grid-cols-2 gap-4">
            <div>
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Expected arrival</dt>
              <dd className="text-xl font-bold text-navy">{formatTime(journey.expectedArrival)}</dd>
              <dd className="text-[13px] text-slate-500">{etaMins > 0 ? `in ${formatDuration(etaMins * 60)}` : etaMins === 0 ? 'now' : `${formatDuration(-etaMins * 60)} ago`}</dd>
            </div>
            <div>
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Distance remaining</dt>
              <dd className="text-xl font-bold text-navy">{progress ? formatDistance(progress.remaining) : '—'}</dd>
              <dd className="text-[13px] text-slate-500">{progress ? 'along your route' : 'Turn on progress to see this'}</dd>
            </div>
          </dl>
          {pctDone !== null && (
            <div className="mt-4">
              <div className="h-2 overflow-hidden rounded-full bg-mist" role="progressbar" aria-valuenow={Math.round(pctDone * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Journey progress">
                <div className="h-full rounded-full bg-teal-500 transition-all duration-500" style={{ width: `${pctDone * 100}%` }} />
              </div>
              {progress && progress.offRoute > 75 && <p className="mt-2 text-[13px] text-slate-600">You appear to be about {formatDistance(progress.offRoute)} from the planned route.</p>}
            </div>
          )}
          <dl className="mt-4 space-y-2 border-t border-mist pt-3 text-sm">
            <div className="flex gap-2"><dt className="sr-only">From</dt><span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full border-2 border-navy" aria-hidden="true" /><dd className="text-slate-700">{journey.origin.label}</dd></div>
            <div className="flex gap-2"><dt className="sr-only">To</dt><IconPin size={16} className="mt-0.5 shrink-0 text-navy" /><dd className="text-slate-700">{journey.destination.label}</dd></div>
          </dl>
          <div className="mt-3 border-t border-mist">
            <Toggle
              checked={tracking}
              onChange={(v) => {
                if (!v && journey.shareLiveLocation) {
                  toast.info('Live location is on', 'Turn off live location sharing first.');
                  return;
                }
                setTracking(v);
              }}
              label="Show my progress"
              description="Uses your device location on this screen only. It isn't shared unless live location sharing is on."
            />
            {trackingError && <Notice tone="info">{trackingError}</Notice>}
          </div>
        </Card>

        {/* SafeArrival */}
        <Card className="p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-bold text-navy"><IconClock size={18} /> SafeArrival</h2>
            {checkin ? <Badge tone={CHECKIN_LABEL[checkin.status].tone}>{CHECKIN_LABEL[checkin.status].label}</Badge> : <Badge tone="grey">Off</Badge>}
          </div>
          {checkin && checkinActive ? (
            <>
              <p className="mt-2 text-sm text-slate-600">
                Check in by {formatTime(checkin.expectedArrival)}.{' '}
                {checkin.notifyContacts && checkin.contactIds.length
                  ? (config.emailInvites
                    ? `If you don't respond within ${checkin.graceMinutes} minutes after that, SafeRoute will try to email ${checkin.contactIds.length} selected contact${checkin.contactIds.length === 1 ? '' : 's'}.`
                    : "If you're running late, you can text your chosen contacts from here. SafeRoute doesn't message them for you.")
                  : 'No one will be contacted if you miss it.'}
              </p>
              {checkin.status === 'missed' && (
                <Notice tone="warning" className="mt-3" title="You haven't confirmed your arrival">
                  {checkin.notificationStatus === 'contacts_notified' ? 'Your selected contacts were emailed. Confirm now and they will be told you arrived; consider messaging them directly too.' : checkin.notificationStatus === 'contacts_notify_failed' ? 'We tried to email your contacts but delivery failed. Consider messaging them directly.' : 'Confirm your arrival or extend your time.'}
                </Notice>
              )}
              {etaMins <= 0 && <div className="mt-3"><LateTextButtons journey={journey} checkin={checkin} /></div>}
              <div className="mt-3 flex flex-wrap gap-2">
                {[10, 15, 30].map((m) => <Button key={m} size="sm" variant="subtle" onClick={() => extend(m)}>+{m} min</Button>)}
                <Button size="sm" variant="ghost" loading={busy === 'cancel-checkin'} onClick={() => run('cancel-checkin', async () => { await backend.updateCheckin(checkin.id, { status: 'cancelled' }); await refresh(); }, 'Check-in turned off')}>Turn off check-in</Button>
              </div>
            </>
          ) : (
            <p className="mt-2 text-sm text-slate-500">{checkin?.status === 'cancelled' ? 'You turned off the check-in for this journey.' : 'No arrival check-in for this journey.'}</p>
          )}
        </Card>

        {/* SafeCircle sharing */}
        <Card className="p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-bold text-navy"><IconUsers size={18} /> SafeCircle sharing</h2>
            <Badge tone={journey.shareEnabled ? 'teal' : 'grey'}>{journey.shareEnabled ? 'Sharing' : 'Not shared'}</Badge>
          </div>
          {journey.shareEnabled ? (
            <>
              <p className="mt-2 text-sm text-slate-600">
                {sharedNames.length ? <>Shared with {sharedNames.join(', ')}.</> : 'Shared via private link.'} {journey.shareLiveLocation ? 'Your approximate live location is included.' : 'Only your planned route and arrival time are visible.'}
              </p>
              <div className="mt-1 border-t border-mist">
                <Toggle
                  checked={journey.shareLiveLocation}
                  onChange={(v) => run('live', () => setSharing({ liveLocation: v }), v ? 'Live location sharing on' : 'Live location sharing off')}
                  label="Share live location"
                  description={journey.shareLiveLocation ? (position ? `Last updated ${formatTime(new Date())}. Updates while this app is open.` : 'Waiting for your device location...') : 'Off. Contacts see your route and expected arrival only.'}
                />
              </div>
              {shareUrl && textable.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {textable.map((c) => (
                    <TextButton key={c.id} phone={c.phone!} name={c.name} body={journeyMessage({ destination: journey.destination.label.split(',')[0], arrival: formatTime(journey.expectedArrival), shareUrl })} />
                  ))}
                </div>
              )}
              <div className="mt-2 flex flex-wrap gap-2">
                {shareUrl && (
                  <Button size="sm" variant="secondary" icon={<IconCopy size={16} />} onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(shareUrl);
                      toast.success('Link copied', 'Only send it to people you trust.');
                    } catch {
                      toast.info('Copy this link', shareUrl);
                    }
                  }}>Copy link</Button>
                )}
                <Button size="sm" variant="ghost" icon={<IconEyeOff size={16} />} loading={busy === 'stop'} onClick={() => run('stop', () => setSharing({ enabled: false }), 'Sharing stopped. The link no longer works.')}>Stop sharing</Button>
              </div>
              {config.isDemo && shareUrl && <p className="mt-2 text-[12px] text-slate-500">Demo Mode: the link works only in this browser. <Link to={`/s/${journey.shareToken}`} target="_blank" className="font-semibold text-teal-700 underline">Preview what contacts see</Link></p>}
            </>
          ) : (
            <>
              <p className="mt-2 text-sm text-slate-600">No one can see this journey.</p>
              <Button size="sm" variant="secondary" className="mt-3" icon={<IconShare size={16} />} onClick={() => { setShareIds([]); setShareOpen(true); }}>Share this journey</Button>
            </>
          )}
        </Card>

        {withPhone.length > 0 && (
          <Card className="p-4">
            <h2 className="flex items-center gap-2 font-bold text-navy"><IconCheckCircle size={18} /> Made it?</h2>
            <p className="mt-1 text-sm text-slate-600">Text anyone in your SafeCircle. This doesn't end your journey, so tap “I've arrived” when you're done.</p>
            <ul className="mt-3 space-y-2">
              {withPhone.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3">
                  <span className="min-w-0 truncate text-sm font-medium text-navy">{c.name}</span>
                  <ImThereButton phone={c.phone!} name={c.name} destination={journey.destination.label.split(',')[0]} />
                </li>
              ))}
            </ul>
          </Card>
        )}

        <div className="grid gap-2 sm:grid-cols-2">
          <Button variant="teal" size="lg" icon={<IconCheckCircle size={20} />} onClick={confirmArrival}>I've arrived</Button>
          <Button variant="secondary" size="lg" icon={<IconStop size={18} />} onClick={() => setEndOpen(true)}>End journey</Button>
        </div>
        <Link to="/sos" className={cx('flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-coral-100 bg-coral-50 font-semibold text-coral-700 transition hover:bg-coral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral-500')}>
          <IconSos size={20} /> Need help? Open SafeSOS
        </Link>
        <p className="flex items-start gap-2 text-[12px] text-slate-500"><IconCrosshair size={14} className="mt-0.5 shrink-0" /> Directions can be wrong, so always follow road signs and your own judgement. Location updates only happen while this app is open.</p>
      </div>

      {directions && (
        <NavigationView
          journey={journey}
          position={position}
          tracking={tracking}
          trackingError={trackingError}
          simulated={directions === 'simulated'}
          awake={awake}
          onRetryLocation={() => setTracking(true)}
          contacts={contacts.data ?? []}
          onArrived={confirmArrival}
          onExit={exitDirections}
        />
      )}

      <Modal open={endOpen} onClose={() => setEndOpen(false)} title="End this journey?" description="Sharing will stop and any arrival check-in will be cancelled."
        footer={
          <>
            <Button variant="secondary" onClick={() => setEndOpen(false)}>Keep going</Button>
            <Button variant="ghost" loading={busy === 'cancel'} onClick={() => run('cancel', async () => { await endJourney('cancelled'); setEndOpen(false); }, 'Journey cancelled')}>Cancel journey</Button>
            <Button variant="teal" onClick={() => { setEndOpen(false); confirmArrival(); }}>I've arrived</Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">Choose “I've arrived” if you reached your destination, or “Cancel journey” if your plans changed.</p>
      </Modal>

      <Modal open={shareOpen} onClose={() => setShareOpen(false)} title="Share this journey" description="Selected contacts receive a private link to your route and expected arrival."
        footer={
          <>
            <Button variant="secondary" onClick={() => setShareOpen(false)}>Cancel</Button>
            <Button variant="teal" disabled={shareIds.length === 0} loading={busy === 'share'} onClick={startSharing}>Share</Button>
          </>
        }
      >
        {shareable.length === 0 ? (
          <p className="text-sm text-slate-600">No contacts can receive journeys yet. <Link to="/circle" className="font-semibold text-teal-700 underline">Manage your SafeCircle</Link>.</p>
        ) : (
          <div className="space-y-1">
            {shareable.map((c) => (
              <Checkbox key={c.id} checked={shareIds.includes(c.id)} onChange={(v) => setShareIds((ids) => (v ? [...ids, c.id] : ids.filter((x) => x !== c.id)))} label={c.name} description={c.relationship ?? undefined} />
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}

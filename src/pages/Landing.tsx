import { useEffect, useState, type ComponentType } from 'react';
import { Link } from 'react-router-dom';
import { HeroVisual } from '@/components/HeroVisual';
import {
  IconAccessibility, IconArrowRight, IconChevronDown, IconClock, IconDatabase, IconFlag, IconHeart, IconLock, IconMoon, IconPin,
  IconPlus, IconRoute, IconShare, IconShieldCheck, IconSos, IconStreetlight, IconUsers, type IconProps,
} from '@/components/icons';
import { IosInstallHelp } from '@/components/InstallPrompt';
import { Button, ButtonLink, Card } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useInstall } from '@/lib/pwa';

const FEATURES: { icon: ComponentType<IconProps>; title: string; body: string }[] = [
  { icon: IconRoute, title: 'Personalized Routes', body: 'Compare walking, transit, bike and car routes by time, mapped street lighting, stairs, crossings and community reports, ranked by the priorities you choose.' },
  { icon: IconUsers, title: 'SafeCircle', body: 'Keep a short list of people you trust. Share a specific journey with them only when you choose to, and stop sharing at any time.' },
  { icon: IconClock, title: 'SafeArrival', body: 'Set an expected arrival time. SafeRoute reminds you to check in and, only if you opted in, lets your chosen contacts know if you haven’t.' },
  { icon: IconFlag, title: 'Community Reports', body: 'Report broken streetlights, damaged sidewalks, missing curb ramps and construction so neighbours can plan around them.' },
  { icon: IconSos, title: 'SafeSOS', body: 'One tap opens your phone’s dialer with your local emergency number, or sends your location to people in your SafeCircle. SafeRoute never calls anyone for you.' },
];

const SOURCES: { icon: ComponentType<IconProps>; label: string; body: string }[] = [
  { icon: IconStreetlight, label: 'Street lighting', body: 'Official light-pole records where cities publish them, OpenStreetMap elsewhere.' },
  { icon: IconShieldCheck, label: 'Reported crime', body: 'Recent police open data, shown as context where it is published.' },
  { icon: IconMoon, label: 'Night-time brightness', body: 'NASA Black Marble satellite imagery, for context only.' },
  { icon: IconAccessibility, label: 'Stairs, crossings, sidewalks', body: 'OpenStreetMap, mapped by volunteers.' },
  { icon: IconFlag, label: 'Hazards', body: 'Active reports from people walking the same streets.' },
];

const COVERAGE: { place: string; lights: boolean; crime: boolean }[] = [
  { place: 'Toronto', lights: true, crime: true },
  { place: 'Brampton', lights: true, crime: false },
  { place: 'Burlington', lights: true, crime: false },
  { place: 'Whitby', lights: true, crime: false },
  { place: 'Ottawa', lights: false, crime: true },
  { place: 'Montréal', lights: false, crime: true },
  { place: 'England, Wales and Northern Ireland', lights: false, crime: true },
];

const FAQ: { q: string; a: string }[] = [
  { q: 'Is SafeRoute free?', a: 'Yes. You can create an account for free, or try the demo without one.' },
  { q: 'Does SafeRoute track my location?', a: 'No. SafeRoute does not track you in the background. Your location is used to plan and guide your journey, and it is shared only if you turn on live sharing for a specific journey, only with the people you pick. Sharing stops when the journey ends.' },
  { q: 'Can SafeRoute tell me a route is safe?', a: 'No app can promise that. SafeRoute compares routes using the information that exists, such as lighting, stairs, crossings, reported crime and community reports, tells you where each piece comes from, and says “No data” instead of guessing.' },
  { q: 'What happens if I miss an arrival check-in?', a: 'SafeRoute reminds you first. Only if you chose to, it then lets the contacts you selected know that you have not confirmed arrival yet, with calm wording. It never contacts emergency services.' },
  { q: 'Do I need to install anything?', a: 'No. SafeRoute works in your phone’s browser. You can add it to your home screen so it opens full-screen like any other app.' },
  { q: 'Does it work outside these cities?', a: 'Yes. Routes, transit, OpenStreetMap street details, night-time brightness and community reports work anywhere. Official streetlight and crime data is only available where it is published.' },
];

const STEPS = [
  { n: '1', title: 'Plan your journey', body: 'Enter where you are going and pick the priorities that matter to you, such as well-lit streets or avoiding stairs.' },
  { n: '2', title: 'Stay connected', body: 'Choose whether to share this journey with people in your SafeCircle, and whether to set an arrival check-in.' },
  { n: '3', title: 'Arrive with peace of mind', body: 'Confirm when you arrive. Sharing ends automatically, and you decide whether the journey is saved to your history.' },
];

const PRINCIPLES = [
  { icon: IconDatabase, title: 'Clear about where information comes from', body: 'Routes come from open routing services. Lighting, stairs and crossings come from OpenStreetMap. Hazards come from community reports. When data is missing, we say so instead of guessing.' },
  { icon: IconLock, title: 'Your location is yours', body: 'SafeRoute never shares your location automatically. Sharing happens one journey at a time, only with the people you pick, and stops when the journey ends.' },
  { icon: IconHeart, title: 'Better streets for everyone', body: 'Every report about a broken light or a missing curb ramp helps other people plan, and gives local services a clearer picture.' },
];

export default function Landing() {
  const { user } = useAuth();
  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 pb-16 pt-10 sm:px-6 md:pt-16 lg:grid-cols-[1.05fr_1fr] lg:pb-24 lg:pt-20">
          <div className="animate-fade-up">
            <p className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 text-[13px] font-semibold text-teal-700 ring-1 ring-teal-100">
              <IconShieldCheck size={16} /> Know your route. Stay connected. Feel prepared.
            </p>
            <h1 className="mt-5 text-[34px] font-extrabold leading-[1.1] tracking-tight text-navy sm:text-5xl lg:text-[56px]">
              Every journey deserves a little more peace of mind.
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-slate-600">
              Discover routes that match your preferences, stay connected with people you trust, and help make your community easier to navigate.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <ButtonLink to={user ? '/dashboard' : '/signup'} size="lg" variant="teal" icon={<IconArrowRight size={18} />} className="flex-row-reverse">
                {user ? 'Open dashboard' : 'Get Started'}
              </ButtonLink>
              <ButtonLink to="/demo" size="lg" variant="secondary">Try the demo</ButtonLink>
            </div>
            <p className="mt-5 text-[13px] text-slate-500">Free to use. SafeRoute is not an emergency service and cannot guarantee safety.</p>
          </div>
          <HeroVisual />
        </div>
      </section>

      {/* Features */}
      <section id="features" className="scroll-mt-20 bg-white py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="max-w-2xl">
            <p className="text-sm font-bold uppercase tracking-wider text-teal-700">Features</p>
            <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-navy sm:text-4xl">More than a map</h2>
            <p className="mt-3 text-lg text-slate-600">Five tools that work together, so you can make informed choices and stay in touch on the way.</p>
          </div>
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-6">
            {FEATURES.map((f, i) => (
              <Card key={f.title} interactive className={`p-6 ${i < 3 ? 'lg:col-span-2' : 'lg:col-span-3'} ${i === FEATURES.length - 1 ? 'sm:col-span-2' : ''}`}>
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-100 text-navy"><f.icon size={24} /></span>
                <h3 className="mt-5 text-lg font-bold text-navy">{f.title}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-slate-600">{f.body}</p>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* What's behind each route */}
      <section aria-labelledby="sources-title" className="border-y border-navy/[0.06] bg-sky-50/60 py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <h2 id="sources-title" className="text-xl font-extrabold tracking-tight text-navy sm:text-2xl">What’s behind each route</h2>
          <p className="mt-2 max-w-2xl text-[15px] text-slate-600">Every factor names its source. When there is no data, SafeRoute says <strong className="font-semibold text-navy">No data</strong> instead of guessing.</p>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {SOURCES.map((x) => (
              <li key={x.label} className="flex gap-3 lg:flex-col">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-teal-700 ring-1 ring-navy/[0.06]"><x.icon size={20} /></span>
                <div>
                  <h3 className="font-bold text-navy">{x.label}</h3>
                  <p className="mt-1 text-[14px] leading-relaxed text-slate-600">{x.body}</p>
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-6 text-[14px]"><Link to="/about" className="font-semibold text-teal-700 underline-offset-2 hover:underline">See every data source</Link></p>
        </div>
      </section>

      {/* How it works */}
      <section className="py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="max-w-2xl">
            <p className="text-sm font-bold uppercase tracking-wider text-teal-700">How it works</p>
            <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-navy sm:text-4xl">Three simple steps</h2>
          </div>
          <ol className="mt-12 grid gap-6 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.n} className="relative">
                <div className="flex items-center gap-4">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-navy text-lg font-bold text-white">{s.n}</span>
                  {i < STEPS.length - 1 && <span className="hidden h-px flex-1 bg-gradient-to-r from-navy/30 to-transparent md:block" aria-hidden="true" />}
                </div>
                <h3 className="mt-5 text-lg font-bold text-navy">{s.title}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-slate-600">{s.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Coverage */}
      <section id="coverage" aria-labelledby="coverage-title" className="scroll-mt-20 bg-white py-20">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 lg:grid-cols-[1fr_1.2fr]">
          <div>
            <p className="text-sm font-bold uppercase tracking-wider text-teal-700">Coverage</p>
            <h2 id="coverage-title" className="mt-2 text-3xl font-extrabold tracking-tight text-navy sm:text-4xl">Where it works best</h2>
            <p className="mt-3 text-lg text-slate-600">
              Routes, transit, OpenStreetMap street details, night-time brightness and community reports work anywhere. Official streetlight records and police crime data are added where cities and police publish them. Elsewhere, lighting comes from OpenStreetMap (OSM).
            </p>
            <p className="mt-4 flex items-start gap-2 text-[15px] text-slate-600"><IconPin size={18} className="mt-0.5 shrink-0 text-teal-700" /> <span>Want your city added? If it publishes open data, <Link to="/contact" className="font-semibold text-teal-700 underline-offset-2 hover:underline">let us know</Link>.</span></p>
          </div>
          <div className="overflow-x-auto rounded-2xl border border-navy/[0.08]">
            <table className="w-full text-left text-[14px] sm:text-[15px]">
              <caption className="sr-only">Places with official streetlight records and police crime data. OSM only means lighting comes from OpenStreetMap.</caption>
              <thead className="bg-warm text-[13px] font-semibold uppercase tracking-wide text-slate-500">
                <tr><th scope="col" className="px-3 py-3 sm:px-4">Place</th><th scope="col" className="px-3 py-3 sm:px-4">Street&shy;lights</th><th scope="col" className="px-3 py-3 sm:px-4">Crime data</th></tr>
              </thead>
              <tbody className="divide-y divide-navy/[0.06]">
                {COVERAGE.map((c) => (
                  <tr key={c.place}>
                    <th scope="row" className="px-3 py-3 font-semibold text-navy sm:px-4">{c.place}</th>
                    <td className="px-3 py-3 sm:px-4"><Mark on={c.lights} off="OSM only" /></td>
                    <td className="px-3 py-3 sm:px-4"><Mark on={c.crime} off="No" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="bg-navy py-20 text-white">
        <div className="mx-auto grid max-w-7xl gap-12 px-4 sm:px-6 lg:grid-cols-[1fr_1.3fr]">
          <div>
            <p className="text-sm font-bold uppercase tracking-wider text-teal-200">Why SafeRoute</p>
            <h2 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">Informed decisions, not promises</h2>
            <p className="mt-4 text-lg leading-relaxed text-sky-100">
              No app can promise that a route is safe. What SafeRoute can do is bring together the information that is available, be honest about its limits, and make it easy to keep the people you trust in the loop.
            </p>
          </div>
          <ul className="grid gap-4">
            {PRINCIPLES.map((p) => (
              <li key={p.title} className="flex gap-4 rounded-2xl bg-white/[0.06] p-5 ring-1 ring-white/10">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-500/20 text-teal-200"><p.icon size={22} /></span>
                <div>
                  <h3 className="font-bold">{p.title}</h3>
                  <p className="mt-1 text-[15px] leading-relaxed text-sky-100/90">{p.body}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" aria-labelledby="faq-title" className="scroll-mt-20 py-20">
        <div className="mx-auto max-w-3xl px-4 sm:px-6">
          <p className="text-sm font-bold uppercase tracking-wider text-teal-700">FAQ</p>
          <h2 id="faq-title" className="mt-2 text-3xl font-extrabold tracking-tight text-navy sm:text-4xl">Common questions</h2>
          <div className="mt-8 divide-y divide-navy/[0.08] rounded-2xl border border-navy/[0.08] bg-white">
            {FAQ.map((f) => (
              <details key={f.q} className="group px-5 py-1">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-semibold text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 [&::-webkit-details-marker]:hidden">
                  {f.q}
                  <IconChevronDown size={18} className="shrink-0 text-slate-400 transition group-open:rotate-180" />
                </summary>
                <p className="pb-5 text-[15px] leading-relaxed text-slate-600">{f.a}</p>
              </details>
            ))}
          </div>
          <p className="mt-5 text-[15px] text-slate-600">More answers in <Link to="/help" className="font-semibold text-teal-700 underline-offset-2 hover:underline">Help and Support</Link>.</p>
        </div>
      </section>

      <InstallSection />

      {/* CTA */}
      <section className="py-20">
        <div className="mx-auto max-w-4xl px-4 text-center sm:px-6">
          <h2 className="text-3xl font-extrabold tracking-tight text-navy sm:text-4xl">Plan your next trip with SafeRoute</h2>
          <p className="mx-auto mt-3 max-w-xl text-lg text-slate-600">Create a free account in under a minute. You choose what to share, and with whom.</p>
          <div className="mt-8 flex justify-center">
            <ButtonLink to={user ? '/plan' : '/signup'} size="lg" variant="teal">{user ? 'Plan a Journey' : 'Get Started'}</ButtonLink>
          </div>
        </div>
      </section>
    </>
  );
}

function Mark({ on, off }: { on: boolean; off: string }) {
  return on ? (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap font-semibold text-teal-700"><span aria-hidden="true">✓</span> Yes</span>
  ) : (
    <span className="text-slate-500">{off}</span>
  );
}

/** "Add to home screen" pitch. The install button needs the browser, so it appears after the page loads. */
function InstallSection() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return (
    <section id="install" aria-labelledby="install-title" className="scroll-mt-20 bg-white py-16">
      <div className="mx-auto flex max-w-5xl flex-col items-start gap-8 px-4 sm:px-6 md:flex-row md:items-center">
        <div className="flex-1">
          <h2 id="install-title" className="text-2xl font-extrabold tracking-tight text-navy sm:text-3xl">Keep SafeRoute on your home screen</h2>
          <p className="mt-3 text-[16px] leading-relaxed text-slate-600">
            No app store needed. Add SafeRoute to your home screen and it opens full-screen, ready when you are about to head out.
          </p>
          <ul className="mt-4 space-y-2 text-[15px] text-slate-600">
            <li className="flex gap-2"><IconShare size={18} className="mt-0.5 shrink-0 text-teal-700" /> <span><strong className="text-navy">iPhone:</strong> in Safari, tap Share, then <em>Add to Home Screen</em>.</span></li>
            <li className="flex gap-2"><IconPlus size={18} className="mt-0.5 shrink-0 text-teal-700" /> <span><strong className="text-navy">Android and desktop:</strong> use the Install button, or <em>Install app</em> in your browser menu.</span></li>
          </ul>
        </div>
        {mounted && <InstallButton />}
      </div>
    </section>
  );
}

function InstallButton() {
  const { state, install } = useInstall();
  const [iosHelp, setIosHelp] = useState(false);
  if (state === 'installed') return <p className="font-semibold text-teal-700">SafeRoute is installed on this device.</p>;
  if (state === 'unsupported') return null;
  return (
    <>
      <Button size="lg" variant="teal" onClick={() => (state === 'ios' ? setIosHelp(true) : install())}>Install SafeRoute</Button>
      <IosInstallHelp open={iosHelp} onClose={() => setIosHelp(false)} />
    </>
  );
}

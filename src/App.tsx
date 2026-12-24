import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { DEMO_URL, LIVE_URL, repo } from './data/repo';
import { DataProvider, useRoute } from './state';
import { Portfolio } from './pages/Portfolio';
import { AssetPage } from './pages/AssetPage';
import { NewAsset } from './pages/NewAsset';
import { Sources } from './pages/Sources';

function Mark() {
  // A single heartbeat over a contour line: the product mark.
  return (
    <svg className="mark" viewBox="0 0 40 20" aria-hidden="true">
      <path d="M1 13 H12 L15 13 L17 4 L20 17 L23 9 L25 13 H39" />
    </svg>
  );
}

/** Link to the same page on the other deployment. Asset ids differ between demo and live, so asset pages land on the portfolio. */
function otherHref(base: string) {
  const h = window.location.hash;
  const keep = h === '#new' || h === '#sources' ? h : '';
  return base.replace(/\/$/, '') + '/' + keep;
}

/** Live / Demo switch. Shown when the other deployment's address is configured. */
function ModeSwitch() {
  const isDemo = repo.mode === 'demo';
  const other = isDemo ? LIVE_URL : DEMO_URL;
  if (!other) return null;
  return (
    <div className="mode-switch" role="group" aria-label="Data shown">
      {isDemo ? <a href={otherHref(LIVE_URL)}>Live</a> : <span aria-current="true">Live</span>}
      {isDemo ? <span aria-current="true">Demo</span> : <a href={otherHref(DEMO_URL)}>Demo</a>}
    </div>
  );
}

function Shell({ email }: { email?: string }) {
  const route = useRoute();
  const page = route[0] ?? '';
  const nav = [{ href: '#portfolio', label: 'Portfolio', on: page === '' || page === 'asset' }, { href: '#new', label: 'Add asset', on: page === 'new' }, { href: '#sources', label: 'Sources', on: page === 'sources' }];
  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <header className="top">
        <a className="brand" href="#portfolio"><Mark /><span>Social License EKG</span></a>
        <nav aria-label="Main">
          {nav.map((n) => <a key={n.href} href={n.href} aria-current={n.on ? 'page' : undefined}>{n.label}</a>)}
        </nav>
        <div className="top-right">
          <ModeSwitch />
          {email && <button className="link signout" onClick={() => repo.client!.auth.signOut()} title={`Signed in as ${email}`}>Sign out</button>}
        </div>
      </header>
      {repo.mode === 'demo' && (
        <p className="demo-bar">
          Demo data. All five assets, companies, outlets and events are fictional.
          {LIVE_URL && <> <a href={otherHref(LIVE_URL)}>Go to the live app</a></>}
        </p>
      )}
      <main id="main">
        {page === 'asset' && route[1] ? <AssetPage id={route[1]} /> : page === 'new' ? <NewAsset /> : page === 'sources' ? <Sources /> : <Portfolio />}
      </main>
    </>
  );
}

function SignIn() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <main className="signin">
      <div className="brand"><Mark /><span>Social License EKG</span></div>
      {sent ? <p>Check {email} for a sign-in link. It opens this page signed in.</p> : (
        <form onSubmit={async (e) => {
          e.preventDefault();
          const { error } = await repo.client!.auth.signInWithOtp({ email, options: { emailRedirectTo: window.location.origin } });
          if (error) setErr(error.message); else setSent(true);
        }}>
          <label>Work email<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          {err && <p className="error" role="alert">{err}</p>}
          <button className="btn" type="submit">Email me a sign-in link</button>
        </form>
      )}
      {DEMO_URL && <p className="signin-demo">No account? <a href={DEMO_URL}>Look around the demo</a>, which uses fictional data.</p>}
    </main>
  );
}

function NoAccess({ email }: { email: string }) {
  return (
    <main className="signin">
      <div className="brand"><Mark /><span>Social License EKG</span></div>
      <p>You're signed in as <strong>{email}</strong>, but this address isn't on the access list yet. Ask an administrator to add it.</p>
      <p><button className="btn-quiet" onClick={() => repo.client!.auth.signOut()}>Sign out</button></p>
      {DEMO_URL && <p className="signin-demo">Meanwhile, <a href={DEMO_URL}>look around the demo</a>.</p>}
    </main>
  );
}

export function App() {
  const [session, setSession] = useState<Session | null | undefined>(repo.mode === 'demo' ? null : undefined);
  const [member, setMember] = useState<boolean | undefined>(undefined);

  useEffect(() => {
    if (repo.mode === 'demo') return;
    repo.client!.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = repo.client!.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  // Check the allow-list once signed in (a user can read only their own row).
  useEffect(() => {
    if (repo.mode === 'demo' || !session) { setMember(undefined); return; }
    const email = (session.user.email ?? '').toLowerCase();
    repo.client!.from('app_users').select('email').eq('email', email).eq('active', true).maybeSingle()
      .then(({ data, error }) => setMember(!error && !!data));
  }, [session]);

  if (repo.mode === 'live') {
    if (session === undefined) return null;
    if (!session) return <SignIn />;
    if (member === undefined) return null;
    if (!member) return <NoAccess email={session.user.email ?? ''} />;
  }
  return <DataProvider><Shell email={session?.user.email ?? undefined} /></DataProvider>;
}

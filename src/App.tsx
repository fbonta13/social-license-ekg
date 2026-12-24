import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { repo } from './data/repo';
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

function Shell() {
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
      </header>
      {repo.mode === 'demo' && <p className="demo-bar">Demo data. All five assets, companies, outlets and events are fictional.</p>}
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
      {sent ? <p>Check {email} for a sign-in link.</p> : (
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
    </main>
  );
}

export function App() {
  const [session, setSession] = useState<Session | null | undefined>(repo.mode === 'demo' ? null : undefined);
  useEffect(() => {
    if (repo.mode === 'demo') return;
    repo.client!.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = repo.client!.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  if (repo.mode === 'live') {
    if (session === undefined) return null;
    if (!session) return <SignIn />;
  }
  return <DataProvider><Shell /></DataProvider>;
}

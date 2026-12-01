import React, { useEffect, useState } from 'react';
import { api, session } from './api.js';
import { Btn, Card, Err, Field } from './ui.jsx';
import Tenant from './Tenant.jsx';
import Landlord from './Landlord.jsx';
import Bank from './Bank.jsx';

function AuthPage({ onAuth }) {
  const [mode, setMode] = useState('login');
  const [f, setF] = useState({ name: '', email: '', password: '', phone: '', role: 'tenant' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = k => e => setF({ ...f, [k]: e.target.value });
  const submit = async e => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      const body = mode === 'login' ? { email: f.email, password: f.password } : { ...f, phone: f.phone || undefined };
      const d = await api(`/auth/${mode}`, { method: 'POST', body });
      session.set(d.token); onAuth(d.user);
    } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };
  return (
    <div className="mx-auto grid min-h-screen max-w-5xl items-center gap-10 px-5 py-10 md:grid-cols-2">
      <div>
        <h1 className="text-5xl font-bold leading-[1.05]">Move in without parking months of rent with your landlord.</h1>
        <p className="mt-5 max-w-md text-slate2">Tenants pay a small one-time fee. A partner bank backs the landlord with a security guarantee. Everyone is covered if something goes wrong.</p>
        <dl className="mt-8 grid max-w-md grid-cols-3 gap-4 text-sm">
          {[['Tenants', 'Keep your cash'], ['Landlords', 'Bank-backed cover'], ['Banks', 'Earn on every bond']].map(([a, b]) => (
            <div key={a} className="border-l-2 border-turmeric pl-3"><dt className="font-semibold">{a}</dt><dd className="text-slate2">{b}</dd></div>
          ))}
        </dl>
      </div>
      <Card title={mode === 'login' ? 'Sign in to RentGuard' : 'Create your account'}>
        <form onSubmit={submit} className="space-y-3">
          {mode === 'register' && <>
            <Field label="Full name"><input className="input" required value={f.name} onChange={set('name')} /></Field>
            <Field label="Mobile number" hint="10 digits, optional"><input className="input" value={f.phone} onChange={set('phone')} inputMode="numeric" /></Field>
            <Field label="I am a"><select className="input" value={f.role} onChange={set('role')}><option value="tenant">Tenant</option><option value="landlord">Landlord</option></select></Field>
          </>}
          <Field label="Email"><input className="input" type="email" required value={f.email} onChange={set('email')} /></Field>
          <Field label="Password" hint={mode === 'register' ? 'At least 8 characters' : undefined}><input className="input" type="password" required minLength={mode === 'register' ? 8 : 1} value={f.password} onChange={set('password')} /></Field>
          <Err msg={err} />
          <Btn busy={busy} className="w-full">{mode === 'login' ? 'Sign in' : 'Create account'}</Btn>
        </form>
        <button className="mt-4 text-sm text-bond underline" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setErr(''); }}>
          {mode === 'login' ? 'New here? Create an account' : 'Already registered? Sign in'}
        </button>
        <p className="mt-4 text-xs text-slate2">Bank partner accounts are created by the RentGuard team.</p>
      </Card>
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(!session.get());
  useEffect(() => {
    if (session.get()) api('/auth/me').then(d => setUser(d.user)).catch(() => session.clear()).finally(() => setReady(true));
  }, []);
  if (!ready) return null;
  if (!user) return <AuthPage onAuth={setUser} />;
  const View = { tenant: Tenant, landlord: Landlord, bank: Bank }[user.role];
  return (
    <>
      <header className="border-b border-line bg-ink text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3">
          <span className="font-display text-xl font-bold">RentGuard <span className="text-turmeric">India</span></span>
          <div className="flex items-center gap-4 text-sm">
            <span className="hidden sm:inline">{user.organization || user.name} · {user.role}</span>
            <button className="underline" onClick={() => { session.clear(); setUser(null); }}>Sign out</button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl space-y-6 px-5 py-8"><View user={user} /></main>
    </>
  );
}

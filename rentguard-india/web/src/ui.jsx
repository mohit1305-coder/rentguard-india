import React, { useState } from 'react';

export const inr = n => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n ?? 0);
export const date = d => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '–');

export const STATUS = {
  cash_deposit: ['Cash deposit', 'gray'], draft: ['Draft', 'gray'], pending_bank_review: ['Bank reviewing', 'amber'],
  awaiting_fee: ['Approved – pay fee', 'blue'], rejected: ['Not approved', 'red'], guarantee_issued: ['Awaiting landlord', 'blue'],
  active: ['Bond active', 'green'], declined: ['Landlord declined', 'red'], closed: ['Closed', 'gray'],
  filed: ['Filed', 'amber'], paid: ['Paid', 'green'], open: ['Open', 'amber'], in_progress: ['In progress', 'blue'],
  recovered: ['Recovered', 'green'], written_off: ['Written off', 'gray'], verified: ['Verified', 'green'], failed: ['Failed', 'red'],
  issued: ['Issued', 'blue'], exhausted: ['Fully used', 'gray'], released: ['Released', 'gray'], approved: ['Approved', 'green'],
  pending: ['Pending', 'amber'], clear: ['Clear', 'green'], flagged: ['Flagged', 'red'],
};
const TONES = { gray: 'bg-slate-200 text-slate-700', amber: 'bg-amber-100 text-amber-900', blue: 'bg-blue-100 text-blue-900', green: 'bg-emerald-100 text-emerald-900', red: 'bg-red-100 text-red-900' };
export const Badge = ({ s }) => { const [l, t] = STATUS[s] || [s, 'gray']; return <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${TONES[t]}`}>{l}</span>; };

export const Card = ({ title, action, children, className = '' }) => (
  <section className={`rounded-xl border border-line bg-white p-5 ${className}`}>
    {(title || action) && <div className="mb-4 flex items-center justify-between gap-3"><h2 className="text-lg font-bold">{title}</h2>{action}</div>}
    {children}
  </section>
);

export const Btn = ({ kind = 'primary', busy, className = '', ...p }) => {
  const k = { primary: 'bg-bond text-white hover:bg-bond-dark', ghost: 'border border-line bg-white hover:bg-paper', danger: 'bg-brick text-white hover:opacity-90' }[kind];
  return <button {...p} disabled={busy || p.disabled} className={`rounded-md px-4 py-2 text-sm font-semibold transition disabled:opacity-50 ${k} ${className}`} />;
};

export const Field = ({ label, children, hint }) => (
  <label className="block text-sm"><span className="mb-1 block font-medium">{label}</span>{children}{hint && <span className="mt-1 block text-xs text-slate2">{hint}</span>}</label>
);

export const Err = ({ msg }) => (msg ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-brick">{msg}</p> : null);
export const Empty = ({ children }) => <p className="rounded-md border border-dashed border-line p-6 text-center text-sm text-slate2">{children}</p>;

// Runs an async action, tracks busy/error, then reloads data
export function useRun(reload) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const run = async fn => {
    setBusy(true); setErr('');
    try { await fn(); await reload(); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return { run, busy, err, setErr };
}

const STEPS = ['Applied', 'Bank review', 'Pay fee', 'Bond issued', 'Active'];
const IDX = { draft: 0, pending_bank_review: 1, awaiting_fee: 2, guarantee_issued: 3, active: 4 };
export function Stepper({ status }) {
  if (!(status in IDX)) return null;
  const at = IDX[status];
  return (
    <ol className="flex items-center gap-1 text-xs" aria-label="Progress">
      {STEPS.map((s, i) => (
        <li key={s} className="flex flex-1 flex-col gap-1">
          <span className={`h-1.5 rounded-full ${i < at ? 'bg-mint' : i === at ? 'bg-bond' : 'bg-line'}`} />
          <span className={i === at ? 'font-semibold' : 'text-slate2'}>{s}</span>
        </li>
      ))}
    </ol>
  );
}

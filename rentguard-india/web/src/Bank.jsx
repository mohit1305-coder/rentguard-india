import React, { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import { Badge, Btn, Card, Empty, Err, Field, date, inr, useRun } from './ui.jsx';

const Stat = ({ label, value }) => <div className="rounded-xl border border-line bg-white p-4"><p className="text-sm text-slate2">{label}</p><p className="font-display text-2xl font-bold">{value}</p></div>;

function Review({ t, reload }) {
  const [reason, setReason] = useState('');
  const { run, busy, err } = useRun(reload);
  const decide = approve => run(() => api(`/bank/tenancies/${t.id}/decision`, { method: 'POST', body: { approve, reason } }));
  return (
    <div className="rounded-lg border border-line p-4 text-sm">
      <b>{t.tenant_name}</b> · {t.property_address}, {t.city} · rent {inr(t.monthly_rent)} · guarantee {inr(t.cash_deposit_amount)}
      <p className="mt-1">Credit score <b>{t.credit_score}</b> ({t.credit_band}) · background <Badge s={t.background_status} /></p>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <div className="min-w-[14rem] flex-1"><Field label="Decision note"><input className="input" value={reason} onChange={e => setReason(e.target.value)} /></Field></div>
        <Btn busy={busy} disabled={reason.length < 3} onClick={() => decide(true)}>Approve</Btn>
        <Btn busy={busy} disabled={reason.length < 3} kind="danger" onClick={() => decide(false)}>Reject</Btn>
      </div>
      <div className="mt-2"><Err msg={err} /></div>
    </div>
  );
}

function ClaimRow({ c, reload }) {
  const [amt, setAmt] = useState(c.amount_claimed);
  const [note, setNote] = useState('');
  const { run, busy, err } = useRun(reload);
  const decide = approve => run(() => api(`/claims/${c.id}/decision`, { method: 'POST', body: { approve, note, ...(approve ? { approvedAmount: +amt } : {}) } }));
  return (
    <div className="rounded-lg border border-line p-4 text-sm">
      <div className="flex justify-between"><b>{c.guarantee_number} · {c.property_address}</b><Badge s={c.status} /></div>
      <p className="mt-1">{c.claim_type.replace('_', ' ')} · claimed {inr(c.amount_claimed)} against tenant {c.tenant_name}</p>
      <p className="mt-1 text-slate2">{c.description}</p>
      {c.status === 'filed' ? (
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <div className="w-36"><Field label="Pay (₹)"><input className="input" type="number" value={amt} onChange={e => setAmt(e.target.value)} /></Field></div>
          <div className="min-w-[14rem] flex-1"><Field label="Decision note"><input className="input" value={note} onChange={e => setNote(e.target.value)} /></Field></div>
          <Btn busy={busy} disabled={note.length < 3} onClick={() => decide(true)}>Approve and pay landlord</Btn>
          <Btn busy={busy} disabled={note.length < 3} kind="danger" onClick={() => decide(false)}>Reject</Btn>
        </div>
      ) : <p className="mt-2">Paid {inr(c.amount_approved ?? 0)} · {c.bank_note}</p>}
      <div className="mt-2"><Err msg={err} /></div>
    </div>
  );
}

const EVENTS = [['notice_sent', 'Recovery notice sent'], ['payment_received', 'Payment received'], ['legal_action', 'Legal action started'], ['written_off', 'Write off']];
function Recovery({ r, reload }) {
  const [f, setF] = useState({ eventType: 'notice_sent', amount: '', note: '' });
  const { run, busy, err } = useRun(async () => { setF({ eventType: 'notice_sent', amount: '', note: '' }); await reload(); });
  const closed = ['recovered', 'written_off'].includes(r.status);
  return (
    <div className="rounded-lg border border-line p-4 text-sm">
      <div className="flex justify-between"><b>{r.tenant_name} · {r.property_address}</b><Badge s={r.status} /></div>
      <p className="mt-1">Liability {inr(r.liability_amount)} · recovered {inr(r.recovered_amount)} · outstanding {inr(r.liability_amount - r.recovered_amount)}</p>
      <ul className="mt-2 space-y-1 border-l-2 border-line pl-3 text-slate2">
        {r.events.map(e => <li key={e.id}>{date(e.created_at)} — {e.event_type.replace('_', ' ')}{e.amount ? ` (${inr(e.amount)})` : ''}: {e.note}</li>)}
      </ul>
      {!closed && (
        <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={e => { e.preventDefault(); run(() => api(`/recoveries/${r.id}/events`, { method: 'POST', body: { eventType: f.eventType, note: f.note, ...(f.amount ? { amount: +f.amount } : {}) } })); }}>
          <Field label="Log event"><select className="input" value={f.eventType} onChange={e => setF({ ...f, eventType: e.target.value })}>{EVENTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
          {f.eventType === 'payment_received' && <div className="w-32"><Field label="Amount (₹)"><input className="input" type="number" required value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} /></Field></div>}
          <div className="min-w-[12rem] flex-1"><Field label="Note"><input className="input" required minLength={3} value={f.note} onChange={e => setF({ ...f, note: e.target.value })} /></Field></div>
          <Btn busy={busy}>Log event</Btn>
        </form>
      )}
      <div className="mt-2"><Err msg={err} /></div>
    </div>
  );
}

export default function Bank() {
  const [tab, setTab] = useState('reviews');
  const [d, setD] = useState({ summary: {}, tenancies: [], claims: [], recoveries: [], ledger: { entries: [], totals: {} } });
  const load = useCallback(async () => {
    const [s, t, c, r, l] = await Promise.all([api('/bank/summary'), api('/tenancies'), api('/claims'), api('/recoveries'), api('/bank/ledger')]);
    setD({ summary: s.summary, tenancies: t.tenancies, claims: c.claims, recoveries: r.recoveries, ledger: l });
  }, []);
  useEffect(() => { load(); }, [load]);
  const s = d.summary;
  const tabs = [['reviews', `Reviews (${s.pending_reviews ?? 0})`], ['guarantees', 'Guarantees'], ['claims', `Claims (${s.open_claims ?? 0})`], ['recoveries', 'Recoveries'], ['ledger', 'Fee ledger']];
  const t = d.ledger.totals;
  return (
    <>
      <h1 className="text-3xl font-bold">Partner dashboard</h1>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Active guarantees" value={s.active_guarantees ?? 0} />
        <Stat label="Live exposure" value={inr(s.exposure)} />
        <Stat label="Open claims" value={s.open_claims ?? 0} />
        <Stat label="Left to recover" value={inr(s.recoverable)} />
      </div>
      <nav className="flex flex-wrap gap-2" aria-label="Sections">
        {tabs.map(([k, l]) => <button key={k} onClick={() => setTab(k)} aria-current={tab === k} className={`rounded-full px-4 py-1.5 text-sm font-medium ${tab === k ? 'bg-ink text-white' : 'bg-white border border-line'}`}>{l}</button>)}
      </nav>
      {tab === 'reviews' && <Card title="Applications for review">
        {d.tenancies.filter(x => x.status === 'pending_bank_review').length === 0 ? <Empty>No applications are waiting for your review.</Empty>
          : <div className="space-y-3">{d.tenancies.filter(x => x.status === 'pending_bank_review').map(x => <Review key={x.id} t={x} reload={load} />)}</div>}
        <p className="mt-4 text-xs text-slate2">Applications scoring above the auto-approve threshold with a clear background check, or below the minimum score, are decided by policy and do not appear here.</p>
      </Card>}
      {tab === 'guarantees' && <Card title="Issued guarantees">
        {d.tenancies.filter(x => x.guarantee_id).length === 0 ? <Empty>No guarantees issued yet.</Empty> : (
          <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="text-slate2"><tr><th className="py-2">Number</th><th>Tenant</th><th>Property</th><th>Cover</th><th>Used</th><th>Valid to</th><th>Status</th></tr></thead>
            <tbody>{d.tenancies.filter(x => x.guarantee_id).map(x => <tr key={x.id} className="border-t border-line"><td className="py-2 font-medium">{x.guarantee_number}</td><td>{x.tenant_name}</td><td>{x.property_address}</td><td>{inr(x.guarantee_amount)}</td><td>{inr(x.guarantee_utilized)}</td><td>{date(x.valid_until)}</td><td><Badge s={x.guarantee_status} /></td></tr>)}</tbody></table></div>)}
      </Card>}
      {tab === 'claims' && <Card title="Claims">{d.claims.length === 0 ? <Empty>No claims yet.</Empty> : <div className="space-y-3">{d.claims.map(c => <ClaimRow key={c.id} c={c} reload={load} />)}</div>}</Card>}
      {tab === 'recoveries' && <Card title="Default management and recovery">{d.recoveries.length === 0 ? <Empty>No tenant liabilities. They appear here when you pay a claim.</Empty> : <div className="space-y-3">{d.recoveries.map(r => <Recovery key={r.id} r={r} reload={load} />)}</div>}</Card>}
      {tab === 'ledger' && <Card title="Fee-splitting ledger">
        <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Fees collected (incl. GST)" value={inr(t.collected)} /><Stat label="Your share" value={inr(t.bank)} /><Stat label="Platform share" value={inr(t.platform)} /><Stat label="GST remitted" value={inr(t.gst)} />
        </div>
        <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="text-slate2"><tr><th className="py-2">Date</th><th>Property</th><th>Entry</th><th>Party</th><th className="text-right">Amount</th></tr></thead>
          <tbody>{d.ledger.entries.map(e => <tr key={e.id} className="border-t border-line"><td className="py-2">{date(e.created_at)}</td><td>{e.property_address}</td><td>{e.memo}</td><td>{e.party}</td><td className="text-right">{e.direction === 'in' ? '+' : '−'}{inr(e.amount)}</td></tr>)}</tbody></table></div>
      </Card>}
    </>
  );
}

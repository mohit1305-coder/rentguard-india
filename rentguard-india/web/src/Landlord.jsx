import React, { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import { Badge, Btn, Card, Empty, Err, Field, date, inr, useRun } from './ui.jsx';

function ClaimForm({ t, reload, close }) {
  const [f, setF] = useState({ claimType: 'rent_default', amount: '', description: '' });
  const { run, busy, err } = useRun(async () => { await reload(); close(); });
  const set = k => e => setF({ ...f, [k]: e.target.value });
  const left = t.guarantee_amount - t.guarantee_utilized;
  return (
    <form className="mt-3 grid gap-3 rounded-lg bg-paper p-4 sm:grid-cols-2" onSubmit={e => { e.preventDefault(); run(() => api('/claims', { method: 'POST', body: { tenancyId: t.id, claimType: f.claimType, amount: +f.amount, description: f.description } })); }}>
      <Field label="Reason for claim"><select className="input" value={f.claimType} onChange={set('claimType')}><option value="rent_default">Unpaid rent or dues</option><option value="property_damage">Property damage</option></select></Field>
      <Field label="Amount (₹)" hint={`Up to ${inr(left)} of cover remains`}><input className="input" type="number" min="1" max={left} required value={f.amount} onChange={set('amount')} /></Field>
      <div className="sm:col-span-2"><Field label="What happened?" hint="Dates, amounts, and any evidence you can reference"><textarea className="input" rows={3} required minLength={10} value={f.description} onChange={set('description')} /></Field></div>
      <div className="sm:col-span-2"><Err msg={err} /></div>
      <div className="flex gap-2 sm:col-span-2"><Btn busy={busy}>File claim</Btn><Btn type="button" kind="ghost" onClick={close}>Cancel</Btn></div>
    </form>
  );
}

function Row({ t, reload }) {
  const { run, busy, err } = useRun(reload);
  const [claiming, setClaiming] = useState(false);
  const respond = accept => run(() => api(`/tenancies/${t.id}/landlord-response`, { method: 'POST', body: { accept } }));
  return (
    <div className="rounded-lg border border-line p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><h3 className="font-bold">{t.property_address}, {t.city}</h3><p className="text-sm text-slate2">Tenant {t.tenant_name} · {inr(t.monthly_rent)}/month · deposit of {inr(t.cash_deposit_amount)}</p></div>
        <Badge s={t.status} />
      </div>
      {t.option === 'rentguard' && t.bank_decision && <p className="mt-2 text-sm">Tenant verification: <Badge s={t.bank_decision} /> {t.bank_name && <>by {t.bank_name}</>}</p>}
      {t.guarantee_number && (
        <p className="mt-2 text-sm">Bank guarantee <b>{t.guarantee_number}</b> · cover {inr(t.guarantee_amount)} · used {inr(t.guarantee_utilized)} · valid to {date(t.valid_until)}</p>
      )}
      {t.status === 'guarantee_issued' && (
        <div className="mt-3 rounded-lg bg-blue-50 p-3 text-sm">
          <p>The bank has issued a guarantee for {inr(t.guarantee_amount)}. Accept it instead of taking a cash deposit?</p>
          <div className="mt-2 flex gap-2"><Btn busy={busy} onClick={() => respond(true)}>Accept bank guarantee</Btn><Btn busy={busy} kind="ghost" onClick={() => respond(false)}>Decline and ask for cash</Btn></div>
        </div>
      )}
      {t.status === 'active' && !claiming && <div className="mt-3"><Btn kind="ghost" onClick={() => setClaiming(true)}>Start a claim</Btn></div>}
      {claiming && <ClaimForm t={t} reload={reload} close={() => setClaiming(false)} />}
      <div className="mt-2"><Err msg={err} /></div>
    </div>
  );
}

export default function Landlord() {
  const [d, setD] = useState({ tenancies: [], claims: [] });
  const load = useCallback(async () => {
    const [t, c] = await Promise.all([api('/tenancies'), api('/claims')]);
    setD({ tenancies: t.tenancies, claims: c.claims });
  }, []);
  useEffect(() => { load(); }, [load]);
  const covered = d.tenancies.filter(t => t.guarantee_status === 'active').reduce((s, t) => s + t.guarantee_amount - t.guarantee_utilized, 0);
  return (
    <>
      <h1 className="text-3xl font-bold">Your properties</h1>
      <Card><p className="text-sm text-slate2">Bank-guaranteed cover across active tenancies</p><p className="font-display text-4xl font-bold text-mint">{inr(covered)}</p></Card>
      <Card title="Tenancies">
        {d.tenancies.length === 0 ? <Empty>No tenancies yet. Tenants add you by your sign-up email.</Empty> : <div className="space-y-4">{d.tenancies.map(t => <Row key={t.id} t={t} reload={load} />)}</div>}
      </Card>
      <Card title="Claims">
        {d.claims.length === 0 ? <Empty>No claims filed.</Empty> : (
          <div className="space-y-3">{d.claims.map(c => (
            <div key={c.id} className="rounded-lg border border-line p-4 text-sm">
              <div className="flex justify-between"><b>{c.property_address} · {c.claim_type.replace('_', ' ')}</b><Badge s={c.status} /></div>
              <p className="mt-1">Claimed {inr(c.amount_claimed)}{c.amount_approved != null && <> · bank paid {inr(c.amount_approved)}</>}. Filed {date(c.created_at)}.</p>
              {c.bank_note && <p className="mt-1 text-slate2">Bank note: {c.bank_note}</p>}
            </div>))}
          </div>
        )}
      </Card>
    </>
  );
}

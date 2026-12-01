import React, { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import { Badge, Btn, Card, Empty, Err, Field, Stepper, date, inr, useRun } from './ui.jsx';

function Kyc({ kyc, reload }) {
  const [f, setF] = useState({ fullName: '', dob: '', pan: '', aadhaar: '' });
  const [edit, setEdit] = useState(false);
  const { run, busy, err } = useRun(async () => { await reload(); setEdit(false); });
  const set = k => e => setF({ ...f, [k]: e.target.value });
  const verified = kyc?.status === 'verified';
  return (
    <Card title="Identity verification (KYC)" action={kyc && <Badge s={kyc.status} />}>
      {verified && !edit ? (
        <p className="text-sm">Verified as <b>{kyc.full_name}</b>. PAN {kyc.pan_masked}, Aadhaar ending {kyc.aadhaar_last4}.</p>
      ) : (
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={e => { e.preventDefault(); run(() => api('/kyc', { method: 'POST', body: f })); }}>
          {kyc?.failure_reason && <div className="sm:col-span-2"><Err msg={`Last attempt failed: ${kyc.failure_reason}`} /></div>}
          <Field label="Full name (as on PAN)"><input className="input" required value={f.fullName} onChange={set('fullName')} /></Field>
          <Field label="Date of birth"><input className="input" type="date" required value={f.dob} onChange={set('dob')} /></Field>
          <Field label="PAN"><input className="input uppercase" required maxLength={10} value={f.pan} onChange={set('pan')} /></Field>
          <Field label="Aadhaar number" hint="We keep only the last 4 digits"><input className="input" required inputMode="numeric" maxLength={12} value={f.aadhaar} onChange={set('aadhaar')} /></Field>
          <div className="sm:col-span-2"><Err msg={err} /></div>
          <div className="sm:col-span-2"><Btn busy={busy}>Verify identity</Btn></div>
        </form>
      )}
    </Card>
  );
}

// The centrepiece: what the tenant pays up front under each option
function Compare({ rent, months }) {
  const [q, setQ] = useState(null);
  useEffect(() => {
    if (!(rent > 0)) return setQ(null);
    const t = setTimeout(() => api(`/tenancies/quote?monthlyRent=${rent}&depositMonths=${months}`).then(d => setQ(d.quote)).catch(() => setQ(null)), 250);
    return () => clearTimeout(t);
  }, [rent, months]);
  if (!q) return <div className="flex h-full items-center rounded-lg bg-paper p-5 text-sm text-slate2">Enter the monthly rent to see how much you would keep.</div>;
  const pct = Math.max(4, Math.round((q.total / q.cashDeposit) * 100));
  return (
    <div className="rounded-lg bg-ink p-5 text-white">
      <p className="text-sm text-slate-300">Cash deposit to the landlord ({months} months)</p>
      <p className="font-display text-3xl font-bold">{inr(q.cashDeposit)}</p>
      <div className="mt-2 h-3 rounded bg-slate-500" />
      <p className="mt-5 text-sm text-slate-300">RentGuard one-time fee (incl. 18% GST)</p>
      <p className="font-display text-3xl font-bold text-turmeric">{inr(q.total)}</p>
      <div className="mt-2 h-3 rounded bg-slate-700"><div className="h-3 rounded bg-turmeric" style={{ width: pct + '%' }} /></div>
      <p className="mt-5 border-t border-slate-600 pt-4 text-sm">You keep <b className="text-lg text-mint-300" style={{ color: '#5fe0b3' }}>{inr(q.upfrontSaving)}</b> in your pocket. The fee is non-refundable once the bond is issued.</p>
    </div>
  );
}

const blank = { landlordEmail: '', propertyAddress: '', city: '', monthlyRent: '', depositMonths: 6, leaseStart: '', leaseMonths: 11, option: 'rentguard' };
function NewTenancy({ onDone }) {
  const [f, setF] = useState(blank);
  const { run, busy, err } = useRun(async () => { setF(blank); await onDone(); });
  const set = k => e => setF({ ...f, [k]: e.target.value });
  const submit = e => {
    e.preventDefault();
    run(() => api('/tenancies', { method: 'POST', body: { ...f, monthlyRent: +f.monthlyRent, depositMonths: +f.depositMonths, leaseMonths: +f.leaseMonths } }));
  };
  return (
    <Card title="Add a rental agreement">
      <form onSubmit={submit} className="grid gap-6 lg:grid-cols-2">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2"><Field label="Landlord's email" hint="Your landlord must have a RentGuard account"><input className="input" type="email" required value={f.landlordEmail} onChange={set('landlordEmail')} /></Field></div>
          <div className="sm:col-span-2"><Field label="Property address"><input className="input" required minLength={8} value={f.propertyAddress} onChange={set('propertyAddress')} /></Field></div>
          <Field label="City"><input className="input" required value={f.city} onChange={set('city')} /></Field>
          <Field label="Monthly rent (₹)"><input className="input" type="number" min="1" required value={f.monthlyRent} onChange={set('monthlyRent')} /></Field>
          <Field label="Deposit asked (months of rent)"><select className="input" value={f.depositMonths} onChange={set('depositMonths')}>{[1, 2, 3, 4, 5, 6, 8, 10, 12].map(m => <option key={m}>{m}</option>)}</select></Field>
          <Field label="Lease start"><input className="input" type="date" required value={f.leaseStart} onChange={set('leaseStart')} /></Field>
          <Field label="Lease length (months)"><input className="input" type="number" min="1" max="60" required value={f.leaseMonths} onChange={set('leaseMonths')} /></Field>
          <Field label="How will you cover the deposit?">
            <select className="input" value={f.option} onChange={set('option')}>
              <option value="rentguard">Bank guarantee with RentGuard</option>
              <option value="cash">Pay the cash deposit</option>
            </select>
          </Field>
        </div>
        <div className="flex flex-col gap-3">
          <Compare rent={+f.monthlyRent} months={+f.depositMonths} />
          <Err msg={err} />
          <Btn busy={busy} className="self-start">{f.option === 'rentguard' ? 'Save and continue' : 'Record cash deposit'}</Btn>
        </div>
      </form>
    </Card>
  );
}

function TenancyCard({ t, kycOk, reload }) {
  const { run, busy, err } = useRun(reload);
  const fee = Math.round((t.fee_amount ?? 0) + (t.gst_amount ?? 0));
  return (
    <div className="rounded-lg border border-line p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><h3 className="font-bold">{t.property_address}, {t.city}</h3><p className="text-sm text-slate2">{inr(t.monthly_rent)}/month · landlord {t.landlord_name} · from {date(t.lease_start)}</p></div>
        <Badge s={t.status} />
      </div>
      <div className="mt-4"><Stepper status={t.status} /></div>
      {t.credit_score != null && (
        <p className="mt-3 text-sm">Credit score <b>{t.credit_score}</b> ({t.credit_band}) · background <Badge s={t.background_status} /> · {t.bank_name}{t.decision_reason ? ` — ${t.decision_reason}` : ''}</p>
      )}
      {t.guarantee_number && <p className="mt-2 text-sm">Bond <b>{t.guarantee_number}</b> for {inr(t.guarantee_amount)}, valid to {date(t.valid_until)}{fee ? ` · fee paid ${inr(fee)}` : ''}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {t.status === 'draft' && <Btn busy={busy} disabled={!kycOk} onClick={() => run(() => api(`/tenancies/${t.id}/submit`, { method: 'POST' }))}>Run credit and background check</Btn>}
        {t.status === 'draft' && !kycOk && <span className="text-sm text-slate2">Verify your identity first.</span>}
        {t.status === 'awaiting_fee' && <Btn busy={busy} onClick={() => run(() => api(`/tenancies/${t.id}/pay-fee`, { method: 'POST' }))}>Pay one-time fee and issue bond</Btn>}
      </div>
      <div className="mt-2"><Err msg={err} /></div>
    </div>
  );
}

export default function Tenant() {
  const [d, setD] = useState({ kyc: null, tenancies: [], recoveries: [], loaded: false });
  const load = useCallback(async () => {
    const [k, t, r] = await Promise.all([api('/kyc'), api('/tenancies'), api('/recoveries')]);
    setD({ kyc: k.kyc, tenancies: t.tenancies, recoveries: r.recoveries, loaded: true });
  }, []);
  useEffect(() => { load(); }, [load]);
  const owed = d.recoveries.filter(r => ['open', 'in_progress'].includes(r.status));
  return (
    <>
      <h1 className="text-3xl font-bold">Your rentals</h1>
      {owed.length > 0 && <div role="alert" className="rounded-lg border border-brick bg-red-50 p-4 text-sm">You have <b>{inr(owed.reduce((s, r) => s + r.liability_amount - r.recovered_amount, 0))}</b> outstanding after a bond claim. See "Liabilities" below.</div>}
      <Kyc kyc={d.kyc} reload={load} />
      <NewTenancy onDone={load} />
      <Card title="Your tenancies">
        {d.tenancies.length === 0 ? <Empty>No tenancies yet. Add your rental agreement above.</Empty>
          : <div className="space-y-4">{d.tenancies.map(t => <TenancyCard key={t.id} t={t} kycOk={d.kyc?.status === 'verified'} reload={load} />)}</div>}
      </Card>
      {d.recoveries.length > 0 && (
        <Card title="Liabilities">
          <div className="space-y-3">{d.recoveries.map(r => (
            <div key={r.id} className="rounded-lg border border-line p-4 text-sm">
              <div className="flex justify-between"><b>{r.property_address}</b><Badge s={r.status} /></div>
              <p className="mt-1">Bank paid {inr(r.liability_amount)} to your landlord ({r.claim_type.replace('_', ' ')}). Recovered so far: {inr(r.recovered_amount)}.</p>
            </div>))}
          </div>
        </Card>
      )}
    </>
  );
}

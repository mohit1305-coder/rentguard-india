import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, RefreshControl, SafeAreaView, StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { api, store } from './api';

// Palette mirrors the web app's Tailwind tokens (tailwind.config.js)
const C = { ink: '#101a33', paper: '#eef1f6', line: '#d5dbe7', bond: '#2f4bd8', turmeric: '#f2b01e', mint: '#17906a', brick: '#c23b32', slate: '#5b6785' };
const inr = n => '₹' + Math.round(n ?? 0).toLocaleString('en-IN');
const label = s => s.replace(/_/g, ' ');

const Btn = ({ title, onPress, kind = 'primary', disabled }) => (
  <TouchableOpacity onPress={onPress} disabled={disabled} style={[s.btn, kind === 'ghost' && s.btnGhost, kind === 'danger' && { backgroundColor: C.brick }, disabled && { opacity: 0.5 }]}>
    <Text style={[s.btnText, kind === 'ghost' && { color: C.ink }]}>{title}</Text>
  </TouchableOpacity>
);

function Login({ onAuth }) {
  const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try { const d = await api('/auth/login', { method: 'POST', body: { email, password } }); await store.set(d.token); onAuth(d.user); }
    catch (e) { Alert.alert('Could not sign in', e.message); } finally { setBusy(false); }
  };
  return (
    <View style={s.center}>
      <Text style={s.brand}>RentGuard <Text style={{ color: C.turmeric }}>India</Text></Text>
      <TextInput style={s.input} placeholder="Email" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
      <TextInput style={s.input} placeholder="Password" secureTextEntry value={password} onChangeText={setPassword} />
      <Btn title={busy ? 'Signing in…' : 'Sign in'} onPress={go} disabled={busy} />
      <Text style={s.muted}>New accounts: register on the web app.</Text>
    </View>
  );
}

function Tenancy({ t, role, act, reload }) {
  const run = (fn) => fn().then(reload).catch(e => Alert.alert('Not done', e.message));
  const post = (p, body) => () => api(p, { method: 'POST', body });
  return (
    <View style={s.card}>
      <Text style={s.h2}>{t.property_address}, {t.city}</Text>
      <Text style={s.muted}>{inr(t.monthly_rent)}/month · {role === 'landlord' ? `Tenant ${t.tenant_name}` : `Landlord ${t.landlord_name}`}</Text>
      <Text style={s.status}>{label(t.status)}</Text>
      {t.credit_score != null && role !== 'landlord' && <Text>Credit score {t.credit_score} ({t.credit_band}) · background {t.background_status}</Text>}
      {t.guarantee_number && <Text>Bond {t.guarantee_number} · cover {inr(t.guarantee_amount)}</Text>}
      {role === 'tenant' && t.status === 'draft' && <Btn title="Run credit and background check" onPress={() => run(post(`/tenancies/${t.id}/submit`))} />}
      {role === 'tenant' && t.status === 'awaiting_fee' && <Btn title="Pay one-time fee and issue bond" onPress={() => run(post(`/tenancies/${t.id}/pay-fee`))} />}
      {role === 'landlord' && t.status === 'guarantee_issued' && <>
        <Btn title="Accept bank guarantee" onPress={() => run(post(`/tenancies/${t.id}/landlord-response`, { accept: true }))} />
        <Btn kind="ghost" title="Decline and ask for cash" onPress={() => run(post(`/tenancies/${t.id}/landlord-response`, { accept: false }))} />
      </>}
      {role === 'bank' && t.status === 'pending_bank_review' && <>
        <Btn title="Approve" onPress={() => run(post(`/bank/tenancies/${t.id}/decision`, { approve: true, reason: 'Approved after manual review' }))} />
        <Btn kind="danger" title="Reject" onPress={() => run(post(`/bank/tenancies/${t.id}/decision`, { approve: false, reason: 'Rejected after manual review' }))} />
      </>}
    </View>
  );
}

function Home({ user, onSignOut }) {
  const [rows, setRows] = useState(null); const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(async () => { try { setRows((await api('/tenancies')).tenancies); } catch (e) { Alert.alert('Could not load', e.message); setRows([]); } }, []);
  useEffect(() => { load(); }, [load]);
  if (!rows) return <ActivityIndicator style={{ flex: 1 }} color={C.bond} />;
  return (
    <FlatList
      contentContainerStyle={{ padding: 16, gap: 12 }}
      data={rows}
      keyExtractor={t => t.id}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
      ListHeaderComponent={<View style={s.row}><Text style={s.h1}>{user.role === 'bank' ? 'Applications and bonds' : 'Your rentals'}</Text><TouchableOpacity onPress={onSignOut}><Text style={{ color: C.bond }}>Sign out</Text></TouchableOpacity></View>}
      ListEmptyComponent={<Text style={s.muted}>Nothing here yet. Add rentals from the web app, then pull down to refresh.</Text>}
      renderItem={({ item }) => <Tenancy t={item} role={user.role} reload={load} />}
    />
  );
}

export default function App() {
  const [user, setUser] = useState(null); const [ready, setReady] = useState(false);
  useEffect(() => { (async () => { try { if (await store.get()) setUser((await api('/auth/me')).user); } catch { await store.clear(); } setReady(true); })(); }, []);
  if (!ready) return <ActivityIndicator style={{ flex: 1 }} color={C.bond} />;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.paper }}>
      <StatusBar barStyle="dark-content" />
      {user ? <Home user={user} onSignOut={async () => { await store.clear(); setUser(null); }} /> : <Login onAuth={setUser} />}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', padding: 24, gap: 12 },
  brand: { fontSize: 32, fontWeight: '700', color: C.ink, marginBottom: 12 },
  input: { backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, borderRadius: 8, padding: 12, fontSize: 16 },
  btn: { backgroundColor: C.bond, borderRadius: 8, paddingVertical: 12, alignItems: 'center', marginTop: 8 },
  btnGhost: { backgroundColor: '#fff', borderWidth: 1, borderColor: C.line },
  btnText: { color: '#fff', fontWeight: '600' },
  card: { backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: C.line, padding: 16, gap: 4 },
  h1: { fontSize: 24, fontWeight: '700', color: C.ink }, h2: { fontSize: 16, fontWeight: '700', color: C.ink },
  muted: { color: C.slate }, status: { color: C.bond, fontWeight: '600', marginTop: 4, textTransform: 'capitalize' },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
});

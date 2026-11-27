import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, errMsg } from '../api.js';
import { useAuth } from '../store.js';
import { Field } from '../ui.jsx';

const PIN_MAP = { 'demo-hotel': '1234', 'sahyadri-bar': '2222', 'royal-spice': '3333', 'coastal-bay': '4444' };

export default function Login({ home }) {
  const [mode, setMode] = useState('email');
  const [f, setF] = useState({ email: '', password: '', slug: '', pin: '' });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const [demo, setDemo] = useState(null);
  const [selectedSlug, setSelectedSlug] = useState('demo-hotel');
  const setSession = useAuth(s => s.setSession); const nav = useNavigate();

  useEffect(() => {
    api('/api/dev/demo-info').then(d => {
      setDemo(d);
      if (d?.hotel?.slug) setSelectedSlug(d.hotel.slug);
    }).catch(() => {});
  }, []);

  const doLogin = async (url, body) => {
    setErr(''); setBusy(true);
    try {
      const s = await api(url, { method: 'POST', body });
      setSession(s); nav(home[s.user.role] || '/');
    } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  };

  const submit = e => {
    e.preventDefault();
    doLogin(mode === 'email' ? '/api/auth/login' : '/api/auth/pin-login', mode === 'email' ? { email: f.email, password: f.password } : { slug: f.slug, pin: f.pin });
  };

  const activeHotel = demo?.hotels?.find(h => h.slug === selectedSlug) || demo?.hotel;
  const suffix = selectedSlug === 'demo-hotel' ? 'demo.local' : `${selectedSlug}.local`;
  const ownerEmail = activeHotel?.ownerEmail || `owner@${suffix}`;
  const roles = [
    { role: 'Hotel Owner', desc: 'Menu, Tables & QR, Areas, Staff, Reports', email: ownerEmail, password: 'Demo@12345', badge: 'OWNER' },
    { role: 'Manager', desc: 'Floor Map by Area, Pending Bills, Void/Merge', email: `manager@${suffix}`, password: 'Demo@12345', badge: 'MANAGER' },
    { role: 'Cashier', desc: 'Billing Counter, Cash/UPI, Split Pay, Print', email: `cashier@${suffix}`, password: 'Demo@12345', badge: 'CASHIER' },
    { role: 'Kitchen / Bar', desc: 'Live KOT Screen, Bar Station, Out of Stock', email: `kitchen@${suffix}`, password: 'Demo@12345', badge: 'KITCHEN' },
    { role: 'Waiter', desc: 'Table Orders, Waiter & Cash Calls', email: `waiter@${suffix}`, password: 'Demo@12345', badge: 'WAITER' },
    { role: 'Super Admin', desc: 'Create Hotels, Bar Toggle, Plans, Renewals', email: 'super@hotelqr.local', password: 'Super@12345', badge: 'SUPER' },
  ];

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-soft">
      <div className="w-full max-w-5xl grid md:grid-cols-2 gap-5 items-start">
        <form onSubmit={submit} className="card">
          <div className="text-center mb-5">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-brand grid place-items-center text-white text-2xl font-bold mb-2">QR</div>
            <h1 className="font-heading text-xl font-semibold">Hotel QR Ordering &amp; Billing</h1>
            <p className="text-sm text-slate-500">Staff, Kitchen, Bar &amp; Admin Sign In</p>
          </div>
          <div className="flex gap-2 mb-4">
            {[['email', 'Email'], ['pin', 'Staff PIN']].map(([k, l]) => (
              <button type="button" key={k} onClick={() => setMode(k)} className={`btn flex-1 ${mode === k ? 'btn-primary' : 'btn-ghost'}`}>{l}</button>
            ))}
          </div>
          {mode === 'email' ? <>
            <Field label="Email"><input className="input" type="email" autoComplete="username" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} required /></Field>
            <Field label="Password"><input className="input" type="password" autoComplete="current-password" value={f.password} onChange={e => setF({ ...f, password: e.target.value })} required /></Field>
          </> : <>
            <Field label="Restaurant ID (slug)"><input className="input" placeholder="demo-hotel" value={f.slug} onChange={e => setF({ ...f, slug: e.target.value })} required /></Field>
            <Field label="PIN"><input className="input" inputMode="numeric" type="password" maxLength={6} placeholder="1234" value={f.pin} onChange={e => setF({ ...f, pin: e.target.value })} required /></Field>
            <button type="button" className="btn btn-ghost w-full mb-3 text-xs" disabled={busy} onClick={() => {
              const p = PIN_MAP[selectedSlug] || '1234';
              setF({ ...f, slug: selectedSlug, pin: p });
              doLogin('/api/auth/pin-login', { slug: selectedSlug, pin: p });
            }}>
              Quick Demo PIN Login ({selectedSlug} · {PIN_MAP[selectedSlug] || '1234'})
            </button>
          </>}
          {err && <p className="text-pend text-sm mb-3">{err}</p>}
          <button className="btn btn-primary w-full" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </form>

        <div className="space-y-4">
          <div className="card">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div>
                <h2 className="font-heading font-semibold text-base">Quick Demo Login</h2>
                <p className="text-xs text-slate-500">Pick a demo hotel and sign in with one click</p>
              </div>
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-orange-100 text-brand font-medium">Demo</span>
            </div>

            {demo?.hotels?.length > 1 && (
              <div className="flex gap-1.5 overflow-x-auto pb-2 mb-2">
                {demo.hotels.map(h => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => setSelectedSlug(h.slug)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap border ${selectedSlug === h.slug ? 'bg-ink text-white border-ink' : 'bg-white border-slate-200 hover:bg-slate-50'}`}
                  >
                    {h.has_bar ? '🍸 ' : '🍽️ '}{h.name}
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {roles.map(a => (
                <button
                  key={a.badge}
                  type="button"
                  disabled={busy}
                  onClick={() => { setMode('email'); setF({ ...f, email: a.email, password: a.password }); doLogin('/api/auth/login', { email: a.email, password: a.password }); }}
                  className="text-left rounded-xl border border-slate-200 hover:border-brand hover:bg-orange-50/40 p-2.5 transition"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-semibold text-sm text-ink">{a.role}</span>
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{a.badge}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">{a.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {activeHotel?.tables?.length > 0 && (
            <div className="card">
              <h3 className="font-heading font-semibold text-sm mb-1">Customer QR Ordering Preview · {activeHotel.name}</h3>
              <p className="text-xs text-slate-500 mb-3">Open any table as a guest (no login needed) to test ordering, status tracking &amp; Cash/Online bill pay:</p>
              <div className="flex flex-wrap gap-2">
                {activeHotel.tables.map(t => (
                  <a
                    key={t.id}
                    href={`/t/${activeHotel.slug}/${t.qr_token}`}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-ghost !py-2 !px-3 text-xs"
                  >
                    📱 Table {t.number} · {t.area || 'Main Hall'} ({t.state})
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

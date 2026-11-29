import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, errMsg } from '../api.js';
import { useAuth } from '../store.js';
import { Field } from '../ui.jsx';
import { IconQr, IconUtensils, IconWine } from '../Icons.jsx';

const PIN_MAP = { 'demo-hotel': '1234', 'sahyadri-bar': '2222', 'royal-spice': '3333', 'coastal-bay': '4444' };
const BAR_PIN_MAP = { 'demo-hotel': '5555', 'sahyadri-bar': '6666', 'coastal-bay': '8888' };
const FALLBACK_HOTELS = [
  { id: 1, name: 'Demo Hotel & Restaurant', slug: 'demo-hotel', has_bar: 1, ownerEmail: 'owner@demo.local', tables: [] },
  { id: 2, name: 'Hotel Sahyadri & Bar', slug: 'sahyadri-bar', has_bar: 1, ownerEmail: 'owner@sahyadri.local', tables: [] },
  { id: 3, name: 'Royal Spice Family Kitchen', slug: 'royal-spice', has_bar: 0, ownerEmail: 'owner@royalspice.local', tables: [] },
  { id: 4, name: 'Coastal Bay Lounge & Bar', slug: 'coastal-bay', has_bar: 1, ownerEmail: 'owner@coastalbay.local', tables: [] },
];

export default function Login({ home }) {
  const [mode, setMode] = useState('email');
  const [f, setF] = useState({ email: '', password: '', slug: '', pin: '' });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const [demo, setDemo] = useState({ hotel: FALLBACK_HOTELS[0], hotels: FALLBACK_HOTELS });
  const [selectedSlug, setSelectedSlug] = useState('demo-hotel');
  const setSession = useAuth(s => s.setSession); const nav = useNavigate();

  useEffect(() => {
    api('/api/dev/demo-info').then(d => {
      if (d?.hotels?.length || d?.hotel) {
        setDemo(d);
        if (d?.hotel?.slug) setSelectedSlug(d.hotel.slug);
      }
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

  const showDemo = true;
  const activeHotel = demo?.hotels?.find(h => h.slug === selectedSlug) || demo?.hotel || FALLBACK_HOTELS[0];
  const suffix = selectedSlug === 'demo-hotel' ? 'demo.local' : `${selectedSlug}.local`;
  const ownerEmail = activeHotel?.ownerEmail || `owner@${suffix}`;
  const roles = [
    { role: 'Hotel Owner', desc: 'Menu, Tables & QR, Areas, Staff, Reports', email: ownerEmail, password: 'Demo@12345', badge: 'OWNER' },
    { role: 'Manager', desc: 'Floor Map by Area, Pending Bills, Void/Cancel', email: `manager@${suffix}`, password: 'Demo@12345', badge: 'MANAGER' },
    { role: 'Cashier', desc: 'Billing Counter, Cash/Card/UPI, Split Pay', email: `cashier@${suffix}`, password: 'Demo@12345', badge: 'CASHIER' },
    { role: 'Kitchen Chef', desc: 'Kitchen Food KOT Display & Out of Stock', email: `kitchen@${suffix}`, password: 'Demo@12345', badge: 'KITCHEN' },
    ...(activeHotel?.has_bar !== 0 ? [{ role: 'Bar Counter', desc: 'Separate Bar Drinks & Peg KOT Display', email: `bar@${suffix}`, password: 'Demo@12345', badge: 'BAR' }] : []),
    { role: 'Waiter', desc: 'Table Orders, Cancel, Waiter/Card/Cash Calls', email: `waiter@${suffix}`, password: 'Demo@12345', badge: 'WAITER' },
    { role: 'Super Admin', desc: 'Create Hotels, Bar Toggle, Plans, Renewals', email: 'super@hotelqr.local', password: 'Super@12345', badge: 'SUPER' },
  ];

  return (
    <div className="min-h-screen w-full overflow-x-hidden flex items-start md:items-center justify-center p-3.5 sm:p-5 md:p-8 bg-gradient-to-br from-[#EEF5FF] via-[#F8FAFC] to-[#FFF6EE] relative">
      {/* Crisp Corporate Hospitality Ambient Background */}
      <div
        className="pointer-events-none absolute -top-28 -left-24 w-96 h-96 rounded-full opacity-60 blur-3xl"
        style={{ background: 'radial-gradient(circle, rgba(37,99,235,0.16) 0%, transparent 70%)' }}
      />
      <div
        className="pointer-events-none absolute -bottom-24 -right-20 w-96 h-96 rounded-full opacity-60 blur-3xl"
        style={{ background: 'radial-gradient(circle, rgba(249,115,22,0.16) 0%, transparent 70%)' }}
      />
      <svg className="pointer-events-none absolute inset-0 w-full h-full opacity-[0.04]" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <pattern id="loginGrid" width="32" height="32" patternUnits="userSpaceOnUse">
            <path d="M 32 0 L 0 0 0 32" fill="none" stroke="#0F172A" strokeWidth="0.7" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#loginGrid)" />
      </svg>

      <div className={`w-full min-w-0 ${showDemo ? 'max-w-5xl grid md:grid-cols-12 gap-4 sm:gap-6 items-start' : 'max-w-md'} relative z-10`}>
        <form onSubmit={submit} className={`${showDemo ? 'md:col-span-5' : ''} min-w-0 card !p-5 sm:!p-6 bg-white/95 backdrop-blur-md border-slate-200/80 shadow-[0_18px_48px_rgba(15,23,42,0.08)]`}>
          <div className="text-center mb-5">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-gradient-to-br from-orange-500 to-orange-600 grid place-items-center text-white mb-3 shadow-md shadow-orange-500/20">
              <IconUtensils className="w-7 h-7" />
            </div>
            <h1 className="font-heading text-xl font-bold text-ink">Hotel QR Ordering &amp; POS</h1>
            <p className="text-xs text-slate-500 mt-1">Staff, Kitchen, Bar Counter, Cashier &amp; Admin</p>
          </div>
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 mb-4">
            {[['email', 'Email Sign In'], ['pin', 'Staff PIN']].map(([k, l]) => (
              <button
                type="button"
                key={k}
                onClick={() => setMode(k)}
                className={`py-2 rounded-lg text-xs font-semibold transition ${mode === k ? 'bg-white text-ink shadow-sm' : 'text-slate-500 hover:text-ink'}`}
              >
                {l}
              </button>
            ))}
          </div>
          {mode === 'email' ? <>
            <Field label="Email"><input className="input" type="email" autoComplete="username" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} required /></Field>
            <Field label="Password"><input className="input" type="password" autoComplete="current-password" value={f.password} onChange={e => setF({ ...f, password: e.target.value })} required /></Field>
          </> : <>
            <Field label="Restaurant ID (slug)"><input className="input" placeholder="hotel-slug" value={f.slug} onChange={e => setF({ ...f, slug: e.target.value })} required /></Field>
            <Field label="PIN"><input className="input" inputMode="numeric" type="password" maxLength={6} placeholder="PIN" value={f.pin} onChange={e => setF({ ...f, pin: e.target.value })} required /></Field>
            {showDemo && (
              <div className={`grid ${activeHotel?.has_bar !== 0 ? 'grid-cols-2' : 'grid-cols-1'} gap-2 mb-3`}>
                <button type="button" className="btn btn-ghost text-xs !px-2" disabled={busy} onClick={() => {
                  const p = PIN_MAP[selectedSlug] || '1234';
                  setF({ ...f, slug: selectedSlug, pin: p });
                  doLogin('/api/auth/pin-login', { slug: selectedSlug, pin: p });
                }}>
                  Staff PIN ({PIN_MAP[selectedSlug] || '1234'})
                </button>
                {activeHotel?.has_bar !== 0 && (
                  <button type="button" className="btn btn-ghost text-xs !px-2 text-purple-700 border-purple-200" disabled={busy} onClick={() => {
                    const p = BAR_PIN_MAP[selectedSlug] || '5555';
                    setF({ ...f, slug: selectedSlug, pin: p });
                    doLogin('/api/auth/pin-login', { slug: selectedSlug, pin: p });
                  }}>
                    Bar PIN ({BAR_PIN_MAP[selectedSlug] || '5555'})
                  </button>
                )}
              </div>
            )}
          </>}
          {err && <p className="text-red-600 text-xs font-medium bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-3">{err}</p>}
          <button className="btn btn-primary w-full" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </form>

        {showDemo && (
          <div className="md:col-span-7 min-w-0 space-y-4">
            <div className="card !p-4 sm:!p-5 bg-white/95 backdrop-blur-md border-slate-200/80 shadow-[0_18px_48px_rgba(15,23,42,0.06)]">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="min-w-0">
                  <h2 className="font-heading font-semibold text-base text-ink">Quick Demo Workspace</h2>
                  <p className="text-xs text-slate-500">Pick a restaurant below and launch any role in 1 click</p>
                </div>
                <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-orange-50 border border-orange-200 text-brand font-semibold shrink-0">Live Demo</span>
              </div>

              {demo?.hotels?.length > 1 && (
                <div className="flex flex-wrap gap-1.5 pb-2 mb-3">
                  {demo.hotels.map(h => (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => setSelectedSlug(h.slug)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap border transition ${selectedSlug === h.slug ? 'bg-orange-50 text-brand border-brand' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'}`}
                    >
                      {h.has_bar ? <IconWine className="w-3.5 h-3.5" /> : <IconUtensils className="w-3.5 h-3.5" />}
                      <span>{h.name}</span>
                    </button>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {roles.map(a => (
                  <button
                    key={a.badge}
                    type="button"
                    disabled={busy}
                    onClick={() => { setMode('email'); setF({ ...f, email: a.email, password: a.password }); doLogin('/api/auth/login', { email: a.email, password: a.password }); }}
                    className="text-left rounded-xl border border-slate-200 hover:border-brand hover:bg-orange-50/40 p-3 transition group"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-semibold text-sm text-ink group-hover:text-brand">{a.role}</span>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">{a.badge}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1 leading-snug">{a.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            {activeHotel?.tables?.length > 0 && (
              <div className="card !p-5">
                <h3 className="font-heading font-semibold text-sm text-ink mb-1 flex items-center gap-1.5">
                  <IconQr className="w-4 h-4 text-brand" />
                  <span>Guest Table QR Preview · {activeHotel.name}</span>
                </h3>
                <p className="text-xs text-slate-500 mb-3">Scan or click any table below to experience the Dine-In QR menu, cart &amp; UPI billing:</p>
                <div className="flex flex-wrap gap-2">
                  {activeHotel.tables.map(t => (
                    <a
                      key={t.id}
                      href={`/t/${activeHotel.slug}/${t.qr_token}`}
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn-ghost !py-1.5 !px-3 !min-h-[36px] text-xs"
                    >
                      T{t.number} · {t.area || 'Main Hall'}
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

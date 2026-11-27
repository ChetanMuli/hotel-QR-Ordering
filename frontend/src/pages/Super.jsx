import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, money, errMsg } from '../api.js';
import { useAuth, useToast } from '../store.js';
import { Modal, Field } from '../ui.jsx';
import { MenuAdmin, TablesAdmin, StaffAdmin, BankAdmin, SettingsAdmin, Reports } from './Owner.jsx';
import { Manager } from './Floor.jsx';

const toast = (m, k = 'ok') => useToast.getState().push(m, k);
const STATUS_CLR = {
  ACTIVE: 'bg-green-100 text-green-700',
  GRACE: 'bg-amber-100 text-amber-700',
  EXPIRED: 'bg-red-100 text-red-700',
  SUSPENDED: 'bg-slate-200 text-slate-700',
};

const WORKSPACE_TABS = [
  ['hotel-floor', '/super/hotel/floor', '🗺️ Floor & Billing'],
  ['hotel-tables', '/super/hotel/tables', '📱 Floors, Tables & QR'],
  ['hotel-menu', '/super/hotel/menu', '🍽️ Menu & Import'],
  ['hotel-bank', '/super/hotel/bank', '🏦 Bank & UPI'],
  ['hotel-staff', '/super/hotel/staff', '👥 Staff & Roles'],
  ['hotel-reports', '/super/hotel/reports', '📊 Reports'],
  ['hotel-settings', '/super/hotel/settings', '⚙️ Settings'],
];

export default function Super({ section = 'overview' }) {
  const [stats, setStats] = useState(null);
  const [hotels, setHotels] = useState([]);
  const [plans, setPlans] = useState([]);
  const [pays, setPays] = useState([]);
  const [create, setCreate] = useState(null);
  const [planEdit, setPlanEdit] = useState(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [planFilter, setPlanFilter] = useState('ALL');
  const [hotelView, setHotelView] = useState('cards'); // cards | table
  const superHotelId = useAuth(s => s.superHotelId);
  const setSuperHotelId = useAuth(s => s.setSuperHotelId);
  const nav = useNavigate();

  const load = useCallback(async () => {
    try {
      const [s, h, p, pp] = await Promise.all([api('/api/admin/stats'), api('/api/admin/hotels'), api('/api/admin/plans'), api('/api/admin/payments')]);
      setStats(s); setHotels(h); setPlans(p); setPays(pp);
      window.dispatchEvent(new Event('hotelqr:hotels-changed'));
    } catch (e) { toast(errMsg(e), 'error'); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const managing = hotels.find(h => h.id === superHotelId) || null;
  const openHotelWorkspace = (h, target = '/super/hotel/floor') => {
    setSuperHotelId(h.id);
    nav(target);
  };

  const sub = async (id, body, ok) => {
    try { await api(`/api/admin/hotels/${id}/subscription`, { method: 'POST', body }); toast(ok); load(); }
    catch (e) { toast(errMsg(e), 'error'); }
  };

  const expiringSoonCount = useMemo(() => hotels.filter(h => h.effectiveStatus === 'ACTIVE' && h.daysLeft >= 0 && h.daysLeft <= 14).length, [hotels]);
  const issueCount = useMemo(() => hotels.filter(h => ['GRACE', 'EXPIRED', 'SUSPENDED'].includes(h.effectiveStatus)).length, [hotels]);

  const filteredHotels = useMemo(() => hotels.filter(h => {
    const q = search.trim().toLowerCase();
    if (q && !h.name.toLowerCase().includes(q) && !h.slug.toLowerCase().includes(q) && !(h.upi_id || '').toLowerCase().includes(q)) return false;
    if (planFilter !== 'ALL' && String(h.plan_id) !== planFilter) return false;
    if (statusFilter === 'EXPIRING_SOON') return h.effectiveStatus === 'ACTIVE' && h.daysLeft <= 14;
    if (statusFilter !== 'ALL' && h.effectiveStatus !== statusFilter) return false;
    return true;
  }), [hotels, search, statusFilter, planFilter]);

  if (section.startsWith('hotel-')) {
    if (!managing) {
      return (
        <div className="p-4 md:p-6">
          <div className="card max-w-lg mx-auto text-center space-y-3 py-8">
            <div className="text-3xl">🏨</div>
            <h2 className="font-heading text-lg font-semibold">Select a Hotel to Manage</h2>
            <p className="text-sm text-slate-500">Pick any hotel below or from the sidebar to manage its Menu, Floors, Tables &amp; QR, Bank &amp; UPI, Staff Permissions, or Reports.</p>
            {hotels.length > 0 && (
              <div className="grid sm:grid-cols-2 gap-2 text-left pt-2">
                {hotels.map(h => (
                  <button key={h.id} onClick={() => openHotelWorkspace(h, '/super/hotel/floor')} className="p-3 rounded-xl border hover:border-brand bg-slate-50 text-sm">
                    <div className="font-semibold">{h.name}</div>
                    <div className="text-xs text-slate-500">/{h.slug} · {h.plan} · {h.tables} tables</div>
                  </button>
                ))}
              </div>
            )}
            <button className="btn btn-ghost text-xs" onClick={() => nav('/super/hotels')}>← Back to All Hotels</button>
          </div>
        </div>
      );
    }
    return (
      <div className="p-3 md:p-5 space-y-4">
        <div className="card space-y-3 !py-3.5" style={{ borderLeft: `5px solid ${managing.brand_color || '#EA580C'}` }}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Super Admin · Hotel Command Center</div>
              <div className="flex flex-wrap items-center gap-2 mt-0.5">
                <h2 className="font-heading font-bold text-xl">{managing.name}</h2>
                <span className="px-2 py-0.5 rounded bg-orange-50 text-brand text-xs font-semibold">{managing.plan} Plan</span>
                <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_CLR[managing.effectiveStatus] || 'bg-slate-100'}`}>{managing.effectiveStatus}</span>
                {managing.upi_id && <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 text-xs font-medium">🏦 UPI: {managing.upi_id}</span>}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                className="input !min-h-[36px] !py-1 text-xs w-auto min-w-[180px]"
                value={managing.id}
                onChange={e => { const nextId = +e.target.value; setSuperHotelId(nextId); }}
              >
                {hotels.map(h => <option key={h.id} value={h.id}>Switch: {h.name}</option>)}
              </select>
              <button className="btn btn-ghost !py-1.5 !min-h-[36px] text-xs" onClick={() => { setSuperHotelId(null); nav('/super/hotels'); }}>← All Hotels</button>
            </div>
          </div>

          <div className="flex gap-1.5 overflow-x-auto pt-1 border-t border-slate-100">
            {WORKSPACE_TABS.map(([sec, path, label]) => (
              <button
                key={sec}
                onClick={() => nav(path)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition ${section === sec ? 'bg-ink text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {section === 'hotel-menu' && <MenuAdmin key={managing.id} />}
        {section === 'hotel-tables' && <TablesAdmin key={managing.id} hotelOverride={managing} />}
        {section === 'hotel-staff' && <StaffAdmin key={managing.id} hotelOverride={managing} />}
        {section === 'hotel-bank' && <BankAdmin key={managing.id} />}
        {section === 'hotel-floor' && <Manager key={managing.id} />}
        {section === 'hotel-reports' && <Reports key={managing.id} />}
        {section === 'hotel-settings' && <SettingsAdmin key={managing.id} />}
      </div>
    );
  }

  return (
    <div className="p-3 md:p-5 space-y-4">
      {(section === 'overview' || section === 'hotels') && stats && (
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="card"><div className="text-xs text-slate-500">Total Hotels</div><div className="font-heading text-xl font-semibold">{stats.activeHotels}/{stats.hotels} active</div></div>
          <div className="card"><div className="text-xs text-slate-500">Platform Sales (GMV)</div><div className="font-heading text-xl font-semibold">{money(stats.platformGMV)}</div></div>
          <div className="card"><div className="text-xs text-slate-500">Paid Bills</div><div className="font-heading text-xl font-semibold">{stats.paidBills}</div></div>
          <div className="card"><div className="text-xs text-slate-500">Sub Revenue (30d)</div><div className="font-heading text-xl font-semibold">{money(stats.subscriptionRevenue30d)}</div></div>
          <div className="card"><div className="text-xs text-slate-500">Expiring &le;14d</div><div className="font-heading text-xl font-semibold text-amber-600">{expiringSoonCount}</div></div>
          <div className="card"><div className="text-xs text-slate-500">Grace / Expired / Held</div><div className="font-heading text-xl font-semibold text-red-600">{issueCount}</div></div>
        </div>
      )}

      {(section === 'overview' || section === 'hotels') && (
        <div className="card space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-heading font-semibold text-lg">Hotels, Subscriptions &amp; Bank Status ({filteredHotels.length} of {hotels.length})</h3>
              <p className="text-xs text-slate-500">Onboard new hotels or click <b>Manage Hotel</b> to operate any hotel&apos;s Menu, Floors, Tables &amp; QR, Bank &amp; UPI, Staff &amp; Reports.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex rounded-xl border overflow-hidden">
                {[['cards', 'Cards'], ['table', 'Table']].map(([k, l]) => (
                  <button key={k} className={`px-3 py-1.5 text-xs font-semibold ${hotelView === k ? 'bg-ink text-white' : 'bg-white text-ink'}`} onClick={() => setHotelView(k)}>{l}</button>
                ))}
              </div>
              <button
                className="btn btn-primary"
                onClick={() => setCreate({
                  name: '', slug: '', plan_id: plans[0]?.id, months: 1,
                  owner_name: '', owner_email: '', owner_password: '',
                  amount_paid: 0, initial_tables: 5, table_floor: 'Ground Floor', table_area: 'Main Hall',
                  upi_id: '', bank_account_name: '', bank_name: '', bank_account_number: '', bank_ifsc: '',
                  has_bar: true, seed_bar_menu: true, brand_color: '#EA580C',
                })}
              >
                + Onboard Hotel
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 bg-slate-50 p-2.5 rounded-xl">
            <input
              className="input !min-h-[38px] !py-1.5 max-w-xs text-sm !bg-white"
              placeholder="Search hotel name, slug, UPI…"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
            <select className="input !min-h-[38px] !py-1.5 w-auto min-w-[155px] text-sm !bg-white" value={planFilter} onChange={e => setPlanFilter(e.target.value)}>
              <option value="ALL">All Plans ({hotels.length})</option>
              {plans.map(p => <option key={p.id} value={String(p.id)}>{p.name} ({p.hotels_count ?? 0})</option>)}
            </select>
            <div className="flex gap-1.5 flex-wrap">
              {[
                ['ALL', 'All'],
                ['ACTIVE', 'Active'],
                ['EXPIRING_SOON', 'Expiring ≤14d'],
                ['GRACE', 'Grace'],
                ['EXPIRED', 'Expired'],
                ['SUSPENDED', 'Suspended'],
              ].map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setStatusFilter(k)}
                  className={`px-3 py-1 rounded-full text-xs font-semibold border ${statusFilter === k ? 'bg-ink text-white border-ink' : 'bg-white border-slate-200 text-slate-600'}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {hotelView === 'cards' ? (
            <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">
              {filteredHotels.map(h => (
                <div key={h.id} className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-col justify-between gap-3 shadow-sm" style={{ borderTop: `4px solid ${h.brand_color || '#EA580C'}` }}>
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-heading font-bold text-base truncate">{h.name}</div>
                        <div className="text-xs text-slate-400">/{h.slug}</div>
                      </div>
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${STATUS_CLR[h.effectiveStatus] || 'bg-slate-100'}`}>{h.effectiveStatus}</span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 p-2.5 rounded-xl">
                      <div>
                        <div className="text-slate-400">Plan &amp; Expiry</div>
                        <div className="font-semibold text-ink">{h.plan} · {money(h.plan_price)}/mo</div>
                        <div className={h.daysLeft <= 7 ? 'text-red-600 font-semibold' : 'text-slate-500'}>
                          {h.end_date ? new Date(h.end_date).toISOString().slice(0, 10) : '—'} ({h.daysLeft >= 0 ? `${h.daysLeft}d left` : `${Math.abs(h.daysLeft)}d over`})
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-400">Tables &amp; GMV</div>
                        <div className="font-semibold text-ink">{h.tables} / {h.max_tables ?? '—'} tables</div>
                        <div className="text-slate-600 font-medium">Sales: {money(h.revenue)}</div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs bg-emerald-50/70 border border-emerald-100 rounded-xl px-2.5 py-2">
                      <div className="min-w-0 truncate">
                        <span className="font-semibold text-emerald-900">🏦 Bank / UPI:</span>{' '}
                        {h.upi_id
                          ? <span className="text-emerald-800">{h.upi_id}{h.bank_name ? ` (${h.bank_name})` : ''}</span>
                          : <span className="text-amber-700">Not linked</span>}
                      </div>
                      <button className="text-brand font-semibold shrink-0 hover:underline" onClick={() => openHotelWorkspace(h, '/super/hotel/bank')}>Edit</button>
                    </div>

                    <div className="flex items-center gap-2">
                      <select
                        className="input !min-h-[34px] !py-1 text-xs flex-1"
                        value={h.plan_id || ''}
                        onChange={e => sub(h.id, { action: 'change_plan', plan_id: +e.target.value }, 'Plan changed')}
                      >
                        {plans.map(p => <option key={p.id} value={p.id}>Plan: {p.name} ({money(p.price_monthly)}/mo)</option>)}
                      </select>
                      <button
                        className={`px-2.5 py-1.5 rounded-xl text-xs font-medium border ${h.has_bar ? 'bg-purple-50 border-purple-200 text-purple-700' : 'bg-slate-50 border-slate-200 text-slate-500'}`}
                        onClick={async () => { try { await api(`/api/admin/hotels/${h.id}`, { method: 'PATCH', body: { has_bar: !h.has_bar } }); toast('Updated'); load(); } catch (e) { toast(errMsg(e), 'error'); } }}
                      >
                        {h.has_bar ? '🍸 Bar ON' : 'No Bar'}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5 pt-2 border-t border-slate-100">
                    <div className="grid grid-cols-2 gap-1.5">
                      <button className="btn btn-primary !py-1.5 !min-h-[36px] text-xs" onClick={() => openHotelWorkspace(h, '/super/hotel/floor')}>⚙ Manage Hotel</button>
                      <button className="btn btn-ghost !py-1.5 !min-h-[36px] text-xs" onClick={() => openHotelWorkspace(h, '/super/hotel/tables')}>🏢 Floors &amp; QR</button>
                    </div>
                    <div className="flex gap-1.5">
                      <button className="btn btn-ghost flex-1 !py-1 !min-h-[32px] text-[11px]" onClick={() => openHotelWorkspace(h, '/super/hotel/menu')}>Menu</button>
                      <button className="btn btn-ghost flex-1 !py-1 !min-h-[32px] text-[11px]" onClick={() => sub(h.id, { action: 'renew', months: 1 }, 'Renewed +1 month')}>+1m Renew</button>
                      <button className="btn btn-ghost !py-1 !min-h-[32px] text-[11px]" onClick={() => sub(h.id, { action: 'extend', days: 7 }, 'Extended +7 days')}>+7d</button>
                      {h.effectiveStatus === 'SUSPENDED'
                        ? <button className="btn btn-green !py-1 !min-h-[32px] text-[11px]" onClick={() => sub(h.id, { action: 'unsuspend' }, 'Enabled')}>Enable</button>
                        : <button className="btn btn-ghost !py-1 !min-h-[32px] text-[11px] text-pend" onClick={() => confirm(`Suspend ${h.name}?`) && sub(h.id, { action: 'suspend' }, 'Suspended')}>Suspend</button>}
                    </div>
                  </div>
                </div>
              ))}
              {!filteredHotels.length && (
                <div className="md:col-span-2 xl:col-span-3 text-center py-8 text-slate-400">No hotels match these filters.</div>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full zebra">
                <thead>
                  <tr>
                    <th className="th">Hotel &amp; Bank/UPI</th>
                    <th className="th">Bar</th>
                    <th className="th">Plan</th>
                    <th className="th">Expiry &amp; Days Left</th>
                    <th className="th">Status</th>
                    <th className="th">Tables / Limit</th>
                    <th className="th">Sales</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {filteredHotels.map(h => (
                    <tr key={h.id}>
                      <td className="td font-medium">
                        <div>{h.name}</div>
                        <div className="text-xs text-slate-400">/{h.slug}{h.upi_id ? ` · UPI: ${h.upi_id}` : ' · UPI not set'}</div>
                      </td>
                      <td className="td">
                        <button
                          className={`px-2 py-0.5 rounded-full text-xs font-medium ${h.has_bar ? 'bg-purple-100 text-purple-700' : 'bg-slate-100 text-slate-500'}`}
                          onClick={async () => { try { await api(`/api/admin/hotels/${h.id}`, { method: 'PATCH', body: { has_bar: !h.has_bar } }); toast('Updated'); load(); } catch (e) { toast(errMsg(e), 'error'); } }}
                        >
                          {h.has_bar ? '🍸 Yes' : 'No'}
                        </button>
                      </td>
                      <td className="td min-w-[175px]">
                        <select
                          className="input !min-h-[34px] !py-1 !text-xs min-w-[155px]"
                          value={h.plan_id || ''}
                          onChange={e => sub(h.id, { action: 'change_plan', plan_id: +e.target.value }, 'Plan changed')}
                        >
                          {plans.map(p => <option key={p.id} value={p.id}>{p.name} ({money(p.price_monthly)}/mo)</option>)}
                        </select>
                      </td>
                      <td className="td whitespace-nowrap">
                        <div className="font-medium text-sm">{h.end_date ? new Date(h.end_date).toISOString().slice(0, 10) : '—'}</div>
                        <div className={`text-xs ${h.daysLeft <= 7 ? 'text-red-600 font-semibold' : 'text-slate-500'}`}>
                          {h.daysLeft >= 0 ? `${h.daysLeft}d remaining` : `${Math.abs(h.daysLeft)}d overdue`}
                        </div>
                      </td>
                      <td className="td"><span className={`px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_CLR[h.effectiveStatus] || 'bg-slate-100'}`}>{h.effectiveStatus}</span></td>
                      <td className="td whitespace-nowrap">{h.tables} / {h.max_tables ?? '—'}</td>
                      <td className="td font-medium">{money(h.revenue)}</td>
                      <td className="td whitespace-nowrap space-x-1">
                        <button className="btn btn-primary !py-1 !px-2.5 !min-h-[34px] text-xs" onClick={() => openHotelWorkspace(h, '/super/hotel/floor')}>⚙ Manage Hotel</button>
                        <button className="btn btn-ghost !py-1 !min-h-[34px] text-xs" onClick={() => openHotelWorkspace(h, '/super/hotel/bank')}>Bank</button>
                        <button className="btn btn-ghost !py-1 !min-h-[34px] text-xs" onClick={() => sub(h.id, { action: 'renew', months: 1 }, 'Renewed +1 month')}>+1m</button>
                        <button className="btn btn-ghost !py-1 !min-h-[34px] text-xs" onClick={() => sub(h.id, { action: 'extend', days: 7 }, 'Extended +7 days')}>+7d</button>
                        {h.effectiveStatus === 'SUSPENDED'
                          ? <button className="btn btn-green !py-1 !min-h-[34px] text-xs" onClick={() => sub(h.id, { action: 'unsuspend' }, 'Enabled')}>Enable</button>
                          : <button className="btn btn-ghost !py-1 !min-h-[34px] text-xs text-pend" onClick={() => confirm(`Suspend ${h.name}?`) && sub(h.id, { action: 'suspend' }, 'Suspended')}>Suspend</button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {(section === 'overview' || section === 'plans') && (
        <div className="space-y-3">
          <div>
            <h3 className="font-heading font-semibold text-lg">SaaS Subscription Plans &amp; Included Features</h3>
            <p className="text-xs text-slate-500">What each hotel receives in Basic, Pro &amp; Premium plans. Click Edit to adjust pricing or limits.</p>
          </div>
          <div className="grid md:grid-cols-3 gap-4">
            {plans.map(p => (
              <div key={p.id} className={`card flex flex-col justify-between ${p.name === 'Pro' ? 'border-brand ring-1 ring-brand/20' : ''}`}>
                <div>
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div>
                      <div className="font-heading font-bold text-lg">{p.name}</div>
                      <div className="text-xs text-slate-500">{p.hotels_count ?? 0} active hotel(s)</div>
                    </div>
                    <div className="text-right">
                      <div className="font-heading font-bold text-2xl text-brand">{money(p.price_monthly)}</div>
                      <div className="text-[11px] text-slate-400">per month</div>
                    </div>
                  </div>
                  <ul className="space-y-1.5 text-sm border-t pt-3 mt-2 text-slate-700">
                    <li>🪑 Up to <b>{p.max_tables}</b> tables &amp; custom floor QR sheets</li>
                    <li>👥 Up to <b>{p.max_staff}</b> staff accounts (PIN + RBAC)</li>
                    <li>🏦 Direct Bank / UPI QR &amp; PhonePe / GPay links</li>
                    <li>{p.online_payments ? '✅' : '⚠️'} Razorpay Gateway checkout {p.online_payments ? 'included' : 'upgrade required'}</li>
                    <li>{p.multi_language ? '✅' : '—'} Multi-language menu (EN / मराठी / हिन्दी)</li>
                    <li>{p.reports ? '✅' : '—'} Analytics &amp; CSV/XLSX exports</li>
                  </ul>
                </div>
                <button
                  className="btn btn-ghost w-full mt-4 !min-h-[38px] text-xs"
                  onClick={() => setPlanEdit({ ...p, online_payments: !!p.online_payments, multi_language: !!p.multi_language, reports: !!p.reports })}
                >
                  Edit {p.name} Limits &amp; Price
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {(section === 'overview' || section === 'payments') && (
        <div className="card overflow-x-auto">
          <h3 className="font-heading font-semibold mb-2">Subscription Payments Ledger</h3>
          <table className="w-full zebra">
            <thead><tr><th className="th">Date</th><th className="th">Hotel</th><th className="th">Amount</th><th className="th">Months</th><th className="th">Note</th></tr></thead>
            <tbody>{pays.map(p => <tr key={p.id}><td className="td">{new Date(p.paid_at).toLocaleDateString()}</td><td className="td">{p.hotel}</td><td className="td font-medium">{money(p.amount)}</td><td className="td">{p.months}</td><td className="td">{p.note}</td></tr>)}</tbody>
          </table>
        </div>
      )}

      {create && (
        <Modal title="Onboard New Hotel" onClose={() => setCreate(null)}>
          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-2"><Field label="Hotel name"><input className="input" value={create.name} onChange={e => setCreate({ ...create, name: e.target.value })} /></Field></div>
            <Field label="Brand color"><input className="input !p-1" type="color" value={create.brand_color} onChange={e => setCreate({ ...create, brand_color: e.target.value })} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Field label="URL slug (optional)"><input className="input" value={create.slug} onChange={e => setCreate({ ...create, slug: e.target.value })} /></Field>
            <Field label="Plan"><select className="input" value={create.plan_id} onChange={e => setCreate({ ...create, plan_id: +e.target.value })}>{plans.map(p => <option key={p.id} value={p.id}>{p.name} · {money(p.price_monthly)}/mo</option>)}</select></Field>
          </div>
          <div className="grid grid-cols-4 gap-2">
            <Field label="Months"><input className="input" type="number" min="1" value={create.months} onChange={e => setCreate({ ...create, months: +e.target.value })} /></Field>
            <Field label="Tables"><input className="input" type="number" min="0" max="50" value={create.initial_tables} onChange={e => setCreate({ ...create, initial_tables: +e.target.value })} /></Field>
            <Field label="Floor"><input className="input" value={create.table_floor} onChange={e => setCreate({ ...create, table_floor: e.target.value })} /></Field>
            <Field label="Area"><input className="input" value={create.table_area} onChange={e => setCreate({ ...create, table_area: e.target.value })} /></Field>
          </div>
          <div className="rounded-xl bg-emerald-50/70 border border-emerald-100 p-2.5 mb-3 space-y-2">
            <div className="text-xs font-semibold text-emerald-900">🏦 Direct Bank &amp; UPI Settlement (Optional — can also configure later)</div>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Hotel UPI ID (VPA)"><input className="input !bg-white !min-h-[38px]" placeholder="hotel@okaxis" value={create.upi_id} onChange={e => setCreate({ ...create, upi_id: e.target.value })} /></Field>
              <Field label="Bank Name"><input className="input !bg-white !min-h-[38px]" placeholder="HDFC / SBI" value={create.bank_name} onChange={e => setCreate({ ...create, bank_name: e.target.value })} /></Field>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Account Number"><input className="input !bg-white !min-h-[38px]" placeholder="Account #" value={create.bank_account_number} onChange={e => setCreate({ ...create, bank_account_number: e.target.value })} /></Field>
              <Field label="IFSC Code"><input className="input !bg-white !min-h-[38px] uppercase" placeholder="HDFC0001234" value={create.bank_ifsc} onChange={e => setCreate({ ...create, bank_ifsc: e.target.value.toUpperCase() })} /></Field>
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 p-2.5 mb-3 space-y-1.5 text-sm">
            <label className="flex items-center gap-2 font-medium cursor-pointer"><input type="checkbox" checked={create.has_bar} onChange={e => setCreate({ ...create, has_bar: e.target.checked })} /> Enable Bar / Drinks section</label>
            {create.has_bar && <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer"><input type="checkbox" checked={create.seed_bar_menu} onChange={e => setCreate({ ...create, seed_bar_menu: e.target.checked })} /> Auto-create starter Bar &amp; Drinks menu</label>}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Owner name"><input className="input" value={create.owner_name} onChange={e => setCreate({ ...create, owner_name: e.target.value })} /></Field>
            <Field label="Owner email"><input className="input" type="email" value={create.owner_email} onChange={e => setCreate({ ...create, owner_email: e.target.value })} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Owner password (8+)"><input className="input" type="password" value={create.owner_password} onChange={e => setCreate({ ...create, owner_password: e.target.value })} /></Field>
            <Field label="Sub fee received (₹)"><input className="input" type="number" value={create.amount_paid} onChange={e => setCreate({ ...create, amount_paid: +e.target.value })} /></Field>
          </div>
          <button
            className="btn btn-primary w-full"
            onClick={async () => {
              try {
                const created = await api('/api/admin/hotels', {
                  method: 'POST',
                  body: {
                    ...create,
                    slug: create.slug || undefined,
                    upi_id: create.upi_id || undefined,
                    bank_account_name: create.bank_account_name || create.name || undefined,
                    bank_name: create.bank_name || undefined,
                    bank_account_number: create.bank_account_number || undefined,
                    bank_ifsc: create.bank_ifsc || undefined,
                  },
                });
                toast('Hotel created — opening Hotel Management workspace');
                setCreate(null);
                await load();
                if (created?.id) {
                  setSuperHotelId(created.id);
                  nav('/super/hotel/tables');
                }
              } catch (e) { toast(errMsg(e), 'error'); }
            }}
          >
            Create Hotel &amp; Manage Now →
          </button>
        </Modal>
      )}

      {planEdit && (
        <Modal title={`Edit ${planEdit.name} Plan`} onClose={() => setPlanEdit(null)}>
          <div className="grid grid-cols-3 gap-2">
            <Field label="Price (₹/mo)"><input className="input" type="number" value={planEdit.price_monthly} onChange={e => setPlanEdit({ ...planEdit, price_monthly: +e.target.value })} /></Field>
            <Field label="Max tables"><input className="input" type="number" min="1" value={planEdit.max_tables} onChange={e => setPlanEdit({ ...planEdit, max_tables: +e.target.value })} /></Field>
            <Field label="Max staff"><input className="input" type="number" min="1" value={planEdit.max_staff} onChange={e => setPlanEdit({ ...planEdit, max_staff: +e.target.value })} /></Field>
          </div>
          <div className="flex gap-4 mb-3 text-sm">
            <label><input type="checkbox" checked={planEdit.online_payments} onChange={e => setPlanEdit({ ...planEdit, online_payments: e.target.checked })} /> Online payments</label>
            <label><input type="checkbox" checked={planEdit.multi_language} onChange={e => setPlanEdit({ ...planEdit, multi_language: e.target.checked })} /> Multi-language</label>
            <label><input type="checkbox" checked={planEdit.reports} onChange={e => setPlanEdit({ ...planEdit, reports: e.target.checked })} /> Reports</label>
          </div>
          <button className="btn btn-primary w-full" onClick={async () => { try { await api(`/api/admin/plans/${planEdit.id}`, { method: 'PUT', body: planEdit }); toast('Plan updated'); setPlanEdit(null); load(); } catch (e) { toast(errMsg(e), 'error'); } }}>Save plan</button>
        </Modal>
      )}
    </div>
  );
}

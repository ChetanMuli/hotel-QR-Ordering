import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, money, errMsg } from '../api.js';
import { useAuth, useToast } from '../store.js';
import { Modal, Field } from '../ui.jsx';
import { MenuAdmin, TablesAdmin, StaffAdmin, BankAdmin, SettingsAdmin, Reports } from './Owner.jsx';
import { Manager } from './Floor.jsx';
import { IconBank, IconBuilding, IconChart, IconCheck, IconClock, IconFloor, IconLayers, IconQr, IconReceipt, IconSettings, IconUsers, IconUtensils } from '../Icons.jsx';

const toast = (m, k = 'ok') => useToast.getState().push(m, k);
const STATUS_CLR = {
  ACTIVE: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
  GRACE: 'bg-amber-50 text-amber-700 border border-amber-200',
  EXPIRED: 'bg-red-50 text-red-700 border border-red-200',
  SUSPENDED: 'bg-slate-100 text-slate-600 border border-slate-200',
};

const WORKSPACE_TABS = [
  ['hotel-floor', '/super/hotel/floor', 'Floor & Billing', IconFloor],
  ['hotel-tables', '/super/hotel/tables', 'Floors & QR', IconQr],
  ['hotel-menu', '/super/hotel/menu', 'Menu & Import', IconUtensils],
  ['hotel-bank', '/super/hotel/bank', 'Bank & UPI', IconBank],
  ['hotel-staff', '/super/hotel/staff', 'Staff & Roles', IconUsers],
  ['hotel-reports', '/super/hotel/reports', 'Reports', IconChart],
  ['hotel-settings', '/super/hotel/settings', 'Settings', IconSettings],
];

function Pager({ page, totalPages, total, limit, onPage }) {
  if (totalPages <= 1 && total <= limit) return null;
  const from = total ? (page - 1) * limit + 1 : 0;
  const to = Math.min(total, page * limit);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs text-slate-600">
      <span>Showing <b>{from}–{to}</b> of <b>{total}</b> records</span>
      <div className="flex items-center gap-1.5">
        <button type="button" disabled={page <= 1} onClick={() => onPage(1)} className="btn btn-ghost !min-h-[32px] !py-1 !px-2.5 text-xs disabled:opacity-40">« First</button>
        <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)} className="btn btn-ghost !min-h-[32px] !py-1 !px-3 text-xs disabled:opacity-40">‹ Prev</button>
        <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-semibold text-ink">Page {page} / {totalPages}</span>
        <button type="button" disabled={page >= totalPages} onClick={() => onPage(page + 1)} className="btn btn-ghost !min-h-[32px] !py-1 !px-3 text-xs disabled:opacity-40">Next ›</button>
        <button type="button" disabled={page >= totalPages} onClick={() => onPage(totalPages)} className="btn btn-ghost !min-h-[32px] !py-1 !px-2.5 text-xs disabled:opacity-40">Last »</button>
      </div>
    </div>
  );
}

export default function Super({ section = 'overview' }) {
  const [stats, setStats] = useState(null);
  const [hotels, setHotels] = useState([]);
  const [hotelTotal, setHotelTotal] = useState(0);
  const [hotelPages, setHotelPages] = useState(1);
  const [hotelPage, setHotelPage] = useState(1);
  const [hotelOptions, setHotelOptions] = useState([]);
  const [plans, setPlans] = useState([]);
  const [pays, setPays] = useState([]);
  const [payMeta, setPayMeta] = useState({ total: 0, totalPages: 1, totalAmount: 0 });
  const [payPage, setPayPage] = useState(1);
  const [logs, setLogs] = useState([]);
  const [logMeta, setLogMeta] = useState({ total: 0, totalPages: 1 });
  const [logPage, setLogPage] = useState(1);
  const [create, setCreate] = useState(null);
  const [subModal, setSubModal] = useState(null);
  const [bankModal, setBankModal] = useState(null);
  const [payModal, setPayModal] = useState(null);
  const [planEdit, setPlanEdit] = useState(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [planFilter, setPlanFilter] = useState('ALL');
  const [upiFilter, setUpiFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState('newest');
  const [hotelView, setHotelView] = useState('cards');

  const [payHotelFilter, setPayHotelFilter] = useState('ALL');
  const [paySearch, setPaySearch] = useState('');
  const [logHotelFilter, setLogHotelFilter] = useState('ALL');
  const [logSearch, setLogSearch] = useState('');
  const [wsSearch, setWsSearch] = useState('');

  const superHotelId = useAuth(s => s.superHotelId);
  const setSuperHotelId = useAuth(s => s.setSuperHotelId);
  const nav = useNavigate();

  const hotelLimit = hotelView === 'cards' && section === 'hotels' ? 24 : 25;

  const loadCore = useCallback(async () => {
    try {
      const [s, p, opts] = await Promise.all([
        api('/api/admin/stats'),
        api('/api/admin/plans'),
        api('/api/admin/hotels/options'),
      ]);
      setStats(s); setPlans(p); setHotelOptions(opts);
    } catch (e) { toast(errMsg(e), 'error'); }
  }, []);

  const loadHotels = useCallback(async () => {
    try {
      const qs = new URLSearchParams({
        page: String(hotelPage),
        limit: String(hotelLimit),
        q: search.trim(),
        status: statusFilter,
        plan_id: planFilter,
        upi: upiFilter,
        sort: sortBy,
      });
      const r = await api(`/api/admin/hotels?${qs.toString()}`);
      setHotels(r.items || []);
      setHotelTotal(r.total ?? 0);
      setHotelPages(r.totalPages ?? 1);
    } catch (e) { toast(errMsg(e), 'error'); }
  }, [hotelPage, hotelLimit, search, statusFilter, planFilter, upiFilter, sortBy]);

  const loadPays = useCallback(async () => {
    try {
      const qs = new URLSearchParams({ page: String(payPage), limit: '25', hotel_id: payHotelFilter, q: paySearch.trim() });
      const r = await api(`/api/admin/payments?${qs.toString()}`);
      setPays(r.items || []);
      setPayMeta({ total: r.total ?? 0, totalPages: r.totalPages ?? 1, totalAmount: r.totalAmount ?? 0 });
    } catch (e) { toast(errMsg(e), 'error'); }
  }, [payPage, payHotelFilter, paySearch]);

  const loadLogs = useCallback(async () => {
    try {
      const qs = new URLSearchParams({ page: String(logPage), limit: section === 'overview' ? '8' : '30', hotel_id: logHotelFilter, q: logSearch.trim() });
      const r = await api(`/api/admin/audit-logs?${qs.toString()}`);
      setLogs(r.items || []);
      setLogMeta({ total: r.total ?? 0, totalPages: r.totalPages ?? 1 });
    } catch (e) { toast(errMsg(e), 'error'); }
  }, [logPage, section, logHotelFilter, logSearch]);

  const load = useCallback(() => {
    loadCore();
    loadHotels();
    if (section === 'payments') loadPays();
    if (section === 'logs' || section === 'overview') loadLogs();
  }, [loadCore, loadHotels, loadPays, loadLogs, section]);

  useEffect(() => { loadCore(); }, [loadCore]);
  useEffect(() => { loadHotels(); }, [loadHotels]);
  useEffect(() => { if (section === 'payments') loadPays(); }, [section, loadPays]);
  useEffect(() => { if (section === 'logs' || section === 'overview') loadLogs(); }, [section, loadLogs]);

  // Reset to page 1 when filters change
  useEffect(() => { setHotelPage(1); }, [search, statusFilter, planFilter, upiFilter, sortBy, hotelView]);
  useEffect(() => { setPayPage(1); }, [payHotelFilter, paySearch]);
  useEffect(() => { setLogPage(1); }, [logHotelFilter, logSearch]);

  const managing = hotels.find(h => h.id === superHotelId) || hotelOptions.find(h => h.id === superHotelId) || null;
  const openHotelWorkspace = (h, target = '/super/hotel/floor') => {
    setSuperHotelId(h.id);
    nav(target);
  };

  const subAction = async (id, body, ok) => {
    try {
      await api(`/api/admin/hotels/${id}/subscription`, { method: 'POST', body });
      toast(ok);
      load();
    } catch (e) { toast(errMsg(e), 'error'); }
  };

  const expiringSoonCount = stats?.expiringSoon ?? 0;
  const attentionList = stats?.attentionList || [];
  const attentionCount = stats?.attentionCount ?? attentionList.length;
  const filteredHotels = hotels;
  const filteredPays = pays;
  const filteredLogs = logs;
  const wsFilteredOptions = useMemo(() => {
    const q = wsSearch.trim().toLowerCase();
    return q ? hotelOptions.filter(h => h.name.toLowerCase().includes(q) || h.slug.toLowerCase().includes(q)) : hotelOptions;
  }, [hotelOptions, wsSearch]);

  const openOnboard = () => setCreate({
    name: '', slug: '', plan_id: plans[0]?.id, months: 1,
    owner_name: '', owner_email: '', owner_password: '',
    amount_paid: plans[0]?.price_monthly || 0, initial_tables: 5, table_floor: 'Ground Floor', table_area: 'Main Hall',
    upi_id: '', bank_account_name: '', bank_name: '', bank_account_number: '', bank_ifsc: '',
    has_bar: true, seed_bar_menu: true, brand_color: '#F97316',
  });

  // HOTEL COMMAND WORKSPACE VIEW
  if (section.startsWith('hotel-')) {
    if (!managing) {
      return (
        <div className="p-4 md:p-6">
          <div className="card max-w-2xl mx-auto space-y-4 py-7">
            <div className="text-center space-y-1.5">
              <IconBuilding className="w-9 h-9 text-brand mx-auto" />
              <h2 className="font-heading text-lg font-bold text-ink">Select a Hotel Workspace</h2>
              <p className="text-xs text-slate-500">Pick any hotel below ({hotelOptions.length} registered) to manage its Floor Map, Tables &amp; QR, Menu, Bank &amp; UPI, Staff Roles, or Reports.</p>
            </div>
            <input className="input text-sm" placeholder="Search hotel by name or slug…" value={wsSearch} onChange={e => setWsSearch(e.target.value)} />
            <div className="grid sm:grid-cols-2 gap-2.5 max-h-96 overflow-y-auto pr-1">
              {wsFilteredOptions.slice(0, 50).map(h => (
                <button key={h.id} onClick={() => openHotelWorkspace(h, '/super/hotel/floor')} className="p-3.5 rounded-xl border border-slate-200 hover:border-brand bg-slate-50/70 text-left transition flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-ink truncate">{h.name}</div>
                    <div className="text-xs text-slate-500">/{h.slug} {h.upi_id ? `· ${h.upi_id}` : ''}</div>
                  </div>
                  <span className="text-xs text-brand font-semibold shrink-0">Open →</span>
                </button>
              ))}
              {!wsFilteredOptions.length && <div className="sm:col-span-2 text-center py-6 text-xs text-slate-400">No hotel matches &ldquo;{wsSearch}&rdquo;.</div>}
            </div>
            <div className="text-center">
              <button className="btn btn-ghost text-xs" onClick={() => nav('/super/hotels')}>← Back to Hotels Directory</button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="p-3 md:p-5 space-y-4">
        <div className="rounded-2xl bg-slate-900 text-white p-4 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <button type="button" onClick={() => { setSuperHotelId(null); nav('/super/hotels'); }} className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold shrink-0">
                ← All Hotels
              </button>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-heading font-bold text-lg truncate">{managing.name}</h2>
                  <span className="px-2 py-0.5 rounded-md bg-orange-500/20 text-orange-300 text-xs font-semibold">{managing.plan} Plan</span>
                  <span className="px-2 py-0.5 rounded-full bg-white/15 text-xs font-medium">{managing.effectiveStatus}</span>
                </div>
                <div className="text-xs text-slate-300 mt-0.5">
                  /{managing.slug} · {managing.upi_id ? `UPI: ${managing.upi_id}` : 'UPI not linked'} · {managing.daysLeft >= 0 ? `${managing.daysLeft} days left` : `${Math.abs(managing.daysLeft)}d overdue`}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                className="rounded-xl bg-slate-800 border border-slate-700 text-white text-xs font-medium px-3 py-2 focus:outline-none focus:border-brand max-w-[230px]"
                value={managing.id}
                onChange={e => setSuperHotelId(+e.target.value)}
              >
                {hotelOptions.map(h => <option key={h.id} value={h.id}>Switch Hotel: {h.name}</option>)}
              </select>
              {managing.end_date && (
                <button type="button" onClick={() => setSubModal(managing)} className="px-3 py-2 rounded-xl bg-brand text-white text-xs font-semibold hover:brightness-105">
                  Subscription
                </button>
              )}
            </div>
          </div>

          <div className="flex gap-1.5 overflow-x-auto no-scrollbar pt-2 border-t border-white/10">
            {WORKSPACE_TABS.map(([sec, path, label, Icon]) => (
              <button
                key={sec}
                onClick={() => nav(path)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition ${section === sec ? 'bg-white text-slate-900 shadow-sm' : 'bg-white/10 text-slate-200 hover:bg-white/20'}`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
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
    <div className="p-3 md:p-5 space-y-5">
      {/* 1. PLATFORM OVERVIEW */}
      {section === 'overview' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="font-heading font-bold text-xl text-ink">Platform Executive Overview</h1>
              <p className="text-xs text-slate-500">Monitor active restaurants, subscription health, Bank/UPI compliance, and SaaS revenue.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button className="btn btn-ghost text-xs" onClick={() => nav('/super/hotels')}>Hotels Directory ({stats?.hotels ?? hotelTotal})</button>
              <button className="btn btn-ghost text-xs" onClick={() => nav('/super/subscriptions')}>Subscriptions</button>
              <button className="btn btn-primary text-xs" onClick={openOnboard}>+ Onboard Hotel</button>
            </div>
          </div>

          {stats && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div className="card"><div className="text-xs text-slate-500">Active Hotels</div><div className="font-heading text-xl font-bold text-ink">{stats.activeHotels} / {stats.hotels}</div></div>
              <div className="card"><div className="text-xs text-slate-500">Platform GMV</div><div className="font-heading text-xl font-bold text-ink">{money(stats.platformGMV)}</div></div>
              <div className="card"><div className="text-xs text-slate-500">Paid Bills</div><div className="font-heading text-xl font-bold text-ink">{stats.paidBills}</div></div>
              <div className="card"><div className="text-xs text-slate-500">Sub Revenue (30d)</div><div className="font-heading text-xl font-bold text-emerald-700">{money(stats.subscriptionRevenue30d)}</div></div>
              <div className="card"><div className="text-xs text-slate-500">Expiring &le;14d</div><div className="font-heading text-xl font-bold text-amber-600">{expiringSoonCount}</div></div>
              <div className="card"><div className="text-xs text-slate-500">Attention Items</div><div className="font-heading text-xl font-bold text-red-600">{attentionCount}</div></div>
            </div>
          )}

          <div className="grid lg:grid-cols-12 gap-4 items-start">
            <div className="lg:col-span-7 card space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <h3 className="font-heading font-semibold text-base">Action Required ({attentionCount})</h3>
                <button className="text-xs font-semibold text-brand hover:underline" onClick={() => nav('/super/subscriptions')}>Manage Subscriptions →</button>
              </div>
              {!attentionList.length ? (
                <div className="text-sm text-emerald-700 bg-emerald-50 rounded-xl p-4 text-center">All hotels have active subscriptions and Bank/UPI configured.</div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {attentionList.slice(0, 6).map(h => (
                    <div key={h.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-ink">{h.name} <span className={`ml-1 px-2 py-0.5 rounded-full text-[10px] ${STATUS_CLR[h.effectiveStatus] || 'bg-slate-100'}`}>{h.effectiveStatus}</span></div>
                        <div className="text-slate-500 mt-0.5">
                          {h.daysLeft <= 14 ? `Expiry: ${h.daysLeft >= 0 ? `${h.daysLeft}d left` : `${Math.abs(h.daysLeft)}d overdue`}` : `${h.plan} Plan`}
                          {!h.upi_id ? ' · Missing Bank/UPI' : ''}
                        </div>
                      </div>
                      <div className="flex gap-1.5">
                        {!h.upi_id && <button className="btn btn-ghost !min-h-[32px] !py-1 !px-2.5 text-xs" onClick={() => setBankModal({ id: h.id, name: h.name, upi_id: '', upi_name: h.name, bank_account_name: h.bank_account_name || h.name, bank_name: h.bank_name || '', bank_account_number: h.bank_account_number || '', bank_ifsc: h.bank_ifsc || '' })}>Link UPI</button>}
                        <button className="btn btn-ghost !min-h-[32px] !py-1 !px-2.5 text-xs" onClick={() => setSubModal(h)}>Manage Sub</button>
                        <button className="btn btn-primary !min-h-[32px] !py-1 !px-2.5 text-xs" onClick={() => openHotelWorkspace(h)}>Workspace</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="lg:col-span-5 space-y-4">
              <div className="card space-y-3">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <h3 className="font-heading font-semibold text-base">Plan Distribution</h3>
                  <button className="text-xs font-semibold text-brand hover:underline" onClick={() => nav('/super/plans')}>Edit Plans →</button>
                </div>
                <div className="space-y-2">
                  {plans.map(p => (
                    <div key={p.id} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2.5 text-sm">
                      <div>
                        <div className="font-semibold text-ink">{p.name}</div>
                        <div className="text-xs text-slate-500">{p.max_tables} tables · {p.max_staff} staff</div>
                      </div>
                      <div className="text-right">
                        <div className="font-heading font-bold text-ink">{p.hotels_count ?? 0} hotel(s)</div>
                        <div className="text-xs text-brand font-medium">{money(p.price_monthly)}/mo</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="card space-y-2">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <h3 className="font-heading font-semibold text-base">Recent Activity Logs</h3>
                  <button className="text-xs font-semibold text-brand hover:underline" onClick={() => nav('/super/logs')}>All Logs →</button>
                </div>
                {logs.slice(0, 5).map(l => (
                  <div key={l.id} className="flex items-center justify-between text-xs py-1">
                    <div className="min-w-0 truncate"><b className="text-ink">{l.action}</b> <span className="text-slate-500">· {l.hotel_name || 'Platform'}</span></div>
                    <span className="text-slate-400 shrink-0">{new Date(l.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}

      {/* 2. HOTELS DIRECTORY */}
      {section === 'hotels' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="font-heading font-bold text-xl text-ink">Hotels Directory ({hotelTotal})</h1>
              <p className="text-xs text-slate-500">Onboard restaurants or click <b>Open Workspace</b> to operate any hotel&apos;s Floor, Menu, Tables, Bank, Staff &amp; Reports.</p>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex rounded-xl border border-slate-200 overflow-hidden bg-white">
                {[['cards', 'Cards'], ['table', 'Table']].map(([k, l]) => (
                  <button key={k} className={`px-3 py-1.5 text-xs font-semibold ${hotelView === k ? 'bg-ink text-white' : 'text-slate-600'}`} onClick={() => setHotelView(k)}>{l}</button>
                ))}
              </div>
              <button className="btn btn-primary text-xs" onClick={openOnboard}>+ Onboard Hotel</button>
            </div>
          </div>

          <div className="card !p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
            <input className="input !min-h-[38px] !py-1.5 text-xs" placeholder="Search name, slug, UPI…" value={search} onChange={e => setSearch(e.target.value)} />
            <select className="input !min-h-[38px] !py-1.5 text-xs font-semibold" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
              <option value="ALL">All Statuses ({stats?.hotels ?? hotelTotal})</option>
              <option value="ACTIVE">Active Only</option>
              <option value="EXPIRING_SOON">Expiring Within 14 Days</option>
              <option value="GRACE">Grace Period</option>
              <option value="EXPIRED">Expired</option>
              <option value="SUSPENDED">Suspended</option>
            </select>
            <select className="input !min-h-[38px] !py-1.5 text-xs font-semibold" value={planFilter} onChange={e => setPlanFilter(e.target.value)}>
              <option value="ALL">All Plans</option>
              {plans.map(p => <option key={p.id} value={String(p.id)}>{p.name} ({p.hotels_count ?? 0})</option>)}
            </select>
            <select className="input !min-h-[38px] !py-1.5 text-xs font-semibold" value={upiFilter} onChange={e => setUpiFilter(e.target.value)}>
              <option value="ALL">All Bank / UPI Status</option>
              <option value="LINKED">UPI / Bank Linked</option>
              <option value="MISSING">UPI Missing</option>
            </select>
            <select className="input !min-h-[38px] !py-1.5 text-xs font-semibold" value={sortBy} onChange={e => setSortBy(e.target.value)}>
              <option value="newest">Sort: Newest First</option>
              <option value="revenue">Sort: Highest Revenue</option>
              <option value="expiry">Sort: Expiring Soonest</option>
              <option value="name">Sort: Name A–Z</option>
            </select>
          </div>

          {hotelView === 'cards' ? (
            <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3.5">
              {filteredHotels.map(h => {
                const tablePct = h.max_tables ? Math.min(100, Math.round((h.tables / h.max_tables) * 100)) : 0;
                return (
                  <div key={h.id} className="card flex flex-col justify-between gap-3" style={{ borderTop: `4px solid ${h.brand_color || '#F97316'}` }}>
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-heading font-bold text-base truncate text-ink">{h.name}</div>
                          <div className="text-xs text-slate-400">/{h.slug}</div>
                        </div>
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${STATUS_CLR[h.effectiveStatus] || 'bg-slate-100'}`}>{h.effectiveStatus}</span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                        <div>
                          <div className="text-slate-400">Subscription</div>
                          <div className="font-semibold text-ink">{h.plan} · {money(h.plan_price)}/mo</div>
                          <div className={h.daysLeft <= 7 ? 'text-red-600 font-semibold' : 'text-slate-500'}>
                            {h.end_date ? new Date(h.end_date).toISOString().slice(0, 10) : '—'} ({h.daysLeft >= 0 ? `${h.daysLeft}d left` : `${Math.abs(h.daysLeft)}d over`})
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-400">Usage &amp; Sales</div>
                          <div className="font-semibold text-ink">{h.tables} / {h.max_tables ?? '—'} tables</div>
                          <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden my-1"><div className="h-full bg-brand" style={{ width: `${tablePct}%` }} /></div>
                          <div className="text-slate-600 font-medium">Sales: {money(h.revenue)}</div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-xs bg-slate-50 border border-slate-200/70 rounded-xl px-2.5 py-2">
                        <div className="min-w-0 truncate">
                          <span className="font-semibold text-slate-700">Bank / UPI:</span>{' '}
                          {h.upi_id
                            ? <span className="text-emerald-700 font-medium">{h.upi_id}</span>
                            : <span className="text-amber-700 font-medium">Not linked</span>}
                        </div>
                        <button className="text-brand font-semibold shrink-0 hover:underline" onClick={() => openHotelWorkspace(h, '/super/hotel/bank')}>Configure</button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
                      <button className="btn btn-primary !py-1.5 !min-h-[38px] text-xs" onClick={() => openHotelWorkspace(h, '/super/hotel/floor')}>Open Workspace</button>
                      <button className="btn btn-ghost !py-1.5 !min-h-[38px] text-xs" onClick={() => setSubModal(h)}>Manage Sub</button>
                    </div>
                  </div>
                );
              })}
              {!filteredHotels.length && <div className="card md:col-span-2 xl:col-span-3 text-center py-10 text-slate-400">No hotels match the selected filters.</div>}
            </div>
          ) : (
            <div className="card !p-0 overflow-x-auto">
              <table className="w-full zebra text-sm">
                <thead>
                  <tr>
                    <th className="th">Hotel &amp; UPI</th>
                    <th className="th">Plan</th>
                    <th className="th">Expiry</th>
                    <th className="th">Status</th>
                    <th className="th">Tables</th>
                    <th className="th text-right">Sales</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {filteredHotels.map(h => (
                    <tr key={h.id}>
                      <td className="td font-medium">
                        <div>{h.name}</div>
                        <div className="text-xs text-slate-400">/{h.slug} · {h.upi_id || 'UPI not set'}</div>
                      </td>
                      <td className="td">{h.plan}</td>
                      <td className="td whitespace-nowrap text-xs">
                        <div>{h.end_date ? new Date(h.end_date).toISOString().slice(0, 10) : '—'}</div>
                        <div className={h.daysLeft <= 7 ? 'text-red-600 font-semibold' : 'text-slate-500'}>{h.daysLeft >= 0 ? `${h.daysLeft}d left` : `${Math.abs(h.daysLeft)}d over`}</div>
                      </td>
                      <td className="td"><span className={`px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_CLR[h.effectiveStatus] || 'bg-slate-100'}`}>{h.effectiveStatus}</span></td>
                      <td className="td">{h.tables} / {h.max_tables ?? '—'}</td>
                      <td className="td text-right font-semibold tabular-nums">{money(h.revenue)}</td>
                      <td className="td whitespace-nowrap space-x-1.5 text-right">
                        <button className="btn btn-primary !py-1 !px-3 !min-h-[34px] text-xs" onClick={() => openHotelWorkspace(h)}>Workspace</button>
                        <button className="btn btn-ghost !py-1 !px-2.5 !min-h-[34px] text-xs" onClick={() => setSubModal(h)}>Sub</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pager page={hotelPage} totalPages={hotelPages} total={hotelTotal} limit={hotelLimit} onPage={setHotelPage} />
        </div>
      )}

      {/* 3. SUBSCRIPTIONS & RENEWALS */}
      {section === 'subscriptions' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="font-heading font-bold text-xl text-ink">Subscriptions &amp; Renewals Control</h1>
              <p className="text-xs text-slate-500">Renew plans, grant grace periods, switch tiers, or suspend overdue tenants in 1 click.</p>
            </div>
            <div className="flex gap-2">
              <select className="input !w-auto !min-h-[38px] !py-1.5 text-xs font-semibold" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
                <option value="ALL">All Statuses</option>
                <option value="ACTIVE">Active</option>
                <option value="EXPIRING_SOON">Expiring &le;14d</option>
                <option value="GRACE">Grace Period</option>
                <option value="EXPIRED">Expired</option>
                <option value="SUSPENDED">Suspended</option>
              </select>
            </div>
          </div>

          <div className="card !p-0 overflow-x-auto">
            <table className="w-full zebra text-sm">
              <thead>
                <tr>
                  <th className="th">Hotel</th>
                  <th className="th">Current Plan</th>
                  <th className="th">Start Date</th>
                  <th className="th">End Date &amp; Countdown</th>
                  <th className="th">Grace Days</th>
                  <th className="th">Status</th>
                  <th className="th text-right">Quick Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredHotels.map(h => (
                  <tr key={h.id}>
                    <td className="td font-semibold">{h.name}<div className="text-xs font-normal text-slate-400">/{h.slug}</div></td>
                    <td className="td">
                      <select className="input !w-auto !min-h-[32px] !py-1 text-xs" value={h.plan_id || ''} onChange={e => subAction(h.id, { action: 'change_plan', plan_id: +e.target.value }, 'Plan updated')}>
                        {plans.map(p => <option key={p.id} value={p.id}>{p.name} ({money(p.price_monthly)})</option>)}
                      </select>
                    </td>
                    <td className="td text-xs text-slate-500">{h.start_date ? new Date(h.start_date).toISOString().slice(0, 10) : '—'}</td>
                    <td className="td text-xs">
                      <div className="font-semibold">{h.end_date ? new Date(h.end_date).toISOString().slice(0, 10) : '—'}</div>
                      <div className={h.daysLeft <= 7 ? 'text-red-600 font-semibold' : 'text-slate-500'}>{h.daysLeft >= 0 ? `${h.daysLeft}d remaining` : `${Math.abs(h.daysLeft)}d overdue`}</div>
                    </td>
                    <td className="td text-xs">{h.grace_days ?? 3} days</td>
                    <td className="td"><span className={`px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_CLR[h.effectiveStatus] || 'bg-slate-100'}`}>{h.effectiveStatus}</span></td>
                    <td className="td whitespace-nowrap space-x-1 text-right">
                      <button className="btn btn-primary !py-1 !px-2.5 !min-h-[32px] text-xs" onClick={() => subAction(h.id, { action: 'renew', months: 1 }, 'Renewed +1 month')}>+1m Renew</button>
                      <button className="btn btn-ghost !py-1 !px-2 !min-h-[32px] text-xs" onClick={() => subAction(h.id, { action: 'extend', days: 7 }, 'Extended +7 days')}>+7d</button>
                      <button className="btn btn-ghost !py-1 !px-2.5 !min-h-[32px] text-xs" onClick={() => setSubModal(h)}>Configure</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={hotelPage} totalPages={hotelPages} total={hotelTotal} limit={hotelLimit} onPage={setHotelPage} />
        </div>
      )}

      {/* 4. BANK & UPI COMPLIANCE */}
      {section === 'banks' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="font-heading font-bold text-xl text-ink">Hotel Bank &amp; UPI Settlement Compliance</h1>
              <p className="text-xs text-slate-500">Verify or update every restaurant&apos;s bank account, IFSC, UPI VPA, and gateway status directly.</p>
            </div>
            <div className="flex gap-2">
              <select className="input !w-auto !min-h-[38px] !py-1.5 text-xs font-semibold" value={upiFilter} onChange={e => setUpiFilter(e.target.value)}>
                <option value="ALL">All Hotels ({stats?.hotels ?? hotelTotal})</option>
                <option value="LINKED">UPI Linked</option>
                <option value="MISSING">UPI Missing</option>
              </select>
            </div>
          </div>

          <div className="card !p-0 overflow-x-auto">
            <table className="w-full zebra text-sm">
              <thead>
                <tr>
                  <th className="th">Hotel</th>
                  <th className="th">Direct UPI VPA</th>
                  <th className="th">Account Holder</th>
                  <th className="th">Bank Name &amp; A/C</th>
                  <th className="th">IFSC</th>
                  <th className="th">Gateway</th>
                  <th className="th text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredHotels.map(h => (
                  <tr key={h.id}>
                    <td className="td font-semibold">{h.name}<div className="text-xs font-normal text-slate-400">/{h.slug}</div></td>
                    <td className="td">
                      {h.upi_id
                        ? <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-medium">{h.upi_id}</span>
                        : <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-xs font-medium">Not linked</span>}
                    </td>
                    <td className="td text-xs">{h.bank_account_name || '—'}</td>
                    <td className="td text-xs">
                      {h.bank_name ? <div>{h.bank_name}</div> : null}
                      <div className="font-mono text-slate-600">{h.bank_account_number ? `••••${h.bank_account_number.slice(-4)}` : '—'}</div>
                    </td>
                    <td className="td font-mono text-xs">{h.bank_ifsc || '—'}</td>
                    <td className="td text-xs">{h.gateway_provider || 'Direct UPI Only'}</td>
                    <td className="td whitespace-nowrap space-x-1 text-right">
                      <button
                        className="btn btn-primary !py-1 !px-2.5 !min-h-[32px] text-xs"
                        onClick={() => setBankModal({ id: h.id, name: h.name, upi_id: h.upi_id || '', upi_name: h.upi_name || h.name, bank_account_name: h.bank_account_name || h.name, bank_name: h.bank_name || '', bank_account_number: h.bank_account_number || '', bank_ifsc: h.bank_ifsc || '' })}
                      >
                        Edit Bank / UPI
                      </button>
                      <button className="btn btn-ghost !py-1 !px-2.5 !min-h-[32px] text-xs" onClick={() => openHotelWorkspace(h, '/super/hotel/bank')}>Preview QR</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={hotelPage} totalPages={hotelPages} total={hotelTotal} limit={hotelLimit} onPage={setHotelPage} />
        </div>
      )}

      {/* 5. PLANS & PRICING */}
      {section === 'plans' && (
        <div className="space-y-4">
          <div>
            <h1 className="font-heading font-bold text-xl text-ink">SaaS Subscription Plans &amp; Limits</h1>
            <p className="text-xs text-slate-500">Adjust plan quotas, feature gates, and monthly pricing for restaurant tenants.</p>
          </div>
          <div className="grid md:grid-cols-3 gap-4">
            {plans.map(p => (
              <div key={p.id} className={`card flex flex-col justify-between ${p.name === 'Pro' ? 'border-brand ring-1 ring-brand/25' : ''}`}>
                <div>
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <div>
                      <div className="font-heading font-bold text-lg text-ink">{p.name}</div>
                      <div className="text-xs text-slate-500">{p.hotels_count ?? 0} subscribed hotel(s)</div>
                    </div>
                    <div className="text-right">
                      <div className="font-heading font-bold text-2xl text-brand">{money(p.price_monthly)}</div>
                      <div className="text-[11px] text-slate-400">per month</div>
                    </div>
                  </div>
                  <ul className="space-y-2 text-sm border-t pt-3 text-slate-700">
                    <li className="flex items-center gap-2"><IconCheck className="w-4 h-4 text-emerald-600" /> Up to <b>{p.max_tables}</b> dining tables &amp; QRs</li>
                    <li className="flex items-center gap-2"><IconCheck className="w-4 h-4 text-emerald-600" /> Up to <b>{p.max_staff}</b> staff users &amp; RBAC</li>
                    <li className="flex items-center gap-2"><IconCheck className="w-4 h-4 text-emerald-600" /> Direct Hotel UPI QR &amp; Bank transfer</li>
                    <li className={`flex items-center gap-2 ${p.online_payments ? 'text-slate-700' : 'text-slate-400'}`}><IconCheck className={`w-4 h-4 ${p.online_payments ? 'text-emerald-600' : 'text-slate-300'}`} /> Razorpay Gateway checkout</li>
                    <li className={`flex items-center gap-2 ${p.multi_language ? 'text-slate-700' : 'text-slate-400'}`}><IconCheck className={`w-4 h-4 ${p.multi_language ? 'text-emerald-600' : 'text-slate-300'}`} /> Multi-language menu (EN / MR / HI)</li>
                    <li className={`flex items-center gap-2 ${p.reports ? 'text-slate-700' : 'text-slate-400'}`}><IconCheck className={`w-4 h-4 ${p.reports ? 'text-emerald-600' : 'text-slate-300'}`} /> Analytics &amp; Excel/PDF exports</li>
                  </ul>
                </div>
                <button
                  className="btn btn-ghost w-full mt-4 !min-h-[38px] text-xs"
                  onClick={() => setPlanEdit({ ...p, online_payments: !!p.online_payments, multi_language: !!p.multi_language, reports: !!p.reports })}
                >
                  Edit {p.name} Quotas &amp; Pricing
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 6. BILLING & SUBSCRIPTION LEDGER */}
      {section === 'payments' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="font-heading font-bold text-xl text-ink">Subscription Billing &amp; Renewal Ledger</h1>
              <p className="text-xs text-slate-500">Track SaaS subscription payments or record manual renewals received via Bank / UPI.</p>
            </div>
            <button
              className="btn btn-primary text-xs"
              disabled={!hotelOptions.length}
              onClick={() => {
                const h = hotelOptions[0];
                setPayModal({ hotel_id: h.id, plan_id: h.plan_id || plans[0]?.id, months: 1, amount: h.plan_price || 999, note: 'Bank/UPI Transfer' });
              }}
            >
              + Record Subscription Payment
            </button>
          </div>

          <div className="card !p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              <select className="input !w-auto !min-h-[38px] !py-1.5 text-xs font-semibold" value={payHotelFilter} onChange={e => setPayHotelFilter(e.target.value)}>
                <option value="ALL">All Hotels ({payMeta.total})</option>
                {hotelOptions.map(h => <option key={h.id} value={String(h.id)}>{h.name}</option>)}
              </select>
              <input className="input !w-52 !min-h-[38px] !py-1.5 text-xs" placeholder="Search hotel or note…" value={paySearch} onChange={e => setPaySearch(e.target.value)} />
            </div>
            <div className="text-xs font-semibold text-ink">
              Filtered Total ({payMeta.total}): <span className="text-emerald-700 font-bold">{money(payMeta.totalAmount)}</span>
            </div>
          </div>

          <div className="card !p-0 overflow-x-auto">
            <table className="w-full zebra text-sm">
              <thead>
                <tr>
                  <th className="th">Date</th>
                  <th className="th">Hotel</th>
                  <th className="th">Plan</th>
                  <th className="th">Duration</th>
                  <th className="th text-right">Amount</th>
                  <th className="th">Reference / Note</th>
                </tr>
              </thead>
              <tbody>
                {filteredPays.map(p => (
                  <tr key={p.id}>
                    <td className="td whitespace-nowrap">{new Date(p.paid_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</td>
                    <td className="td font-medium">{p.hotel}</td>
                    <td className="td text-xs">{p.plan_name || `Plan #${p.plan_id}`}</td>
                    <td className="td text-xs">{p.months} month(s)</td>
                    <td className="td text-right font-semibold tabular-nums text-emerald-700">{money(p.amount)}</td>
                    <td className="td text-slate-600">{p.note}</td>
                  </tr>
                ))}
                {!filteredPays.length && <tr><td colSpan={6} className="td text-center py-8 text-slate-400">No subscription payment records match filters.</td></tr>}
              </tbody>
            </table>
          </div>
          <Pager page={payPage} totalPages={payMeta.totalPages} total={payMeta.total} limit={25} onPage={setPayPage} />
        </div>
      )}

      {/* 7. PLATFORM ACTIVITY LOGS */}
      {section === 'logs' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="font-heading font-bold text-xl text-ink">Platform Activity &amp; Audit Logs ({logMeta.total})</h1>
              <p className="text-xs text-slate-500">Security, billing, subscription, and bank changes across all restaurants.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <select className="input !w-auto !min-h-[38px] !py-1.5 text-xs font-semibold" value={logHotelFilter} onChange={e => setLogHotelFilter(e.target.value)}>
                <option value="ALL">All Hotels</option>
                {hotelOptions.map(h => <option key={h.id} value={String(h.id)}>{h.name}</option>)}
              </select>
              <input className="input !w-48 !min-h-[38px] !py-1.5 text-xs" placeholder="Filter action or user…" value={logSearch} onChange={e => setLogSearch(e.target.value)} />
            </div>
          </div>

          <div className="card !p-0 overflow-x-auto">
            <table className="w-full zebra text-sm">
              <thead>
                <tr>
                  <th className="th">Date &amp; Time</th>
                  <th className="th">Hotel</th>
                  <th className="th">User</th>
                  <th className="th">Action</th>
                  <th className="th">Details / Reason</th>
                </tr>
              </thead>
              <tbody>
                {filteredLogs.map(l => (
                  <tr key={l.id}>
                    <td className="td whitespace-nowrap text-xs text-slate-500">{new Date(l.created_at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</td>
                    <td className="td font-medium">{l.hotel_name || 'Platform'}</td>
                    <td className="td text-xs">{l.user_name || 'System'}</td>
                    <td className="td"><span className="px-2 py-0.5 rounded bg-slate-100 text-xs font-semibold text-ink">{l.action}</span></td>
                    <td className="td text-xs text-slate-500 max-w-md truncate">{l.reason || l.after_json || l.before_json || '—'}</td>
                  </tr>
                ))}
                {!filteredLogs.length && <tr><td colSpan={5} className="td text-center py-8 text-slate-400">No audit records match filters.</td></tr>}
              </tbody>
            </table>
          </div>
          <Pager page={logPage} totalPages={logMeta.totalPages} total={logMeta.total} limit={30} onPage={setLogPage} />
        </div>
      )}

      {/* EDIT HOTEL BANK & UPI MODAL */}
      {bankModal && (
        <Modal title={`Bank & UPI · ${bankModal.name}`} onClose={() => setBankModal(null)}>
          <Field label="Hotel UPI ID (VPA)"><input className="input" placeholder="e.g. hotel@okaxis" value={bankModal.upi_id} onChange={e => setBankModal({ ...bankModal, upi_id: e.target.value })} /></Field>
          <Field label="Payee Name on PhonePe / GPay"><input className="input" value={bankModal.upi_name} onChange={e => setBankModal({ ...bankModal, upi_name: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Account Holder Name"><input className="input" value={bankModal.bank_account_name} onChange={e => setBankModal({ ...bankModal, bank_account_name: e.target.value })} /></Field>
            <Field label="Bank Name"><input className="input" value={bankModal.bank_name} onChange={e => setBankModal({ ...bankModal, bank_name: e.target.value })} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Account Number (9-18 digits)"><input className="input font-mono" value={bankModal.bank_account_number} onChange={e => setBankModal({ ...bankModal, bank_account_number: e.target.value.replace(/\D/g, '') })} /></Field>
            <Field label="IFSC Code"><input className="input uppercase font-mono" maxLength={11} value={bankModal.bank_ifsc} onChange={e => setBankModal({ ...bankModal, bank_ifsc: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })} /></Field>
          </div>
          <button
            className="btn btn-primary w-full"
            onClick={async () => {
              try {
                await api(`/api/admin/hotels/${bankModal.id}/bank`, { method: 'PUT', body: bankModal });
                toast('Bank & UPI updated');
                setBankModal(null);
                load();
              } catch (e) { toast(errMsg(e), 'error'); }
            }}
          >
            Save Hotel Bank Details
          </button>
        </Modal>
      )}

      {/* MANAGE SUBSCRIPTION MODAL */}
      {subModal && (
        <Modal title={`Manage Subscription · ${subModal.name}`} onClose={() => setSubModal(null)}>
          <div className="space-y-4">
            <div className="rounded-xl bg-slate-50 border p-3 grid grid-cols-2 gap-2 text-xs">
              <div><span className="text-slate-400">Current Plan</span><div className="font-bold text-ink">{subModal.plan} ({money(subModal.plan_price)}/mo)</div></div>
              <div><span className="text-slate-400">Status</span><div className="font-bold text-ink">{subModal.effectiveStatus} ({subModal.daysLeft >= 0 ? `${subModal.daysLeft}d left` : `${Math.abs(subModal.daysLeft)}d over`})</div></div>
            </div>

            <Field label="Change Plan">
              <select
                className="input"
                defaultValue={subModal.plan_id}
                onChange={async e => {
                  await subAction(subModal.id, { action: 'change_plan', plan_id: +e.target.value }, 'Plan updated');
                  setSubModal(null);
                }}
              >
                {plans.map(p => <option key={p.id} value={p.id}>{p.name} ({money(p.price_monthly)}/mo · {p.max_tables} tables)</option>)}
              </select>
            </Field>

            <div className="grid grid-cols-3 gap-2">
              <button className="btn btn-primary text-xs" onClick={async () => { await subAction(subModal.id, { action: 'renew', months: 1 }, 'Renewed +1 month'); setSubModal(null); }}>+1 Month</button>
              <button className="btn btn-primary text-xs" onClick={async () => { await subAction(subModal.id, { action: 'renew', months: 3 }, 'Renewed +3 months'); setSubModal(null); }}>+3 Months</button>
              <button className="btn btn-primary text-xs" onClick={async () => { await subAction(subModal.id, { action: 'renew', months: 12 }, 'Renewed +1 year'); setSubModal(null); }}>+1 Year</button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button className="btn btn-ghost text-xs" onClick={async () => { await subAction(subModal.id, { action: 'extend', days: 7 }, 'Extended +7 grace days'); setSubModal(null); }}>+7 Free Grace Days</button>
              {subModal.effectiveStatus === 'SUSPENDED' ? (
                <button className="btn btn-green text-xs" onClick={async () => { await subAction(subModal.id, { action: 'unsuspend' }, 'Hotel Enabled'); setSubModal(null); }}>Unsuspend / Enable</button>
              ) : (
                <button className="btn btn-danger text-xs" onClick={async () => { if (confirm(`Suspend ${subModal.name}?`)) { await subAction(subModal.id, { action: 'suspend' }, 'Hotel Suspended'); setSubModal(null); } }}>Suspend Hotel</button>
              )}
            </div>

            <div className="pt-2 border-t flex items-center justify-between">
              <button className="text-xs font-semibold text-slate-600 hover:underline" onClick={async () => {
                try { await api(`/api/admin/hotels/${subModal.id}`, { method: 'PATCH', body: { has_bar: !subModal.has_bar } }); toast('Bar setting updated'); load(); setSubModal(null); }
                catch (e) { toast(errMsg(e), 'error'); }
              }}>
                Bar Station: <b>{subModal.has_bar ? 'Enabled' : 'Disabled'}</b> (Click to toggle)
              </button>
              <button className="text-xs font-semibold text-brand hover:underline" onClick={() => { const target = subModal; setSubModal(null); openHotelWorkspace(target); }}>Open Workspace →</button>
            </div>
          </div>
        </Modal>
      )}

      {/* RECORD MANUAL SUBSCRIPTION PAYMENT MODAL */}
      {payModal && (
        <Modal title="Record Subscription Payment & Renew" onClose={() => setPayModal(null)}>
          <Field label="Select Hotel">
            <select
              className="input"
              value={payModal.hotel_id}
              onChange={e => {
                const h = hotelOptions.find(x => x.id === +e.target.value);
                setPayModal({ ...payModal, hotel_id: +e.target.value, plan_id: h?.plan_id || payModal.plan_id, amount: (h?.plan_price || 999) * payModal.months });
              }}
            >
              {hotelOptions.map(h => <option key={h.id} value={h.id}>{h.name} (/{h.slug})</option>)}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Plan">
              <select
                className="input"
                value={payModal.plan_id}
                onChange={e => {
                  const p = plans.find(x => x.id === +e.target.value);
                  setPayModal({ ...payModal, plan_id: +e.target.value, amount: (p?.price_monthly || 0) * payModal.months });
                }}
              >
                {plans.map(p => <option key={p.id} value={p.id}>{p.name} ({money(p.price_monthly)}/mo)</option>)}
              </select>
            </Field>
            <Field label="Duration (Months)">
              <input
                className="input"
                type="number"
                min="1"
                max="36"
                value={payModal.months}
                onChange={e => {
                  const m = Math.max(1, +e.target.value || 1);
                  const p = plans.find(x => x.id === payModal.plan_id);
                  setPayModal({ ...payModal, months: m, amount: (p?.price_monthly || 0) * m });
                }}
              />
            </Field>
          </div>
          <Field label="Amount Received (₹)">
            <input className="input" type="number" min="0" value={payModal.amount} onChange={e => setPayModal({ ...payModal, amount: +e.target.value })} />
          </Field>
          <Field label="Payment Mode / Reference Note">
            <input className="input" placeholder="e.g. HDFC NEFT Ref 89123" value={payModal.note} onChange={e => setPayModal({ ...payModal, note: e.target.value })} />
          </Field>
          <button
            className="btn btn-primary w-full"
            onClick={async () => {
              await subAction(payModal.hotel_id, { action: 'renew', plan_id: payModal.plan_id, months: payModal.months, amount: payModal.amount, note: payModal.note }, 'Payment recorded & subscription renewed');
              setPayModal(null);
            }}
          >
            Save Payment &amp; Activate Subscription
          </button>
        </Modal>
      )}

      {/* ONBOARD HOTEL MODAL */}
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
            <div className="text-xs font-semibold text-emerald-900">Direct Bank &amp; UPI Settlement (Optional)</div>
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
                const res = await api('/api/admin/hotels', { method: 'POST', body: create });
                toast('Hotel onboarded & QR tables ready');
                setCreate(null);
                await load();
                if (res?.id) {
                  setSuperHotelId(res.id);
                  nav('/super/hotel/floor');
                }
              } catch (e) { toast(errMsg(e), 'error'); }
            }}
          >
            Create Hotel &amp; Open Workspace
          </button>
        </Modal>
      )}

      {/* EDIT PLAN MODAL */}
      {planEdit && (
        <Modal title={`Edit ${planEdit.name} Plan`} onClose={() => setPlanEdit(null)}>
          <Field label="Monthly price ₹"><input className="input" type="number" value={planEdit.price_monthly} onChange={e => setPlanEdit({ ...planEdit, price_monthly: +e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Max tables"><input className="input" type="number" value={planEdit.max_tables} onChange={e => setPlanEdit({ ...planEdit, max_tables: +e.target.value })} /></Field>
            <Field label="Max staff"><input className="input" type="number" value={planEdit.max_staff} onChange={e => setPlanEdit({ ...planEdit, max_staff: +e.target.value })} /></Field>
          </div>
          <div className="space-y-2 mb-4 text-sm">
            {[['online_payments', 'Online gateway payments'], ['multi_language', 'Multi-language menu'], ['reports', 'Analytics & exports']].map(([k, l]) => (
              <label key={k} className="flex items-center gap-2"><input type="checkbox" checked={planEdit[k]} onChange={e => setPlanEdit({ ...planEdit, [k]: e.target.checked })} />{l}</label>
            ))}
          </div>
          <button
            className="btn btn-primary w-full"
            onClick={async () => {
              try { await api(`/api/admin/plans/${planEdit.id}`, { method: 'PUT', body: planEdit }); toast('Plan saved'); setPlanEdit(null); load(); }
              catch (e) { toast(errMsg(e), 'error'); }
            }}
          >
            Save Plan
          </button>
        </Modal>
      )}
    </div>
  );
}